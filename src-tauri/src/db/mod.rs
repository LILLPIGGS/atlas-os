mod migrate;
mod models;

pub use migrate::run_migrations;
pub use models::*;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

pub struct DbState(pub Mutex<Connection>);

pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Não foi possível resolver o diretório de dados: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("atlas.db"))
}

pub fn open_db(path: &PathBuf) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;",
    )
    .map_err(|e| e.to_string())?;
    run_migrations(&conn)?;
    seed_defaults(&conn)?;
    Ok(conn)
}

fn seed_defaults(conn: &Connection) -> Result<(), String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM dashboard_widgets",
            [],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    if count == 0 {
        let widgets = [
            ("upcoming_assessments", 0),
            ("active_subjects", 1),
            ("pending_contents", 2),
            ("recommended_reviews", 3),
            ("recent_performance", 4),
            ("goals", 5),
            ("subject_progress", 6),
            ("continue_study", 7),
            ("recent_activity", 8),
        ];
        for (key, pos) in widgets {
            conn.execute(
                "INSERT INTO dashboard_widgets (id, widget_key, enabled, position) VALUES (?1, ?2, 1, ?3)",
                params![Uuid::new_v4().to_string(), key, pos],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let theme: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'theme'",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if theme.is_none() {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('theme', 'dark')",
            [],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('locale', 'pt-BR')",
            [],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('auto_backup', 'false')",
            [],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}

pub fn with_db<T, F>(state: &State<DbState>, f: F) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, String>,
{
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    f(&conn)
}

pub fn log_activity(
    conn: &Connection,
    kind: &str,
    title: &str,
    entity_type: Option<&str>,
    entity_id: Option<&str>,
    meta: Option<Value>,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO activity_log (id, kind, title, entity_type, entity_id, meta_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            new_id(),
            kind,
            title,
            entity_type,
            entity_id,
            meta.map(|v| v.to_string()),
            now()
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
