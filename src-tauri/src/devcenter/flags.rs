//! Feature Flags do Atlas Test. O catálogo (nome, descrição, padrão, reinício) fica na
//! interface (`src/features/devcenter/flags.ts`); aqui ficam só os valores escolhidos e o
//! histórico de alterações. Na build oficial este módulo não existe e todas as flags valem o
//! padrão desligado.

use super::{logs, now, DevState};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlagChange {
    pub id: i64,
    pub key: String,
    pub enabled: Option<bool>,
    pub action: String,
    pub ts: String,
}

pub fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-' | '_'))
}

pub fn enabled_keys(conn: &Connection) -> Vec<String> {
    conn.prepare("SELECT key FROM feature_flags WHERE enabled = 1 ORDER BY key")
        .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
        .unwrap_or_default()
}

pub fn overrides(conn: &Connection) -> Result<BTreeMap<String, bool>, String> {
    let mut stmt = conn
        .prepare("SELECT key, enabled FROM feature_flags")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? == 1)))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<BTreeMap<_, _>, _>>().map_err(|e| e.to_string())
}

pub fn set(conn: &Connection, key: &str, enabled: bool) -> Result<(), String> {
    if !valid_key(key) {
        return Err(format!("Nome de flag inválido: {key}"));
    }
    let ts = now();
    conn.execute(
        "INSERT INTO feature_flags (key, enabled, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at",
        params![key, enabled as i64, ts],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO flag_changes (key, enabled, action, ts) VALUES (?1, ?2, 'set', ?3)",
        params![key, enabled as i64, ts],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn reset(conn: &Connection) -> Result<usize, String> {
    let n = conn.execute("DELETE FROM feature_flags", []).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO flag_changes (key, enabled, action, ts) VALUES ('*', NULL, 'reset', ?1)",
        params![now()],
    )
    .map_err(|e| e.to_string())?;
    Ok(n)
}

#[tauri::command]
pub fn dev_flags_get(dev: tauri::State<'_, DevState>) -> Result<BTreeMap<String, bool>, String> {
    overrides(&dev.conn())
}

#[tauri::command]
pub fn dev_flag_set(dev: tauri::State<'_, DevState>, key: String, enabled: bool) -> Result<(), String> {
    let conn = dev.conn();
    set(&conn, &key, enabled)?;
    logs::insert(
        &conn,
        "INFO",
        "flags",
        "devcenter",
        &format!("Flag {key} {}", if enabled { "ativada" } else { "desativada" }),
        None,
    );
    Ok(())
}

#[tauri::command]
pub fn dev_flags_reset(dev: tauri::State<'_, DevState>) -> Result<usize, String> {
    let conn = dev.conn();
    let n = reset(&conn)?;
    logs::insert(&conn, "INFO", "flags", "devcenter", "Flags restauradas para o padrão", None);
    Ok(n)
}

#[tauri::command]
pub fn dev_flag_changes(dev: tauri::State<'_, DevState>) -> Result<Vec<FlagChange>, String> {
    let conn = dev.conn();
    let mut stmt = conn
        .prepare("SELECT id, key, enabled, action, ts FROM flag_changes ORDER BY id DESC LIMIT 100")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(FlagChange {
                id: r.get(0)?,
                key: r.get(1)?,
                enabled: r.get::<_, Option<i64>>(2)?.map(|v| v == 1),
                action: r.get(3)?,
                ts: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_reset_and_history() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(super::super::SCHEMA).unwrap();
        set(&c, "dev.perf-hud", true).unwrap();
        set(&c, "dev.perf-hud", false).unwrap();
        set(&c, "dev.verbose-ipc", true).unwrap();
        assert_eq!(enabled_keys(&c), vec!["dev.verbose-ipc".to_string()]);
        assert_eq!(overrides(&c).unwrap().len(), 2);
        reset(&c).unwrap();
        assert!(overrides(&c).unwrap().is_empty());
        let changes: i64 = c.query_row("SELECT COUNT(*) FROM flag_changes", [], |r| r.get(0)).unwrap();
        assert_eq!(changes, 4);
        assert!(set(&c, "DROP TABLE", true).is_err());
    }
}
