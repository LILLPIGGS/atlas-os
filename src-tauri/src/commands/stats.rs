use crate::db::{with_db, DbState};
use rusqlite::params;
use serde::Serialize;
use tauri::State;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsOverview {
    pub subjects: i64,
    pub contents_total: i64,
    pub contents_mastered: i64,
    pub contents_pending: i64,
    pub exercises_attempted: i64,
    pub exercises_correct: i64,
    pub accuracy: Option<f64>,
    pub reviews_count: i64,
    pub flashcards_studied: i64,
    pub flashcards_due: i64,
    pub goals_completed: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MasteryDistribution {
    pub mastery: String,
    pub count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectAccuracy {
    pub subject_id: String,
    pub subject_name: String,
    pub attempts: i64,
    pub correct: i64,
    pub accuracy: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPoint {
    pub day: String,
    pub attempts: i64,
    pub correct: i64,
    pub reviews: i64,
    pub flashcard_reviews: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HardContent {
    pub id: String,
    pub title: String,
    pub subject_name: String,
    pub difficulty: i64,
    pub mastery: String,
    pub wrong_attempts: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsPayload {
    pub overview: StatsOverview,
    pub mastery_distribution: Vec<MasteryDistribution>,
    pub subject_accuracy: Vec<SubjectAccuracy>,
    pub timeline: Vec<DailyPoint>,
    pub hardest_contents: Vec<HardContent>,
}

#[tauri::command]
pub fn get_stats(
    state: State<DbState>,
    subject_id: Option<String>,
    days: Option<i64>,
) -> Result<StatsPayload, String> {
    with_db(&state, |conn| {
        let days = days.unwrap_or(0); // 0 = all time
        let date_filter = if days > 0 {
            format!(" AND datetime(created_at) >= datetime('now', '-{days} days')")
        } else {
            String::new()
        };

        let subjects: i64 = if let Some(ref sid) = subject_id {
            conn.query_row(
                "SELECT COUNT(*) FROM subjects WHERE id = ?1 AND status != 'archived'",
                params![sid],
                |r| r.get(0),
            )
        } else {
            conn.query_row(
                "SELECT COUNT(*) FROM subjects WHERE status != 'archived'",
                [],
                |r| r.get(0),
            )
        }
        .map_err(|e| e.to_string())?;

        let (contents_total, contents_mastered, contents_pending) = {
            let mut sql = String::from(
                "SELECT COUNT(*),
                        SUM(CASE WHEN mastery IN ('mastered','understood') THEN 1 ELSE 0 END),
                        SUM(CASE WHEN mastery IN ('not_started','studying','needs_review') THEN 1 ELSE 0 END)
                 FROM contents WHERE 1=1",
            );
            if subject_id.is_some() {
                sql.push_str(" AND subject_id = ?1");
            }
            if let Some(ref sid) = subject_id {
                conn.query_row(&sql, params![sid], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, Option<i64>>(1)?.unwrap_or(0),
                        r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                    ))
                })
            } else {
                conn.query_row(&sql, [], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, Option<i64>>(1)?.unwrap_or(0),
                        r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                    ))
                })
            }
            .map_err(|e| e.to_string())?
        };

        let attempt_sql = format!(
            "SELECT COUNT(*), SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END)
             FROM exercise_attempts WHERE 1=1{date_filter}"
        );
        let (exercises_attempted, exercises_correct): (i64, i64) = conn
            .query_row(&attempt_sql, [], |r| {
                Ok((r.get(0)?, r.get::<_, Option<i64>>(1)?.unwrap_or(0)))
            })
            .map_err(|e| e.to_string())?;

        let accuracy = if exercises_attempted > 0 {
            Some((exercises_correct as f64 / exercises_attempted as f64) * 100.0)
        } else {
            None
        };

        let reviews_count: i64 = conn
            .query_row(
                &format!("SELECT COUNT(*) FROM review_logs WHERE 1=1{date_filter}"),
                [],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;

        let flashcards_studied: i64 = conn
            .query_row(
                &format!("SELECT COUNT(*) FROM flashcard_reviews WHERE 1=1{date_filter}"),
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let flashcards_due: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM flashcards WHERE due_at IS NULL OR datetime(due_at) <= datetime('now')",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let goals_completed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM goals WHERE status = 'completed'",
                [],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;

        let mut mastery_distribution = Vec::new();
        {
            let mut sql = String::from(
                "SELECT mastery, COUNT(*) FROM contents WHERE 1=1",
            );
            if subject_id.is_some() {
                sql.push_str(" AND subject_id = ?1");
            }
            sql.push_str(" GROUP BY mastery");
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            if let Some(ref sid) = subject_id {
                let mapped = stmt
                    .query_map(params![sid], |r| {
                        Ok(MasteryDistribution {
                            mastery: r.get(0)?,
                            count: r.get(1)?,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                for row in mapped {
                    mastery_distribution.push(row.map_err(|e| e.to_string())?);
                }
            } else {
                let mapped = stmt
                    .query_map([], |r| {
                        Ok(MasteryDistribution {
                            mastery: r.get(0)?,
                            count: r.get(1)?,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                for row in mapped {
                    mastery_distribution.push(row.map_err(|e| e.to_string())?);
                }
            }
        }

        let mut subject_accuracy = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT s.id, s.name, COUNT(ea.id),
                            SUM(CASE WHEN ea.is_correct = 1 THEN 1 ELSE 0 END)
                     FROM subjects s
                     JOIN exercises e ON e.subject_id = s.id
                     JOIN exercise_attempts ea ON ea.exercise_id = e.id
                     WHERE s.status != 'archived'
                     GROUP BY s.id, s.name
                     HAVING COUNT(ea.id) > 0
                     ORDER BY s.name",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| {
                    let attempts: i64 = r.get(2)?;
                    let correct: i64 = r.get::<_, Option<i64>>(3)?.unwrap_or(0);
                    Ok(SubjectAccuracy {
                        subject_id: r.get(0)?,
                        subject_name: r.get(1)?,
                        attempts,
                        correct,
                        accuracy: if attempts > 0 {
                            (correct as f64 / attempts as f64) * 100.0
                        } else {
                            0.0
                        },
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                let item = row.map_err(|e| e.to_string())?;
                if subject_id.as_ref().map(|s| s == &item.subject_id).unwrap_or(true) {
                    subject_accuracy.push(item);
                }
            }
        }

        let mut timeline = Vec::new();
        {
            let window = if days > 0 { days } else { 30 };
            let mut stmt = conn
                .prepare(
                    "WITH days(day) AS (
                        SELECT date('now', printf('-%d days', ?1))
                        UNION ALL
                        SELECT date(day, '+1 day') FROM days WHERE day < date('now')
                     )
                     SELECT d.day,
                        (SELECT COUNT(*) FROM exercise_attempts ea WHERE date(ea.created_at) = d.day),
                        (SELECT COUNT(*) FROM exercise_attempts ea WHERE date(ea.created_at) = d.day AND ea.is_correct = 1),
                        (SELECT COUNT(*) FROM review_logs rl WHERE date(rl.created_at) = d.day),
                        (SELECT COUNT(*) FROM flashcard_reviews fr WHERE date(fr.created_at) = d.day)
                     FROM days d ORDER BY d.day",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![window - 1], |r| {
                    Ok(DailyPoint {
                        day: r.get(0)?,
                        attempts: r.get(1)?,
                        correct: r.get(2)?,
                        reviews: r.get(3)?,
                        flashcard_reviews: r.get(4)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                timeline.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut hardest_contents = Vec::new();
        {
            // 0.6.0: exercícios com vários conteúdos contam para cada um deles, uma vez só.
            let mut sql = format!(
                "SELECT c.id, c.title, s.name, c.difficulty, c.mastery,
                        (SELECT COUNT(*) FROM exercise_attempts ea
                         JOIN ({}) cov ON cov.exercise_id = ea.exercise_id
                         WHERE cov.content_id = c.id AND ea.is_correct = 0) as wrongs
                 FROM contents c
                 JOIN subjects s ON s.id = c.subject_id
                 WHERE c.deleted_at IS NULL",
                super::study::EXERCISE_COVERAGE_SQL
            );
            if subject_id.is_some() {
                sql.push_str(" AND c.subject_id = ?1");
            }
            sql.push_str(" ORDER BY wrongs DESC, c.difficulty DESC LIMIT 10");
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            if let Some(ref sid) = subject_id {
                let mapped = stmt
                    .query_map(params![sid], |r| {
                        Ok(HardContent {
                            id: r.get(0)?,
                            title: r.get(1)?,
                            subject_name: r.get(2)?,
                            difficulty: r.get(3)?,
                            mastery: r.get(4)?,
                            wrong_attempts: r.get(5)?,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                for row in mapped {
                    hardest_contents.push(row.map_err(|e| e.to_string())?);
                }
            } else {
                let mapped = stmt
                    .query_map([], |r| {
                        Ok(HardContent {
                            id: r.get(0)?,
                            title: r.get(1)?,
                            subject_name: r.get(2)?,
                            difficulty: r.get(3)?,
                            mastery: r.get(4)?,
                            wrong_attempts: r.get(5)?,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                for row in mapped {
                    hardest_contents.push(row.map_err(|e| e.to_string())?);
                }
            }
        }

        Ok(StatsPayload {
            overview: StatsOverview {
                subjects,
                contents_total,
                contents_mastered,
                contents_pending,
                exercises_attempted,
                exercises_correct,
                accuracy,
                reviews_count,
                flashcards_studied,
                flashcards_due,
                goals_completed,
            },
            mastery_distribution,
            subject_accuracy,
            timeline,
            hardest_contents,
        })
    })
}

/// Versão **real** do executável em execução (semver do instalador, vinda de `tauri.conf.json`
/// no momento do build). O frontend converte para o rótulo público (`toPublicVersion`).
///
/// 0.5.2.6: antes devolvia o texto fixo "0.5.2.2", então o 0.5.2.5 instalado (0.5.8) mostrava
/// "0.5.2.2" em Atualizações e o updater (corretamente) dizia que não havia nada mais novo.
#[tauri::command]
pub fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn log_update_check(
    state: State<DbState>,
    from_version: Option<String>,
    to_version: Option<String>,
    notes: Option<String>,
    status: String,
) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "INSERT INTO update_history (id, from_version, to_version, notes, status, checked_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                crate::db::new_id(),
                from_version,
                to_version,
                notes,
                status,
                crate::db::now()
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_update_history(state: State<DbState>) -> Result<serde_json::Value, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, from_version, to_version, notes, status, checked_at, installed_at
                 FROM update_history ORDER BY checked_at DESC LIMIT 20",
            )
            .map_err(|e| e.to_string())?;
        let mut items = Vec::new();
        let rows = stmt
            .query_map([], |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "fromVersion": r.get::<_, Option<String>>(1)?,
                    "toVersion": r.get::<_, Option<String>>(2)?,
                    "notes": r.get::<_, Option<String>>(3)?,
                    "status": r.get::<_, String>(4)?,
                    "checkedAt": r.get::<_, String>(5)?,
                    "installedAt": r.get::<_, Option<String>>(6)?,
                }))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(serde_json::Value::Array(items))
    })
}
