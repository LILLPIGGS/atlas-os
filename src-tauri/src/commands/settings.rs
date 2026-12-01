use crate::db::{with_db, DbState};
use rusqlite::params;
use serde_json::{json, Value};
use tauri::State;

#[tauri::command]
pub fn get_setting(state: State<DbState>, key: String) -> Result<Option<String>, String> {
    with_db(&state, |conn| {
        conn.query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![key],
            |r| r.get(0),
        )
        .optional_result()
    })
}

trait OptionalResult<T> {
    fn optional_result(self) -> Result<Option<T>, String>;
}

impl<T> OptionalResult<T> for Result<T, rusqlite::Error> {
    fn optional_result(self) -> Result<Option<T>, String> {
        match self {
            Ok(v) => Ok(Some(v)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[tauri::command]
pub fn set_setting(state: State<DbState>, key: String, value: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

fn is_secret_setting(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.contains("api_key") || k.contains("apikey") || k.contains("secret") || k.contains("token")
}

#[tauri::command]
pub fn list_settings(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare("SELECT key, value FROM settings")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        let mut map = serde_json::Map::new();
        for row in rows {
            let (k, v) = row.map_err(|e| e.to_string())?;
            if is_secret_setting(&k) {
                map.insert(
                    k,
                    json!(if v.is_empty() {
                        ""
                    } else {
                        "••••••••"
                    }),
                );
            } else {
                map.insert(k, json!(v));
            }
        }
        Ok(Value::Object(map))
    })
}
