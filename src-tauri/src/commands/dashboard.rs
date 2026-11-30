use crate::db::{
    with_db, ActivityItem, Assessment, AssessmentWithSubject, AttemptSummary, Content, DashboardData,
    DashboardWidget, DbState, Goal, Subject, SubjectProgress,
};
use rusqlite::params;
use serde::Deserialize;
use tauri::State;

fn map_content(row: &rusqlite::Row<'_>) -> rusqlite::Result<Content> {
    Ok(Content {
        id: row.get(0)?,
        subject_id: row.get(1)?,
        unit_id: row.get(2)?,
        title: row.get(3)?,
        description: row.get(4)?,
        difficulty: row.get(5)?,
        priority: row.get(6)?,
        position: row.get(7)?,
        mastery: row.get(8)?,
        confidence: row.get(9)?,
        notes_md: row.get(10)?,
        summary_md: row.get(11)?,
        formulas_md: row.get(12)?,
        examples_md: row.get(13)?,
        notes_ai_md: row.get(14)?,
        summary_ai_md: row.get(15)?,
        formulas_ai_md: row.get(16)?,
        examples_ai_md: row.get(17)?,
        last_reviewed_at: row.get(18)?,
        created_at: row.get(19)?,
        updated_at: row.get(20)?,
        deleted_at: row.get(21)?,
    })
}

