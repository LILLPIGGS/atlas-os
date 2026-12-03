use crate::db::{log_activity, new_id, now, with_db, DbState, Exercise, ExerciseAttempt};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseInput {
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub title: String,
    pub stem_md: String,
    pub kind: String,
    pub options_json: Option<String>,
    pub answer_md: Option<String>,
    pub solution_md: Option<String>,
    pub difficulty: Option<i64>,
    pub tags: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttemptInput {
    pub exercise_id: String,
    pub answer_given: Option<String>,
    pub is_correct: Option<bool>,
    pub time_spent_sec: Option<i64>,
}

fn map_exercise(row: &rusqlite::Row<'_>) -> rusqlite::Result<Exercise> {
    Ok(Exercise {
        id: row.get(0)?,
        subject_id: row.get(1)?,
        content_id: row.get(2)?,
        title: row.get(3)?,
        stem_md: row.get(4)?,
        kind: row.get(5)?,
        options_json: row.get(6)?,
        answer_md: row.get(7)?,
        solution_md: row.get(8)?,
        difficulty: row.get(9)?,
        tags: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
        deleted_at: row.get(13)?,
    })
}

const EXERCISE_COLS: &str = "id, subject_id, content_id, title, stem_md, kind, options_json, answer_md, solution_md,
                    difficulty, tags, created_at, updated_at, deleted_at";

#[tauri::command]
pub fn list_exercises(
    state: State<DbState>,
    subject_id: Option<String>,
    content_id: Option<String>,
    difficulty: Option<i64>,
) -> Result<Vec<Exercise>, String> {
    with_db(&state, |conn| {
        let mut sql = format!("SELECT {EXERCISE_COLS} FROM exercises WHERE deleted_at IS NULL");
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(sid) = subject_id {
            sql.push_str(" AND subject_id = ?");
            values.push(Box::new(sid));
        }
        if let Some(cid) = content_id {
            sql.push_str(" AND content_id = ?");
            values.push(Box::new(cid));
        }
        if let Some(d) = difficulty {
            sql.push_str(" AND difficulty = ?");
            values.push(Box::new(d));
        }
        sql.push_str(" ORDER BY updated_at DESC");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_exercise)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_exercise(state: State<DbState>, id: String) -> Result<Option<Exercise>, String> {
    with_db(&state, |conn| {
        let sql = format!("SELECT {EXERCISE_COLS} FROM exercises WHERE id = ?1 AND deleted_at IS NULL");
        conn.query_row(&sql, params![id], map_exercise)
            .optional()
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn create_exercise(state: State<DbState>, input: ExerciseInput) -> Result<Exercise, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, options_json, answer_md,
             solution_md, difficulty, tags, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                id,
                input.subject_id,
                input.content_id,
                input.title,
                input.stem_md,
                input.kind,
                input.options_json,
                input.answer_md,
                input.solution_md,
                input.difficulty.unwrap_or(3),
                input.tags,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "create",
            &format!("Exercício criado: {}", input.title),
            Some("exercise"),
            Some(&id),
            None,
        )?;
        let sql = format!("SELECT {EXERCISE_COLS} FROM exercises WHERE id = ?1");
        conn.query_row(&sql, params![id], map_exercise)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_exercise(
    state: State<DbState>,
    id: String,
    input: ExerciseInput,
) -> Result<Exercise, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE exercises SET subject_id = ?1, content_id = ?2, title = ?3, stem_md = ?4, kind = ?5,
             options_json = ?6, answer_md = ?7, solution_md = ?8, difficulty = ?9, tags = ?10, updated_at = ?11
             WHERE id = ?12 AND deleted_at IS NULL",
            params![
                input.subject_id,
                input.content_id,
                input.title,
                input.stem_md,
                input.kind,
                input.options_json,
                input.answer_md,
                input.solution_md,
                input.difficulty.unwrap_or(3),
                input.tags,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {EXERCISE_COLS} FROM exercises WHERE id = ?1");
        conn.query_row(&sql, params![id], map_exercise)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_exercise(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE exercises SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn delete_exercises_bulk(state: State<DbState>, ids: Vec<String>) -> Result<i64, String> {
    with_db(&state, |conn| {
        let ts = now();
        let mut count = 0i64;
        for id in ids {
            let n = conn
                .execute(
                    "UPDATE exercises SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
                    params![ts, id],
                )
                .map_err(|e| e.to_string())?;
            count += n as i64;
        }
        Ok(count)
    })
}

#[tauri::command]
pub fn delete_exercises_by_subject(state: State<DbState>, subject_id: String) -> Result<i64, String> {
    with_db(&state, |conn| {
        let ts = now();
        let n = conn
            .execute(
                "UPDATE exercises SET deleted_at = ?1, updated_at = ?1
                 WHERE subject_id = ?2 AND deleted_at IS NULL",
                params![ts, subject_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(n as i64)
    })
}

#[tauri::command]
pub fn delete_exercises_by_content(state: State<DbState>, content_id: String) -> Result<i64, String> {
    with_db(&state, |conn| {
        let ts = now();
        let n = conn
            .execute(
                "UPDATE exercises SET deleted_at = ?1, updated_at = ?1
                 WHERE content_id = ?2 AND deleted_at IS NULL",
                params![ts, content_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(n as i64)
    })
}

#[tauri::command]
pub fn record_attempt(state: State<DbState>, input: AttemptInput) -> Result<ExerciseAttempt, String> {
    with_db(&state, |conn| {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let wrong = input.is_correct == Some(false);
        let exercise_id = input.exercise_id.clone();
        let attempt = insert_attempt(&tx, input)?;
        // 0.5.2.6: erro registrado fora de sessão também rebaixa o domínio do conteúdo do exercício.
        if wrong {
            if let Some(cid) = super::study::exercise_content_id(&tx, &exercise_id)? {
                super::study::register_error(&tx, &cid, "exercise")?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(attempt)
    })
}

/// Grava uma tentativa (usada pela tela do exercício e pelas sessões de estudo).
pub(crate) fn insert_attempt(
    conn: &rusqlite::Connection,
    input: AttemptInput,
) -> Result<ExerciseAttempt, String> {
    insert_attempt_from(conn, input, None)
}

/// ATL-051: `session_id` marca a tentativa feita dentro de uma sessão de estudo.
pub(crate) fn insert_attempt_from(
    conn: &rusqlite::Connection,
    input: AttemptInput,
    session_id: Option<&str>,
) -> Result<ExerciseAttempt, String> {
    {
        let id = new_id();
        let ts = now();
        let is_correct = input.is_correct.map(|v| v as i64);
        conn.execute(
            "INSERT INTO exercise_attempts (id, exercise_id, answer_given, is_correct, time_spent_sec, created_at, session_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                input.exercise_id,
                input.answer_given,
                is_correct,
                input.time_spent_sec,
                ts,
                session_id
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "attempt",
            "Tentativa de exercício registrada",
            Some("exercise"),
            Some(&input.exercise_id),
            None,
        )?;
        Ok(ExerciseAttempt {
            id,
            exercise_id: input.exercise_id,
            answer_given: input.answer_given,
            is_correct: input.is_correct,
            time_spent_sec: input.time_spent_sec,
            created_at: ts,
        })
    }
}

#[tauri::command]
pub fn list_attempts(
    state: State<DbState>,
    exercise_id: String,
) -> Result<Vec<ExerciseAttempt>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, exercise_id, answer_given, is_correct, time_spent_sec, created_at
                 FROM exercise_attempts WHERE exercise_id = ?1 ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![exercise_id], |r| {
                let is_correct: Option<i64> = r.get(3)?;
                Ok(ExerciseAttempt {
                    id: r.get(0)?,
                    exercise_id: r.get(1)?,
                    answer_given: r.get(2)?,
                    is_correct: is_correct.map(|v| v != 0),
                    time_spent_sec: r.get(4)?,
                    created_at: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncorrectAttemptRow {
    pub id: String,
    pub exercise_id: String,
    pub exercise_title: String,
    pub subject_id: Option<String>,
    pub answer_given: Option<String>,
    pub created_at: String,
}

#[tauri::command]
pub fn list_incorrect_attempts(
    state: State<DbState>,
    limit: Option<i64>,
) -> Result<Vec<IncorrectAttemptRow>, String> {
    let lim = limit.unwrap_or(100).clamp(1, 500);
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT ea.id, ea.exercise_id, e.title, e.subject_id, ea.answer_given, ea.created_at
                 FROM exercise_attempts ea
                 JOIN exercises e ON e.id = ea.exercise_id
                 WHERE ea.is_correct = 0
                 ORDER BY ea.created_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![lim], |r| {
                Ok(IncorrectAttemptRow {
                    id: r.get(0)?,
                    exercise_id: r.get(1)?,
                    exercise_title: r.get(2)?,
                    subject_id: r.get(3)?,
                    answer_given: r.get(4)?,
                    created_at: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_exercise_session(
    state: State<DbState>,
    subject_id: Option<String>,
    content_id: Option<String>,
    difficulty: Option<i64>,
    limit: Option<i64>,
) -> Result<Vec<Exercise>, String> {
    let lim = limit.unwrap_or(10).clamp(1, 100);
    with_db(&state, |conn| {
        let mut sql = format!("SELECT {EXERCISE_COLS} FROM exercises WHERE deleted_at IS NULL");
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(sid) = subject_id {
            sql.push_str(" AND subject_id = ?");
            values.push(Box::new(sid));
        }
        if let Some(cid) = content_id {
            sql.push_str(" AND content_id = ?");
            values.push(Box::new(cid));
        }
        if let Some(d) = difficulty {
            sql.push_str(" AND difficulty = ?");
            values.push(Box::new(d));
        }
        sql.push_str(" ORDER BY RANDOM() LIMIT ?");
        values.push(Box::new(lim));
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_exercise)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}
