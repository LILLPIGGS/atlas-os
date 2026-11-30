use crate::db::{
    log_activity, new_id, now, with_db, DbState, Goal, StudyPlan, StudyPlanItem, Task,
};
use rusqlite::params;
use serde::Deserialize;
use tauri::State;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub title: String,
    pub description: Option<String>,
    pub due_date: Option<String>,
    pub priority: Option<i64>,
    pub status: Option<String>,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub assessment_id: Option<String>,
    pub position: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalInput {
    pub title: String,
    pub description: Option<String>,
    pub target_date: Option<String>,
    pub status: Option<String>,
    pub progress: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyPlanInput {
    pub title: String,
    pub target_date: Option<String>,
    pub notes: Option<String>,
    pub content_ids: Option<Vec<String>>,
}

fn map_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        due_date: row.get(3)?,
        priority: row.get(4)?,
        status: row.get(5)?,
        subject_id: row.get(6)?,
        content_id: row.get(7)?,
        assessment_id: row.get(8)?,
        position: row.get(9)?,
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

#[tauri::command]
pub fn list_tasks(
    state: State<DbState>,
    status: Option<String>,
    due_before: Option<String>,
) -> Result<Vec<Task>, String> {
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, title, description, due_date, priority, status, subject_id, content_id,
                    assessment_id, position, created_at, updated_at FROM tasks WHERE 1=1",
        );
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(st) = status {
            sql.push_str(" AND status = ?");
            values.push(Box::new(st));
        }
        if let Some(due) = due_before {
            sql.push_str(" AND due_date IS NOT NULL AND date(due_date) <= date(?)");
            values.push(Box::new(due));
        }
        sql.push_str(" ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'doing' THEN 1 ELSE 2 END, priority DESC, due_date ASC NULLS LAST");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_task)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_task(state: State<DbState>, input: TaskInput) -> Result<Task, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO tasks (id, title, description, due_date, priority, status, subject_id, content_id,
             assessment_id, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                id,
                input.title,
                input.description,
                input.due_date,
                input.priority.unwrap_or(3),
                input.status.unwrap_or_else(|| "todo".into()),
                input.subject_id,
                input.content_id,
                input.assessment_id,
                input.position.unwrap_or(0),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "create",
            &format!("Tarefa criada: {}", input.title),
            Some("task"),
            Some(&id),
            None,
        )?;
        conn.query_row(
            "SELECT id, title, description, due_date, priority, status, subject_id, content_id,
                    assessment_id, position, created_at, updated_at FROM tasks WHERE id = ?1",
            params![id],
            map_task,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_task(state: State<DbState>, id: String, input: TaskInput) -> Result<Task, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE tasks SET title = ?1, description = ?2, due_date = ?3, priority = ?4, status = ?5,
             subject_id = ?6, content_id = ?7, assessment_id = ?8, position = ?9, updated_at = ?10 WHERE id = ?11",
            params![
                input.title,
                input.description,
                input.due_date,
                input.priority.unwrap_or(3),
                input.status.unwrap_or_else(|| "todo".into()),
                input.subject_id,
                input.content_id,
                input.assessment_id,
                input.position.unwrap_or(0),
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, description, due_date, priority, status, subject_id, content_id,
                    assessment_id, position, created_at, updated_at FROM tasks WHERE id = ?1",
            params![id],
            map_task,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_task(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_goals(state: State<DbState>) -> Result<Vec<Goal>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, title, description, target_date, status, progress, created_at, updated_at
                 FROM goals ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, target_date ASC NULLS LAST",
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
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_goal(state: State<DbState>, input: GoalInput) -> Result<Goal, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO goals (id, title, description, target_date, status, progress, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                input.title,
                input.description,
                input.target_date,
                input.status.unwrap_or_else(|| "active".into()),
                input.progress.unwrap_or(0.0),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, description, target_date, status, progress, created_at, updated_at FROM goals WHERE id = ?1",
            params![id],
            |r| {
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
            },
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_goal(state: State<DbState>, id: String, input: GoalInput) -> Result<Goal, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE goals SET title = ?1, description = ?2, target_date = ?3, status = ?4, progress = ?5, updated_at = ?6 WHERE id = ?7",
            params![
                input.title,
                input.description,
                input.target_date,
                input.status.unwrap_or_else(|| "active".into()),
                input.progress.unwrap_or(0.0),
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, description, target_date, status, progress, created_at, updated_at FROM goals WHERE id = ?1",
            params![id],
            |r| {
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
            },
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_goal(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM goals WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

fn map_study_plan(row: &rusqlite::Row<'_>) -> rusqlite::Result<StudyPlan> {
    Ok(StudyPlan {
        id: row.get(0)?,
        title: row.get(1)?,
        target_date: row.get(2)?,
        notes: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
        deleted_at: row.get(6)?,
        archived: row.get::<_, i64>(7)? != 0,
    })
}

const STUDY_PLAN_COLS: &str =
    "id, title, target_date, notes, created_at, updated_at, deleted_at, archived";

#[tauri::command]
pub fn list_study_plans(
    state: State<DbState>,
    include_archived: Option<bool>,
) -> Result<Vec<StudyPlan>, String> {
    with_db(&state, |conn| {
        let include = include_archived.unwrap_or(false);
        let sql = if include {
            format!(
                "SELECT {STUDY_PLAN_COLS} FROM study_plans WHERE deleted_at IS NULL ORDER BY created_at DESC"
            )
        } else {
            format!(
                "SELECT {STUDY_PLAN_COLS} FROM study_plans WHERE deleted_at IS NULL AND archived = 0 ORDER BY created_at DESC"
            )
        };
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], map_study_plan)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_study_plan(state: State<DbState>, input: StudyPlanInput) -> Result<StudyPlan, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO study_plans (id, title, target_date, notes, created_at, updated_at, archived)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
            params![id, input.title, input.target_date, input.notes, ts, ts],
        )
        .map_err(|e| e.to_string())?;

        if let Some(content_ids) = input.content_ids {
            let dates = distribute_dates(&content_ids, input.target_date.as_deref());
            for (i, (cid, date)) in content_ids.iter().zip(dates.iter()).enumerate() {
                conn.execute(
                    "INSERT INTO study_plan_items (id, plan_id, content_id, scheduled_date, status, position)
                     VALUES (?1, ?2, ?3, ?4, 'pending', ?5)",
                    params![new_id(), id, cid, date, i as i64],
                )
                .map_err(|e| e.to_string())?;
            }
        }

        log_activity(
            conn,
            "create",
            &format!("Plano de estudos criado: {}", input.title),
            Some("study_plan"),
            Some(&id),
            None,
        )?;

        let sql = format!("SELECT {STUDY_PLAN_COLS} FROM study_plans WHERE id = ?1");
        conn.query_row(&sql, params![id], map_study_plan)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn archive_study_plan(
    state: State<DbState>,
    id: String,
    archived: bool,
) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "UPDATE study_plans SET archived = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
            params![archived as i64, now(), id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn delete_study_plan(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        // Soft-delete: conteúdos/tarefas acadêmicas permanecem.
        let title: String = conn
            .query_row(
                "SELECT title FROM study_plans WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| "plano".into());
        let ts = now();
        conn.execute(
            "UPDATE study_plans SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "delete",
            &format!("Plano de estudos excluído: {title}"),
            Some("study_plan"),
            Some(&id),
            None,
        )?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_study_plan_items(
    state: State<DbState>,
    plan_id: String,
) -> Result<Vec<StudyPlanItem>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, plan_id, content_id, scheduled_date, status, position
                 FROM study_plan_items WHERE plan_id = ?1 ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![plan_id], |r| {
                Ok(StudyPlanItem {
                    id: r.get(0)?,
                    plan_id: r.get(1)?,
                    content_id: r.get(2)?,
                    scheduled_date: r.get(3)?,
                    status: r.get(4)?,
                    position: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn update_study_plan_item_status(
    state: State<DbState>,
    id: String,
    status: String,
) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "UPDATE study_plan_items SET status = ?1 WHERE id = ?2",
            params![status, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn redistribute_study_plan(
    state: State<DbState>,
    plan_id: String,
) -> Result<Vec<StudyPlanItem>, String> {
    with_db(&state, |conn| {
        let target: Option<String> = conn
            .query_row(
                "SELECT target_date FROM study_plans WHERE id = ?1",
                params![plan_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;

        let mut pending_ids = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT content_id FROM study_plan_items WHERE plan_id = ?1 AND status = 'pending' ORDER BY position",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![plan_id], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            for row in rows {
                pending_ids.push(row.map_err(|e| e.to_string())?);
            }
        }

        let dates = distribute_dates(&pending_ids, target.as_deref());
        for (i, (cid, date)) in pending_ids.iter().zip(dates.iter()).enumerate() {
            conn.execute(
                "UPDATE study_plan_items SET scheduled_date = ?1, position = ?2
                 WHERE plan_id = ?3 AND content_id = ?4 AND status = 'pending'",
                params![date, i as i64, plan_id, cid],
            )
            .map_err(|e| e.to_string())?;
        }

        let mut stmt = conn
            .prepare(
                "SELECT id, plan_id, content_id, scheduled_date, status, position
                 FROM study_plan_items WHERE plan_id = ?1 ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![plan_id], |r| {
                Ok(StudyPlanItem {
                    id: r.get(0)?,
                    plan_id: r.get(1)?,
                    content_id: r.get(2)?,
                    scheduled_date: r.get(3)?,
                    status: r.get(4)?,
                    position: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

fn distribute_dates(content_ids: &[String], target_date: Option<&str>) -> Vec<Option<String>> {
    if content_ids.is_empty() {
        return Vec::new();
    }
    let today = chrono::Local::now().date_naive();
    let end = target_date
        .and_then(|d| chrono::NaiveDate::parse_from_str(&d[..d.len().min(10)], "%Y-%m-%d").ok())
        .unwrap_or_else(|| today + chrono::Duration::days(content_ids.len() as i64));

    let days = (end - today).num_days().max(1) as usize;
    let mut result = Vec::with_capacity(content_ids.len());
    for (i, _) in content_ids.iter().enumerate() {
        let offset = if content_ids.len() == 1 {
            0
        } else {
            (i * days) / content_ids.len().saturating_sub(1).max(1)
        };
        let date = today + chrono::Duration::days(offset.min(days) as i64);
        result.push(Some(date.format("%Y-%m-%d").to_string()));
    }
    result
}