#[tauri::command]
pub fn get_dashboard(state: State<DbState>) -> Result<DashboardData, String> {
    with_db(&state, |conn| {
        let mut upcoming = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT a.id, a.subject_id, a.title, a.kind, a.due_date, a.weight, a.max_score, a.score, a.notes,
                            a.created_at, a.updated_at, s.name
                     FROM assessments a
                     JOIN subjects s ON s.id = a.subject_id
                     WHERE a.due_date IS NOT NULL AND date(a.due_date) >= date('now')
                     ORDER BY a.due_date ASC LIMIT 8",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(AssessmentWithSubject {
                        assessment: Assessment {
                            id: r.get(0)?,
                            subject_id: r.get(1)?,
                            title: r.get(2)?,
                            kind: r.get(3)?,
                            due_date: r.get(4)?,
                            weight: r.get(5)?,
                            max_score: r.get(6)?,
                            score: r.get(7)?,
                            notes: r.get(8)?,
                            created_at: r.get(9)?,
                            updated_at: r.get(10)?,
                        },
                        subject_name: r.get(11)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                upcoming.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut active_subjects = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at
                     FROM subjects WHERE status = 'active' ORDER BY name LIMIT 12",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(Subject {
                        id: r.get(0)?,
                        course_id: r.get(1)?,
                        semester_id: r.get(2)?,
                        name: r.get(3)?,
                        code: r.get(4)?,
                        professor: r.get(5)?,
                        syllabus: r.get(6)?,
                        color: r.get(7)?,
                        status: r.get(8)?,
                        created_at: r.get(9)?,
                        updated_at: r.get(10)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                active_subjects.push(row.map_err(|e| e.to_string())?);
            }
        }

        let content_sql = "SELECT id, subject_id, unit_id, title, description, difficulty, priority, position, mastery, confidence,
                                  notes_md, summary_md, formulas_md, examples_md,
                                  notes_ai_md, summary_ai_md, formulas_ai_md, examples_ai_md,
                                  last_reviewed_at, created_at, updated_at, deleted_at
                           FROM contents";

        let mut pending_contents = Vec::new();
        {
            let mut stmt = conn
                .prepare(&format!(
                    "{content_sql} WHERE deleted_at IS NULL AND mastery IN ('not_started', 'studying') ORDER BY priority DESC, updated_at DESC LIMIT 8"
                ))
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], map_content)
                .map_err(|e| e.to_string())?;
            for row in rows {
                pending_contents.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut recommended_reviews = Vec::new();
        {
            let mut stmt = conn
                .prepare(&format!(
                    "{content_sql} WHERE deleted_at IS NULL AND mastery IN ('needs_review', 'understood')
                     ORDER BY CASE WHEN last_reviewed_at IS NULL THEN 0 ELSE 1 END, last_reviewed_at ASC, priority DESC
                     LIMIT 8"
                ))
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], map_content)
                .map_err(|e| e.to_string())?;
            for row in rows {
                recommended_reviews.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut recent_attempts = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT ea.id, e.title, ea.is_correct, ea.created_at
                     FROM exercise_attempts ea
                     JOIN exercises e ON e.id = ea.exercise_id
                     ORDER BY ea.created_at DESC LIMIT 10",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    let is_correct: Option<i64> = r.get(2)?;
                    Ok(AttemptSummary {
                        id: r.get(0)?,
                        exercise_title: r.get(1)?,
                        is_correct: is_correct.map(|v| v != 0),
                        created_at: r.get(3)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                recent_attempts.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut goals = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, description, target_date, status, progress, created_at, updated_at
                     FROM goals WHERE status = 'active' ORDER BY target_date ASC NULLS LAST LIMIT 6",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(Goal {
                        id: r.get(0)?,
                        title: r.get(1)?,
                        description: r.get(2)?,
                        target_date: r.get(3)?,
                        status: r.get(4)?,
                        progress: r.get(5)?,
                        created_at: r.get(6)?,
                        updated_at: r.get(7)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                goals.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut subject_progress = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT s.id, s.name,
                            COUNT(c.id) as total,
                            SUM(CASE WHEN c.mastery = 'mastered' THEN 1 ELSE 0 END),
                            SUM(CASE WHEN c.mastery = 'understood' THEN 1 ELSE 0 END),
                            SUM(CASE WHEN c.mastery = 'studying' THEN 1 ELSE 0 END),
                            SUM(CASE WHEN c.mastery = 'needs_review' THEN 1 ELSE 0 END),
                            SUM(CASE WHEN c.mastery = 'not_started' THEN 1 ELSE 0 END)
                     FROM subjects s
                     LEFT JOIN contents c ON c.subject_id = s.id AND c.deleted_at IS NULL
                     WHERE s.status = 'active'
                     GROUP BY s.id, s.name
                     ORDER BY s.name",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(SubjectProgress {
                        subject_id: r.get(0)?,
                        subject_name: r.get(1)?,
                        total: r.get(2)?,
                        mastered: r.get(3)?,
                        understood: r.get(4)?,
                        studying: r.get(5)?,
                        needs_review: r.get(6)?,
                        not_started: r.get(7)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                subject_progress.push(row.map_err(|e| e.to_string())?);
            }
        }

        let continue_study = conn
            .query_row(
                &format!("{content_sql} WHERE deleted_at IS NULL AND mastery = 'studying' ORDER BY updated_at DESC LIMIT 1"),
                [],
                map_content,
            )
            .ok();

        let mut recent_activity = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, kind, title, entity_type, entity_id, meta_json, created_at
                     FROM activity_log ORDER BY created_at DESC LIMIT 12",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(ActivityItem {
                        id: r.get(0)?,
                        kind: r.get(1)?,
                        title: r.get(2)?,
                        entity_type: r.get(3)?,
                        entity_id: r.get(4)?,
                        meta_json: r.get(5)?,
                        created_at: r.get(6)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                recent_activity.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut widgets = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, widget_key, enabled, position FROM dashboard_widgets ORDER BY position",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(DashboardWidget {
                        id: r.get(0)?,
                        widget_key: r.get(1)?,
                        enabled: r.get::<_, i64>(2)? != 0,
                        position: r.get(3)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                widgets.push(row.map_err(|e| e.to_string())?);
            }
        }

        Ok(DashboardData {
            upcoming_assessments: upcoming,
            active_subjects,
            pending_contents,
            recommended_reviews,
            recent_attempts,
            goals,
            subject_progress,
            continue_study,
            recent_activity,
            widgets,
        })
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetUpdate {
    pub widget_key: String,
    pub enabled: bool,
    pub position: i64,
}

#[tauri::command]
pub fn update_dashboard_widgets(
    state: State<DbState>,
    widgets: Vec<WidgetUpdate>,
) -> Result<(), String> {
    with_db(&state, |conn| {
        for w in widgets {
            conn.execute(
                "UPDATE dashboard_widgets SET enabled = ?1, position = ?2 WHERE widget_key = ?3",
                params![w.enabled as i64, w.position, w.widget_key],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
}
