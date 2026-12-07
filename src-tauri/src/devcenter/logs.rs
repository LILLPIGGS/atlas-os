//! Debug Console: registro sanitizado com níveis INFO/WARNING/ERROR, categorias, origem e
//! horário. Retenção limitada (os registros mais antigos saem primeiro).

use super::{now, sanitize::sanitize, DevState};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

pub const MAX_ROWS: i64 = 5000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: i64,
    pub ts: String,
    pub level: String,
    pub category: String,
    pub source: String,
    pub message: String,
    pub context: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogInput {
    pub level: String,
    pub category: String,
    pub source: String,
    pub message: String,
    pub context: Option<String>,
    pub ts: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogQuery {
    pub after_id: Option<i64>,
    pub level: Option<String>,
    pub category: Option<String>,
    pub search: Option<String>,
    pub limit: Option<i64>,
}

fn clean_token(value: &str, fallback: &str, max: usize) -> String {
    let v: String = value
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ':' | '/'))
        .take(max)
        .collect();
    if v.is_empty() {
        fallback.to_string()
    } else {
        v.to_lowercase()
    }
}

pub fn normalize_level(level: &str) -> &'static str {
    match level.to_ascii_uppercase().as_str() {
        "ERROR" | "ERR" => "ERROR",
        "WARNING" | "WARN" => "WARNING",
        _ => "INFO",
    }
}

/// Grava um registro já sanitizado. Falhas de gravação do log nunca derrubam a operação.
pub fn insert(
    conn: &Connection,
    level: &str,
    category: &str,
    source: &str,
    message: &str,
    context: Option<&str>,
) {
    insert_at(conn, &now(), level, category, source, message, context);
}

fn insert_at(
    conn: &Connection,
    ts: &str,
    level: &str,
    category: &str,
    source: &str,
    message: &str,
    context: Option<&str>,
) {
    let ok = conn.execute(
        "INSERT INTO logs (ts, level, category, source, message, context) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            ts,
            normalize_level(level),
            clean_token(category, "geral", 40),
            clean_token(source, "app", 60),
            sanitize(message),
            context.map(sanitize),
        ],
    );
    if ok.is_ok() {
        let id = conn.last_insert_rowid();
        if id % 200 == 0 {
            let _ = conn.execute(
                "DELETE FROM logs WHERE id <= (SELECT MAX(id) FROM logs) - ?1",
                params![MAX_ROWS],
            );
        }
    }
}

