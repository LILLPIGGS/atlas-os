use rusqlite::{params, Connection};

const MIGRATION_001: &str = include_str!("../migrations/001_initial.sql");

pub fn run_migrations(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );",
    )
    .map_err(|e| e.to_string())?;

    let current: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    if current < 1 {
        conn.execute_batch(MIGRATION_001)
            .map_err(|e| format!("Falha na migração 001: {e}"))?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![chrono::Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}
