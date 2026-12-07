//! Bug Tracker interno do Atlas Test. Anexos são copiados para
//! `<app_data>/devcenter/attachments/<bug>/` (nunca referenciados no lugar original), e os
//! logs associados ficam como cópia sanitizada — sobrevivem à limpeza do console.

use super::{logs, now, sanitize::sanitize, DevState};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const CATEGORIES: [&str; 9] = [
    "estudos", "editor", "ia", "biblioteca", "calculos", "dados", "atualizacao", "interface", "outro",
];
pub const SEVERITIES: [&str; 4] = ["critica", "alta", "media", "baixa"];
pub const STATUSES: [&str; 5] = ["aberto", "investigando", "corrigido", "validado", "descartado"];
const MAX_ATTACHMENT_BYTES: u64 = 20 * 1024 * 1024;
const ALLOWED_EXT: [&str; 10] = ["png", "jpg", "jpeg", "gif", "webp", "txt", "log", "md", "json", "pdf"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bug {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub severity: String,
    pub status: String,
    pub affected_version: Option<String>,
    pub steps: Option<String>,
    pub expected: Option<String>,
    pub observed: Option<String>,
    pub identified_at: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BugInput {
    pub id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub category: String,
    pub severity: String,
    pub status: String,
    pub affected_version: Option<String>,
    pub steps: Option<String>,
    pub expected: Option<String>,
    pub observed: Option<String>,
    pub identified_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BugAttachment {
    pub id: String,
    pub file_name: String,
    pub size: i64,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BugLog {
    pub log_id: i64,
    pub snapshot: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BugDetail {
    pub bug: Bug,
    pub attachments: Vec<BugAttachment>,
    pub logs: Vec<BugLog>,
}

fn row_to_bug(r: &rusqlite::Row) -> rusqlite::Result<Bug> {
    Ok(Bug {
        id: r.get(0)?,
        title: r.get(1)?,
        description: r.get(2)?,
        category: r.get(3)?,
        severity: r.get(4)?,
        status: r.get(5)?,
        affected_version: r.get(6)?,
        steps: r.get(7)?,
        expected: r.get(8)?,
        observed: r.get(9)?,
        identified_at: r.get(10)?,
        created_at: r.get(11)?,
        updated_at: r.get(12)?,
    })
}

const COLS: &str = "id, title, description, category, severity, status, affected_version, steps, expected, observed, identified_at, created_at, updated_at";

fn opt(v: Option<String>) -> Option<String> {
    v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub fn validate(input: &BugInput) -> Result<(), String> {
    if input.title.trim().is_empty() {
        return Err("Informe um título para o bug.".into());
    }
    if input.title.chars().count() > 200 {
        return Err("Título muito longo (máximo 200 caracteres).".into());
    }
    if !CATEGORIES.contains(&input.category.as_str()) {
        return Err(format!("Categoria inválida: {}", input.category));
    }
    if !SEVERITIES.contains(&input.severity.as_str()) {
        return Err(format!("Gravidade inválida: {}", input.severity));
    }
    if !STATUSES.contains(&input.status.as_str()) {
        return Err(format!("Status inválido: {}", input.status));
    }
    Ok(())
}

pub fn save(conn: &Connection, input: BugInput) -> Result<Bug, String> {
    validate(&input)?;
    let ts = now();
    let identified = opt(input.identified_at.clone()).unwrap_or_else(|| ts.clone());
    let id = match input.id.clone().filter(|s| !s.is_empty()) {
        Some(id) => {
            let n = conn
                .execute(
                    "UPDATE bugs SET title=?2, description=?3, category=?4, severity=?5, status=?6,
                     affected_version=?7, steps=?8, expected=?9, observed=?10, identified_at=?11, updated_at=?12
                     WHERE id=?1",
                    params![
                        id,
                        input.title.trim(),
                        opt(input.description),
                        input.category,
                        input.severity,
                        input.status,
                        opt(input.affected_version),
                        opt(input.steps),
                        opt(input.expected),
                        opt(input.observed),
                        identified,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
            if n == 0 {
                return Err("Bug não encontrado.".into());
            }
            id
        }
        None => {
            let id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                &format!("INSERT INTO bugs ({COLS}) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12)"),
                params![
                    id,
                    input.title.trim(),
                    opt(input.description),
                    input.category,
                    input.severity,
                    input.status,
                    opt(input.affected_version),
                    opt(input.steps),
                    opt(input.expected),
                    opt(input.observed),
                    identified,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
            id
        }
    };
    get(conn, &id)?.ok_or_else(|| "Bug não encontrado após gravar.".into())
}

pub fn get(conn: &Connection, id: &str) -> Result<Option<Bug>, String> {
    conn.query_row(&format!("SELECT {COLS} FROM bugs WHERE id = ?1"), params![id], row_to_bug)
        .optional()
        .map_err(|e| e.to_string())
}

pub fn list(conn: &Connection) -> Result<Vec<Bug>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {COLS} FROM bugs ORDER BY
               CASE severity WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END,
               updated_at DESC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], row_to_bug).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn open_critical_count(conn: &Connection) -> i64 {
    conn.query_row(
        "SELECT COUNT(*) FROM bugs WHERE severity = 'critica' AND status IN ('aberto','investigando')",
        [],
        |r| r.get(0),
    )
    .unwrap_or(0)
}

pub fn open_count(conn: &Connection) -> i64 {
    conn.query_row(
        "SELECT COUNT(*) FROM bugs WHERE status IN ('aberto','investigando')",
        [],
        |r| r.get(0),
    )
    .unwrap_or(0)
}

fn attachments_dir(dev_dir: &Path, bug_id: &str) -> PathBuf {
    dev_dir.join("attachments").join(bug_id)
}

/// Nome de arquivo seguro: só o nome (sem pastas), caracteres comuns, extensão permitida.
pub fn safe_file_name(original: &str) -> Result<String, String> {
    let name = Path::new(original)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Nome de arquivo inválido.")?;
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !ALLOWED_EXT.contains(&ext.as_str()) {
        return Err(format!(
            "Tipo de anexo não permitido (.{ext}). Use imagem, texto, log, Markdown, JSON ou PDF."
        ));
    }
    let clean: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') { c } else { '_' })
        .take(120)
        .collect();
    Ok(clean)
}

#[tauri::command]
pub fn dev_bug_list(dev: tauri::State<'_, DevState>) -> Result<Vec<Bug>, String> {
    list(&dev.conn())
}

#[tauri::command]
pub fn dev_bug_get(dev: tauri::State<'_, DevState>, id: String) -> Result<BugDetail, String> {
    let conn = dev.conn();
    let bug = get(&conn, &id)?.ok_or("Bug não encontrado.")?;
    let mut stmt = conn
        .prepare("SELECT id, file_name, size, created_at FROM bug_attachments WHERE bug_id = ?1 ORDER BY created_at")
        .map_err(|e| e.to_string())?;
    let attachments = stmt
        .query_map(params![id], |r| {
            Ok(BugAttachment { id: r.get(0)?, file_name: r.get(1)?, size: r.get(2)?, created_at: r.get(3)? })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT log_id, snapshot FROM bug_logs WHERE bug_id = ?1 ORDER BY log_id")
        .map_err(|e| e.to_string())?;
    let logs = stmt
        .query_map(params![id], |r| Ok(BugLog { log_id: r.get(0)?, snapshot: r.get(1)? }))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(BugDetail { bug, attachments, logs })
}

#[tauri::command]
pub fn dev_bug_save(dev: tauri::State<'_, DevState>, input: BugInput) -> Result<Bug, String> {
    let conn = dev.conn();
    let is_new = input.id.as_deref().is_none_or(str::is_empty);
    let bug = save(&conn, input)?;
    logs::insert(
        &conn,
        "INFO",
        "bugtracker",
        "devcenter",
        &format!("Bug {} ({}): {}", if is_new { "registrado" } else { "atualizado" }, bug.severity, bug.title),
        None,
    );
    Ok(bug)
}

#[tauri::command]
pub fn dev_bug_delete(dev: tauri::State<'_, DevState>, id: String, confirm: bool) -> Result<(), String> {
    if !confirm {
        return Err("Confirme a exclusão do bug.".into());
    }
    let conn = dev.conn();
    conn.execute("DELETE FROM bugs WHERE id = ?1", params![id]).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(attachments_dir(&dev.dir, &id));
    Ok(())
}

#[tauri::command]
pub fn dev_bug_attach_file(
    dev: tauri::State<'_, DevState>,
    bug_id: String,
    source_path: String,
) -> Result<BugAttachment, String> {
    let conn = dev.conn();
    get(&conn, &bug_id)?.ok_or("Bug não encontrado.")?;
    let src = PathBuf::from(&source_path);
    let meta = std::fs::metadata(&src).map_err(|_| "Arquivo não encontrado.".to_string())?;
    if !meta.is_file() {
        return Err("Selecione um arquivo.".into());
    }
    if meta.len() > MAX_ATTACHMENT_BYTES {
        return Err("Anexo maior que 20 MB.".into());
    }
    let name = safe_file_name(&source_path)?;
    let id = uuid::Uuid::new_v4().to_string();
    let dir = attachments_dir(&dev.dir, &bug_id);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stored = dir.join(format!("{}-{}", &id[..8], name));
    std::fs::copy(&src, &stored).map_err(|e| format!("Não foi possível copiar o anexo: {e}"))?;
    let created = now();
    conn.execute(
        "INSERT INTO bug_attachments (id, bug_id, file_name, stored_path, size, created_at) VALUES (?1,?2,?3,?4,?5,?6)",
        params![id, bug_id, name, stored.display().to_string(), meta.len() as i64, created],
    )
    .map_err(|e| e.to_string())?;
    Ok(BugAttachment { id, file_name: name, size: meta.len() as i64, created_at: created })
}

#[tauri::command]
pub fn dev_bug_attachment_remove(dev: tauri::State<'_, DevState>, id: String) -> Result<(), String> {
    let conn = dev.conn();
    let path: Option<String> = conn
        .query_row("SELECT stored_path FROM bug_attachments WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some(p) = path {
        let p = PathBuf::from(p);
        // Só apaga arquivos dentro da pasta de anexos do Developer Center.
        if p.starts_with(dev.dir.join("attachments")) {
            let _ = std::fs::remove_file(p);
        }
    }
    conn.execute("DELETE FROM bug_attachments WHERE id = ?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

/// Abre a pasta de anexos do bug no Explorer (somente leitura, nada é alterado).
#[tauri::command]
pub fn dev_bug_attachments_dir(dev: tauri::State<'_, DevState>, bug_id: String) -> Result<String, String> {
    let dir = attachments_dir(&dev.dir, &bug_id);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.display().to_string())
}

#[tauri::command]
pub fn dev_bug_link_logs(dev: tauri::State<'_, DevState>, bug_id: String, log_ids: Vec<i64>) -> Result<usize, String> {
    let conn = dev.conn();
    get(&conn, &bug_id)?.ok_or("Bug não encontrado.")?;
    let mut n = 0;
    for log_id in log_ids.into_iter().take(100) {
        let snap: Option<String> = conn
            .query_row(
                "SELECT ts || ' [' || level || '] ' || category || ' · ' || source || ' — ' || message FROM logs WHERE id = ?1",
                params![log_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(s) = snap {
            n += conn
                .execute(
                    "INSERT OR IGNORE INTO bug_logs (bug_id, log_id, snapshot) VALUES (?1, ?2, ?3)",
                    params![bug_id, log_id, sanitize(&s)],
                )
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(n)
}

#[tauri::command]
pub fn dev_bug_unlink_log(dev: tauri::State<'_, DevState>, bug_id: String, log_id: i64) -> Result<(), String> {
    dev.conn()
        .execute("DELETE FROM bug_logs WHERE bug_id = ?1 AND log_id = ?2", params![bug_id, log_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(super::super::SCHEMA).unwrap();
        c
    }

    fn input(title: &str, severity: &str) -> BugInput {
        BugInput {
            id: None,
            title: title.into(),
            description: Some("  ".into()),
            category: "editor".into(),
            severity: severity.into(),
            status: "aberto".into(),
            affected_version: Some("0.5.3-dev b1".into()),
            steps: Some("1. abrir".into()),
            expected: None,
            observed: None,
            identified_at: None,
        }
    }

    #[test]
    fn save_update_and_count_critical() {
        let c = mem();
        let b = save(&c, input("Editor perde texto", "critica")).unwrap();
        assert_eq!(b.description, None, "campo em branco vira nulo");
        assert_eq!(open_critical_count(&c), 1);
        let mut upd = input("Editor perde texto", "critica");
        upd.id = Some(b.id.clone());
        upd.status = "corrigido".into();
        save(&c, upd).unwrap();
        assert_eq!(open_critical_count(&c), 0);
        assert_eq!(list(&c).unwrap().len(), 1);
    }

    #[test]
    fn rejects_invalid_values() {
        let c = mem();
        assert!(save(&c, input("", "alta")).is_err());
        assert!(save(&c, input("x", "gravissima")).is_err());
    }

    #[test]
    fn attachment_names_are_sanitized() {
        assert_eq!(safe_file_name(r"C:\a\b\tela 1.PNG").unwrap(), "tela 1.PNG");
        assert!(safe_file_name("script.exe").is_err());
        assert!(safe_file_name("..\\..\\x.ps1").is_err());
        assert_eq!(safe_file_name("../../log;rm.txt").unwrap(), "log_rm.txt");
    }
}