pub fn query(conn: &Connection, q: &LogQuery) -> Result<Vec<LogEntry>, String> {
    let mut sql = String::from(
        "SELECT id, ts, level, category, source, message, context FROM logs WHERE 1=1",
    );
    let mut args: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
    if let Some(after) = q.after_id {
        sql.push_str(" AND id > ?");
        args.push(Box::new(after));
    }
    if let Some(level) = q.level.as_deref().filter(|l| !l.is_empty()) {
        sql.push_str(" AND level = ?");
        args.push(Box::new(normalize_level(level).to_string()));
    }
    if let Some(cat) = q.category.as_deref().filter(|c| !c.is_empty()) {
        sql.push_str(" AND category = ?");
        args.push(Box::new(cat.to_lowercase()));
    }
    if let Some(search) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        sql.push_str(" AND (message LIKE ? ESCAPE '\\' OR source LIKE ? ESCAPE '\\')");
        let like = format!(
            "%{}%",
            search.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
        );
        args.push(Box::new(like.clone()));
        args.push(Box::new(like));
    }
    let limit = q.limit.unwrap_or(300).clamp(1, 2000);
    // Em tempo real (after_id) vem em ordem crescente; sem ele, os mais recentes primeiro.
    if q.after_id.is_some() {
        sql.push_str(" ORDER BY id ASC LIMIT ?");
    } else {
        sql.push_str(" ORDER BY id DESC LIMIT ?");
    }
    args.push(Box::new(limit));
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let refs: Vec<&dyn rusqlite::ToSql> = args.iter().map(|b| b.as_ref()).collect();
    let rows = stmt
        .query_map(refs.as_slice(), |r| {
            Ok(LogEntry {
                id: r.get(0)?,
                ts: r.get(1)?,
                level: r.get(2)?,
                category: r.get(3)?,
                source: r.get(4)?,
                message: r.get(5)?,
                context: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dev_log_append(dev: tauri::State<'_, DevState>, entries: Vec<LogInput>) -> Result<usize, String> {
    let conn = dev.conn();
    let mut n = 0;
    for e in entries.into_iter().take(200) {
        let ts = e
            .ts
            .as_deref()
            .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
            .map(|t| t.with_timezone(&chrono::Utc).to_rfc3339())
            .unwrap_or_else(now);
        insert_at(
            &conn,
            &ts,
            &e.level,
            &e.category,
            &e.source,
            &e.message,
            e.context.as_deref(),
        );
        n += 1;
    }
    Ok(n)
}

#[tauri::command]
pub fn dev_logs_query(dev: tauri::State<'_, DevState>, query: LogQuery) -> Result<Vec<LogEntry>, String> {
    self::query(&dev.conn(), &query)
}

#[tauri::command]
pub fn dev_logs_categories(dev: tauri::State<'_, DevState>) -> Result<Vec<String>, String> {
    let conn = dev.conn();
    let mut stmt = conn
        .prepare("SELECT DISTINCT category FROM logs ORDER BY category")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| r.get(0)).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<String>, _>>().map_err(|e| e.to_string())
}

/// Limpeza controlada: exige a palavra de confirmação e deixa um registro do que foi apagado.
#[tauri::command]
pub fn dev_logs_clear(dev: tauri::State<'_, DevState>, confirm: String) -> Result<i64, String> {
    if confirm != "LIMPAR" {
        return Err("Confirmação ausente: digite LIMPAR para apagar os logs.".into());
    }
    let conn = dev.conn();
    let n: i64 = conn
        .query_row("SELECT COUNT(*) FROM logs", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM logs", []).map_err(|e| e.to_string())?;
    insert(&conn, "INFO", "devcenter", "debug-console", &format!("{n} registros de log apagados pelo usuário"), None);
    Ok(n)
}

/// Relatório sanitizado (Markdown ou JSON) com os filtros atuais.
#[tauri::command]
pub fn dev_logs_export(
    app: tauri::AppHandle,
    dev: tauri::State<'_, DevState>,
    query: LogQuery,
    format: String,
) -> Result<String, String> {
    let mut entries = self::query(&dev.conn(), &LogQuery { after_id: None, limit: Some(2000), ..query })?;
    entries.reverse();
    let info = crate::channel::build_info(&app.config().identifier, &app.package_info().version.to_string());
    if format == "json" {
        let v = serde_json::json!({
            "generatedAt": now(),
            "build": info,
            "entries": entries,
        });
        return serde_json::to_string_pretty(&v).map_err(|e| e.to_string());
    }
    let mut md = format!(
        "# Atlas Test — relatório de logs\n\n- Gerado em: {}\n- Versão: {} · build {} · commit {}\n- Registros: {}\n\n",
        now(),
        info.version,
        info.build_number.map(|b| b.to_string()).unwrap_or_else(|| "não informada".into()),
        info.commit.unwrap_or_else(|| "não informado".into()),
        entries.len()
    );
    md.push_str("| Horário (UTC) | Nível | Categoria | Origem | Mensagem |\n|---|---|---|---|---|\n");
    for e in &entries {
        md.push_str(&format!(
            "| {} | {} | {} | {} | {} |\n",
            e.ts,
            e.level,
            e.category,
            e.source,
            e.message.replace('|', "\\|").replace('\n', " ")
        ));
    }
    Ok(md)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(super::super::SCHEMA).unwrap();
        c
    }

    #[test]
    fn insert_sanitizes_and_normalizes() {
        let c = mem();
        insert(&c, "warn", "IA Hub", "openai_chat_stream", "chave sk-abcdefghijklmnop vazou", None);
        let all = query(&c, &LogQuery::default()).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].level, "WARNING");
        assert_eq!(all[0].category, "iahub");
        assert!(!all[0].message.contains("abcdefghijklmnop"));
    }

    #[test]
    fn filters_by_level_category_search_and_after_id() {
        let c = mem();
        insert(&c, "INFO", "ipc", "a", "lista carregada", None);
        insert(&c, "ERROR", "ipc", "b", "falha 100%_x", None);
        insert(&c, "ERROR", "ui", "c", "tela quebrou", None);
        let errs = query(&c, &LogQuery { level: Some("ERROR".into()), ..Default::default() }).unwrap();
        assert_eq!(errs.len(), 2);
        let ipc = query(&c, &LogQuery { category: Some("ipc".into()), ..Default::default() }).unwrap();
        assert_eq!(ipc.len(), 2);
        // % e _ são literais na busca.
        let s = query(&c, &LogQuery { search: Some("100%_".into()), ..Default::default() }).unwrap();
        assert_eq!(s.len(), 1);
        let after = query(&c, &LogQuery { after_id: Some(1), ..Default::default() }).unwrap();
        assert_eq!(after.iter().map(|e| e.id).collect::<Vec<_>>(), vec![2, 3]);
    }
}
