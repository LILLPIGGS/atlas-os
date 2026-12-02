use crate::db::{db_path, new_id, now, with_db, DbState};
use rusqlite::params;
use serde_json::{json, Value};
use std::fs;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn list_ai_conversations(
    state: State<DbState>,
    assistant: Option<String>,
) -> Result<Value, String> {
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, assistant, title, context_json, created_at, updated_at,
                    COALESCE(title_locked, 0)
             FROM ai_conversations WHERE deleted_at IS NULL",
        );
        if assistant.as_deref().filter(|s| !s.is_empty()).is_some() {
            sql.push_str(" AND assistant = ?1");
        }
        sql.push_str(" ORDER BY updated_at DESC");
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut rows = if let Some(a) = assistant.filter(|s| !s.is_empty()) {
            stmt.query(params![a]).map_err(|e| e.to_string())?
        } else {
            stmt.query([]).map_err(|e| e.to_string())?
        };
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            out.push(json!({
                "id": row.get::<_, String>(0).map_err(|e| e.to_string())?,
                "assistant": row.get::<_, String>(1).map_err(|e| e.to_string())?,
                "title": row.get::<_, String>(2).map_err(|e| e.to_string())?,
                "contextJson": row.get::<_, Option<String>>(3).ok().flatten(),
                "createdAt": row.get::<_, String>(4).map_err(|e| e.to_string())?,
                "updatedAt": row.get::<_, String>(5).map_err(|e| e.to_string())?,
                "titleLocked": row.get::<_, i64>(6).unwrap_or(0) != 0,
            }));
        }
        Ok(Value::Array(out))
    })
}

#[tauri::command]
pub fn create_ai_conversation(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let assistant = input
            .get("assistant")
            .and_then(|v| v.as_str())
            .unwrap_or("iatlas");
        let title = input
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("Nova conversa");
        let context = input.get("contextJson").and_then(|v| v.as_str());
        conn.execute(
            "INSERT INTO ai_conversations (id, assistant, title, context_json, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![id, assistant, title, context, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({
            "id": id,
            "assistant": assistant,
            "title": title,
            "contextJson": context,
            "createdAt": ts,
            "updatedAt": ts,
            "titleLocked": false
        }))
    })
}

