use rusqlite::{params, Connection};

const MIGRATION_001: &str = include_str!("../migrations/001_initial.sql");
const MIGRATION_002: &str = include_str!("../migrations/002_phase2.sql");
const MIGRATION_003: &str = include_str!("../migrations/003_phase35.sql");
const MIGRATION_004: &str = include_str!("../migrations/004_content_position.sql");
const MIGRATION_005: &str = include_str!("../migrations/005_phase40.sql");
const MIGRATION_006: &str = include_str!("../migrations/006_phase045.sql");
const MIGRATION_007: &str = include_str!("../migrations/007_phase50.sql");
const MIGRATION_008: &str = include_str!("../migrations/008_phase51.sql");
const MIGRATION_009: &str = include_str!("../migrations/009_phase52.sql");
const MIGRATION_010: &str = include_str!("../migrations/010_study_flow.sql");
const MIGRATION_011: &str = include_str!("../migrations/011_session_origin.sql");

/// Última migração conhecida por este binário (usada pelo Developer Center para conferir o
/// esquema e recusar backups de uma versão futura). Ao criar a 012, atualize aqui — o teste
/// `latest_migration_matches_runner` falha se ficar desatualizado.
#[cfg_attr(not(feature = "devcenter"), allow(dead_code))]
pub const LATEST_MIGRATION: i64 = 11;

/// Aplica uma migração e registra a versão **na mesma transação** (ATL-017): se qualquer
/// comando falhar, nada fica pela metade e a versão não é marcada como aplicada.
fn apply(conn: &Connection, version: i64, sql: &str) -> Result<(), String> {
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| format!("Falha ao iniciar a migração {version:03}: {e}"))?;
    tx.execute_batch(sql)
        .map_err(|e| format!("Falha na migração {version:03}: {e}"))?;
    tx.execute(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
        params![version, chrono::Utc::now().to_rfc3339()],
    )
    .map_err(|e| e.to_string())?;
    tx.commit()
        .map_err(|e| format!("Falha ao concluir a migração {version:03}: {e}"))
}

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
        apply(conn, 1, MIGRATION_001)?;
    }
    if current < 2 {
        apply(conn, 2, MIGRATION_002)?;
        seed_dashboard_v2(conn)?;
    }
    if current < 3 {
        apply(conn, 3, MIGRATION_003)?;
    }
    if current < 4 {
        apply(conn, 4, MIGRATION_004)?;
    }
    if current < 5 {
        apply(conn, 5, MIGRATION_005)?;
    }
    if current < 6 {
        apply(conn, 6, MIGRATION_006)?;
    }
    if current < 7 {
        apply(conn, 7, MIGRATION_007)?;
    }
    if current < 8 {
        apply(conn, 8, MIGRATION_008)?;
    }
    if current < 9 {
        apply(conn, 9, MIGRATION_009)?;
    }
    if current < 10 {
        apply(conn, 10, MIGRATION_010)?;
    }
    if current < 11 {
        apply(conn, 11, MIGRATION_011)?;
    }

    Ok(())
}

fn seed_dashboard_v2(conn: &Connection) -> Result<(), String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM dashboard_items", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if count > 0 {
        return Ok(());
    }

    // Prefer existing widget preferences when migrating
    let mut legacy = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT widget_key, enabled, position FROM dashboard_widgets ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)? != 0,
                    r.get::<_, i64>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            legacy.push(row.map_err(|e| e.to_string())?);
        }
    }

    let defaults = [
        ("continue_study", "md"),
        ("upcoming_assessments", "md"),
        ("active_subjects", "md"),
        ("pending_contents", "md"),
        ("recommended_reviews", "md"),
        ("goals", "md"),
        ("recent_performance", "md"),
        ("subject_progress", "lg"),
        ("recent_activity", "md"),
        ("flashcards_due", "md"),
        ("tasks_today", "md"),
        ("countdown_next_exam", "sm"),
    ];

    let ts = chrono::Utc::now().to_rfc3339();
    if legacy.is_empty() {
        for (i, (key, size)) in defaults.iter().enumerate() {
            conn.execute(
                "INSERT INTO dashboard_items (id, widget_type, size, position, enabled, hidden, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 1, 0, ?5, ?6)",
                params![uuid::Uuid::new_v4().to_string(), key, size, i as i64, ts, ts],
            )
            .map_err(|e| e.to_string())?;
        }
    } else {
        for (key, enabled, position) in legacy {
            let size = defaults
                .iter()
                .find(|(k, _)| *k == key.as_str())
                .map(|(_, s)| *s)
                .unwrap_or("md");
            conn.execute(
                "INSERT INTO dashboard_items (id, widget_type, size, position, enabled, hidden, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
                params![
                    uuid::Uuid::new_v4().to_string(),
                    key,
                    size,
                    position,
                    enabled as i64,
                    ts,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        // Ensure new phase-2 widgets exist (disabled by default if not present)
        for (key, size) in [
            ("flashcards_due", "md"),
            ("tasks_today", "md"),
            ("countdown_next_exam", "sm"),
            ("weekly_stats", "md"),
            ("hardest_contents", "md"),
        ] {
            let exists: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM dashboard_items WHERE widget_type = ?1",
                    params![key],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            if exists == 0 {
                let max_pos: i64 = conn
                    .query_row(
                        "SELECT COALESCE(MAX(position), -1) FROM dashboard_items",
                        [],
                        |r| r.get(0),
                    )
                    .map_err(|e| e.to_string())?;
                conn.execute(
                    "INSERT INTO dashboard_items (id, widget_type, size, position, enabled, hidden, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, 0, 0, ?5, ?6)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        key,
                        size,
                        max_pos + 1,
                        ts,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// ATL-017: uma migração que falha no meio não deixa tabelas pela metade nem marca a versão.
    #[test]
    fn failed_migration_leaves_nothing_behind() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        let broken = "CREATE TABLE atl017_parcial (x INTEGER); ALTER TABLE tabela_que_nao_existe ADD COLUMN y TEXT;";
        let err = apply(&conn, 999, broken).unwrap_err();
        assert!(err.contains("999"), "{err}");
        let partial: i64 = conn
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE name = 'atl017_parcial'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(partial, 0, "a primeira instrução foi desfeita");
        let recorded: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations WHERE version = 999", [], |r| r.get(0))
            .unwrap();
        assert_eq!(recorded, 0, "versão não marcada como aplicada");
        // e a conexão continua utilizável
        apply(&conn, 999, "CREATE TABLE atl017_ok (x INTEGER);").unwrap();
    }

    #[test]
    fn latest_migration_matches_runner() {
        let conn = Connection::open_in_memory().unwrap();
        run_migrations(&conn).unwrap();
        let max: i64 = conn
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0))
            .unwrap();
        assert_eq!(max, LATEST_MIGRATION);
    }
}
