use crate::db::{new_id, now, with_db, DbState};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardItem {
    pub id: String,
    pub widget_type: String,
    pub custom_widget_id: Option<String>,
    pub title_override: Option<String>,
    pub size: String,
    pub position: i64,
    pub enabled: bool,
    pub hidden: bool,
    pub config_json: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomWidget {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub size: String,
    pub content_type: String,
    pub config_json: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardItemUpdate {
    pub id: String,
    pub position: i64,
    pub enabled: bool,
    pub hidden: bool,
    pub size: Option<String>,
    pub title_override: Option<String>,
    pub config_json: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomWidgetInput {
    pub name: String,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
    pub content_type: String,
    pub config_json: Option<String>,
}

#[tauri::command]
pub fn list_dashboard_items(state: State<DbState>) -> Result<Vec<DashboardItem>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, widget_type, custom_widget_id, title_override, size, position, enabled, hidden, config_json, created_at, updated_at
                 FROM dashboard_items ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(DashboardItem {
                    id: r.get(0)?,
                    widget_type: r.get(1)?,
                    custom_widget_id: r.get(2)?,
                    title_override: r.get(3)?,
                    size: r.get(4)?,
                    position: r.get(5)?,
                    enabled: r.get::<_, i64>(6)? != 0,
                    hidden: r.get::<_, i64>(7)? != 0,
                    config_json: r.get(8)?,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn save_dashboard_layout(
    state: State<DbState>,
    items: Vec<DashboardItemUpdate>,
) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        for item in items {
            conn.execute(
                "UPDATE dashboard_items SET position = ?1, enabled = ?2, hidden = ?3,
                 size = COALESCE(?4, size), title_override = COALESCE(?5, title_override),
                 config_json = COALESCE(?6, config_json), updated_at = ?7 WHERE id = ?8",
                params![
                    item.position,
                    item.enabled as i64,
                    item.hidden as i64,
                    item.size,
                    item.title_override,
                    item.config_json,
                    ts,
                    item.id
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
}

#[tauri::command]
pub fn add_dashboard_item(
    state: State<DbState>,
    widget_type: String,
    custom_widget_id: Option<String>,
    size: Option<String>,
) -> Result<DashboardItem, String> {
    with_db(&state, |conn| {
        let max_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM dashboard_items",
                [],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let id = new_id();
        let ts = now();
        let size = size.unwrap_or_else(|| "md".into());
        conn.execute(
            "INSERT INTO dashboard_items (id, widget_type, custom_widget_id, size, position, enabled, hidden, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 1, 0, ?6, ?7)",
            params![id, widget_type, custom_widget_id, size, max_pos + 1, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(DashboardItem {
            id,
            widget_type,
            custom_widget_id,
            title_override: None,
            size,
            position: max_pos + 1,
            enabled: true,
            hidden: false,
            config_json: None,
            created_at: ts.clone(),
            updated_at: ts,
        })
    })
}

#[tauri::command]
pub fn remove_dashboard_item(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        // Soft-remove: disable + hide (preserves ability to restore builtin types by re-adding)
        conn.execute(
            "UPDATE dashboard_items SET enabled = 0, hidden = 1, updated_at = ?1 WHERE id = ?2",
            params![now(), id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn reset_dashboard_layout(state: State<DbState>) -> Result<Vec<DashboardItem>, String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM dashboard_items", [])
            .map_err(|e| e.to_string())?;
        let ts = now();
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
        for (i, (key, size)) in defaults.iter().enumerate() {
            conn.execute(
                "INSERT INTO dashboard_items (id, widget_type, size, position, enabled, hidden, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 1, 0, ?5, ?6)",
                params![new_id(), key, size, i as i64, ts, ts],
            )
            .map_err(|e| e.to_string())?;
        }
        let _ = defaults;
        // Re-query via recursive call pattern
        let mut stmt = conn
            .prepare(
                "SELECT id, widget_type, custom_widget_id, title_override, size, position, enabled, hidden, config_json, created_at, updated_at
                 FROM dashboard_items ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(DashboardItem {
                    id: r.get(0)?,
                    widget_type: r.get(1)?,
                    custom_widget_id: r.get(2)?,
                    title_override: r.get(3)?,
                    size: r.get(4)?,
                    position: r.get(5)?,
                    enabled: r.get::<_, i64>(6)? != 0,
                    hidden: r.get::<_, i64>(7)? != 0,
                    config_json: r.get(8)?,
                    created_at: r.get(9)?,
                    updated_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn list_custom_widgets(state: State<DbState>) -> Result<Vec<CustomWidget>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, name, icon, color, size, content_type, config_json, created_at, updated_at
                 FROM custom_widgets ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CustomWidget {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    icon: r.get(2)?,
                    color: r.get(3)?,
                    size: r.get(4)?,
                    content_type: r.get(5)?,
                    config_json: r.get(6)?,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_custom_widget(
    state: State<DbState>,
    input: CustomWidgetInput,
) -> Result<CustomWidget, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let size = input.size.unwrap_or_else(|| "md".into());
        let config = input.config_json.unwrap_or_else(|| "{}".into());
        conn.execute(
            "INSERT INTO custom_widgets (id, name, icon, color, size, content_type, config_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                id,
                input.name,
                input.icon,
                input.color,
                size,
                input.content_type,
                config,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(CustomWidget {
            id,
            name: input.name,
            icon: input.icon,
            color: input.color,
            size,
            content_type: input.content_type,
            config_json: config,
            created_at: ts.clone(),
            updated_at: ts,
        })
    })
}

#[tauri::command]
pub fn update_custom_widget(
    state: State<DbState>,
    id: String,
    input: CustomWidgetInput,
) -> Result<CustomWidget, String> {
    with_db(&state, |conn| {
        let ts = now();
        let size = input.size.unwrap_or_else(|| "md".into());
        let config = input.config_json.unwrap_or_else(|| "{}".into());
        conn.execute(
            "UPDATE custom_widgets SET name = ?1, icon = ?2, color = ?3, size = ?4, content_type = ?5,
             config_json = ?6, updated_at = ?7 WHERE id = ?8",
            params![
                input.name,
                input.icon,
                input.color,
                size,
                input.content_type,
                config,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(CustomWidget {
            id,
            name: input.name,
            icon: input.icon,
            color: input.color,
            size,
            content_type: input.content_type,
            config_json: config,
            created_at: ts.clone(),
            updated_at: ts,
        })
    })
}

#[tauri::command]
pub fn delete_custom_widget(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM custom_widgets WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}