#[tauri::command]
pub fn update_ai_conversation(
    state: State<DbState>,
    id: String,
    patch: Value,
) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(t) = patch.get("title").and_then(|v| v.as_str()) {
            let lock_explicit = patch.get("titleLocked").and_then(|v| v.as_bool());
            let currently_locked: i64 = conn
                .query_row(
                    "SELECT COALESCE(title_locked, 0) FROM ai_conversations WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            // Auto-título (sem titleLocked) não sobrescreve título personalizado
            if currently_locked != 0 && lock_explicit.is_none() {
                // skip title change
            } else {
                let lock = lock_explicit.unwrap_or(false);
                conn.execute(
                    "UPDATE ai_conversations SET title = ?1, title_locked = ?2, updated_at = ?3 WHERE id = ?4",
                    params![t, if lock { 1 } else { 0 }, ts, id],
                )
                .map_err(|e| e.to_string())?;
            }
        } else if let Some(lock) = patch.get("titleLocked").and_then(|v| v.as_bool()) {
            conn.execute(
                "UPDATE ai_conversations SET title_locked = ?1, updated_at = ?2 WHERE id = ?3",
                params![if lock { 1 } else { 0 }, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(c) = patch.get("contextJson") {
            let val = if c.is_null() {
                None
            } else {
                c.as_str().map(|s| s.to_string())
            };
            conn.execute(
                "UPDATE ai_conversations SET context_json = ?1, updated_at = ?2 WHERE id = ?3",
                params![val, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn delete_ai_conversation(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE ai_conversations SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_ai_messages(state: State<DbState>, conversation_id: String) -> Result<Value, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, conversation_id, role, content, sources_json, model, created_at
                 FROM ai_messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query(params![conversation_id])
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            out.push(json!({
                "id": row.get::<_, String>(0).map_err(|e| e.to_string())?,
                "conversationId": row.get::<_, String>(1).map_err(|e| e.to_string())?,
                "role": row.get::<_, String>(2).map_err(|e| e.to_string())?,
                "content": row.get::<_, String>(3).map_err(|e| e.to_string())?,
                "sourcesJson": row.get::<_, Option<String>>(4).ok().flatten(),
                "model": row.get::<_, Option<String>>(5).ok().flatten(),
                "createdAt": row.get::<_, String>(6).map_err(|e| e.to_string())?,
            }));
        }
        Ok(Value::Array(out))
    })
}

#[tauri::command]
pub fn append_ai_message(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let conversation_id = input
            .get("conversationId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "conversationId obrigatório".to_string())?;
        let role = input
            .get("role")
            .and_then(|v| v.as_str())
            .unwrap_or("user");
        let content = input
            .get("content")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let sources = input.get("sourcesJson").and_then(|v| v.as_str());
        let model = input.get("model").and_then(|v| v.as_str());
        conn.execute(
            "INSERT INTO ai_messages (id, conversation_id, role, content, sources_json, model, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![id, conversation_id, role, content, sources, model, ts],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE ai_conversations SET updated_at = ?1 WHERE id = ?2",
            params![ts, conversation_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({
            "id": id,
            "conversationId": conversation_id,
            "role": role,
            "content": content,
            "sourcesJson": sources,
            "model": model,
            "createdAt": ts
        }))
    })
}

#[tauri::command]
pub fn log_ai_error(state: State<DbState>, source: String, message: String) -> Result<(), String> {
    let safe = crate::security::redact_for_log(&message, 800);
    with_db(&state, |conn| {
        conn.execute(
            "INSERT INTO ai_error_log (id, source, message, created_at) VALUES (?1,?2,?3,?4)",
            params![new_id(), source, safe, now()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_ai_errors(state: State<DbState>, limit: Option<i64>) -> Result<Value, String> {
    let lim = limit.unwrap_or(20).clamp(1, 100);
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, source, message, created_at FROM ai_error_log
                 ORDER BY created_at DESC LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![lim]).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            out.push(json!({
                "id": row.get::<_, String>(0).map_err(|e| e.to_string())?,
                "source": row.get::<_, String>(1).map_err(|e| e.to_string())?,
                "message": row.get::<_, String>(2).map_err(|e| e.to_string())?,
                "createdAt": row.get::<_, String>(3).map_err(|e| e.to_string())?,
            }));
        }
        Ok(Value::Array(out))
    })
}

#[tauri::command]
pub fn get_diagnostics(app: AppHandle, state: State<DbState>) -> Result<Value, String> {
    let path = db_path(&app)?;
    let db_size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    let library_dir = app
        .path()
        .app_data_dir()
        .map(|d| d.join("library"))
        .ok();
    let mut library_files = 0u64;
    let mut broken = Vec::new();

    with_db(&state, |conn| {
        let courses: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM courses WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let subjects: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM subjects WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let contents: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM contents WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let library_items: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM library_items WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let mind_maps: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM mind_maps WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let mut stmt = conn
            .prepare(
                "SELECT id, title, path FROM library_items
                 WHERE deleted_at IS NULL AND path IS NOT NULL AND path != ''",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let id: String = row.get(0).map_err(|e| e.to_string())?;
            let title: String = row.get(1).map_err(|e| e.to_string())?;
            let p: String = row.get(2).map_err(|e| e.to_string())?;
            if p.starts_with("idb://") {
                continue;
            }
            if std::path::Path::new(&p).is_file() {
                library_files += 1;
            } else {
                broken.push(json!({ "id": id, "title": title, "path": p }));
            }
        }

        if let Some(dir) = &library_dir {
            if dir.is_dir() {
                if let Ok(rd) = fs::read_dir(dir) {
                    library_files = library_files.max(rd.filter_map(|e| e.ok()).count() as u64);
                }
            }
        }

        let iatlas_engine = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'ai.iatlas.engine'",
                [],
                |r| r.get::<_, String>(0),
            )
            .unwrap_or_else(|_| "local".into());

        let openai_ok =
            crate::security::secrets::has_secret(&app, crate::security::secrets::OPENAI_ACCOUNT);
        let anthropic_ok = crate::security::secrets::has_secret(
            &app,
            crate::security::secrets::ANTHROPIC_ACCOUNT,
        );

        Ok(json!({
            "version": app.package_info().version.to_string(),
            "dbPath": path.to_string_lossy(),
            "dbSizeBytes": db_size,
            "counts": {
                "courses": courses,
                "subjects": subjects,
                "contents": contents,
                "libraryItems": library_items,
                "mindMaps": mind_maps,
                "libraryFilesOnDisk": library_files,
            },
            "brokenLibraryPaths": broken,
            "providers": {
                "openaiConfigured": openai_ok,
                "anthropicConfigured": anthropic_ok,
                "iatlasEngine": iatlas_engine,
                "credentialStorage": "os-keyring-or-encrypted-fallback",
            }
        }))
    })
}
