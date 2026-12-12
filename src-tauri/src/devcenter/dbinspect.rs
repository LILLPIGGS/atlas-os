//! Database Inspector do banco acadêmico do Atlas Test.
//!
//! - Leitura sempre por uma conexão SOMENTE LEITURA separada (`SQLITE_OPEN_READ_ONLY`).
//! - Backup: `VACUUM INTO` (cópia consistente) em `<app_data>/devcenter/backups/`.
//! - Restauração: nunca troca o arquivo com o banco aberto. Ela é agendada
//!   (`restore-pending.json`) e aplicada na próxima partida, antes de o banco abrir; o banco
//!   atual é movido para `backups/pre-restore-<data>/` (nada é apagado).
//! - Tudo passa por `guard_test_data_dir`: o banco do Stable nunca é alcançado.

use super::{early_event, logs, now, DevState};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const PENDING_FILE: &str = "restore-pending.json";

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DbSummary {
    pub size_bytes: u64,
    pub wal_bytes: u64,
    pub schema_version: i64,
    pub expected_schema_version: i64,
    pub quick_check: String,
    pub table_count: i64,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableInfo {
    pub name: String,
    pub rows: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Migration {
    pub version: i64,
    pub applied_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbOverview {
    pub summary: DbSummary,
    pub tables: Vec<TableInfo>,
    pub migrations: Vec<Migration>,
    pub journal_mode: String,
    pub page_size: i64,
    pub page_count: i64,
    pub freelist_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbCheck {
    pub integrity: Vec<String>,
    pub foreign_key_violations: Vec<String>,
    pub ok: bool,
    pub checked_at: String,
    pub duration_ms: u128,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TablePreview {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
    pub total: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub file_name: String,
    pub size_bytes: u64,
    pub modified_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PendingRestore {
    file_name: String,
    scheduled_at: String,
    /// CDX-008: banco (do perfil) para o qual a restauração foi agendada. Na partida, só é
    /// aplicada se o perfil aberto for o mesmo; agendamento sem destino (formato antigo) é recusado.
    #[serde(default)]
    target_db: Option<String>,
}

fn db_key(db: &Path) -> String {
    let p = db.canonicalize().unwrap_or_else(|_| db.to_path_buf());
    p.to_string_lossy().to_lowercase()
}

pub fn open_read_only(path: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX | OpenFlags::SQLITE_OPEN_URI,
    )
    .map_err(|e| format!("Não foi possível abrir o banco em modo leitura: {e}"))
}

fn file_size(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

fn wal_path(db: &Path) -> PathBuf {
    PathBuf::from(format!("{}-wal", db.display()))
}

fn shm_path(db: &Path) -> PathBuf {
    PathBuf::from(format!("{}-shm", db.display()))
}

pub fn summary(db: &Path) -> DbSummary {
    let mut s = DbSummary {
        size_bytes: file_size(db),
        wal_bytes: file_size(&wal_path(db)),
        expected_schema_version: crate::db::LATEST_MIGRATION,
        ..Default::default()
    };
    match open_read_only(db) {
        Ok(c) => {
            s.schema_version = c
                .query_row("SELECT COALESCE(MAX(version),0) FROM schema_migrations", [], |r| r.get(0))
                .unwrap_or(0);
            s.quick_check = c
                .query_row("PRAGMA quick_check", [], |r| r.get::<_, String>(0))
                .unwrap_or_else(|e| e.to_string());
            s.table_count = c
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
                    [],
                    |r| r.get(0),
                )
                .unwrap_or(0);
        }
        Err(e) => s.error = Some(e),
    }
    s
}

fn table_names(c: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = c
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| r.get(0)).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<String>, _>>().map_err(|e| e.to_string())
}

fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

pub fn overview(db: &Path) -> Result<DbOverview, String> {
    let c = open_read_only(db)?;
    let mut tables = Vec::new();
    for name in table_names(&c)? {
        let rows: i64 = c
            .query_row(&format!("SELECT COUNT(*) FROM {}", quote_ident(&name)), [], |r| r.get(0))
            .unwrap_or(-1);
        tables.push(TableInfo { name, rows });
    }
    let mut stmt = c
        .prepare("SELECT version, applied_at FROM schema_migrations ORDER BY version")
        .map_err(|e| e.to_string())?;
    let migrations = stmt
        .query_map([], |r| Ok(Migration { version: r.get(0)?, applied_at: r.get(1)? }))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let pragma_i = |p: &str| -> i64 { c.query_row(&format!("PRAGMA {p}"), [], |r| r.get(0)).unwrap_or(0) };
    Ok(DbOverview {
        summary: summary(db),
        tables,
        migrations,
        journal_mode: c
            .query_row("PRAGMA journal_mode", [], |r| r.get(0))
            .unwrap_or_else(|_| "?".into()),
        page_size: pragma_i("page_size"),
        page_count: pragma_i("page_count"),
        freelist_count: pragma_i("freelist_count"),
    })
}

pub fn check(db: &Path) -> Result<DbCheck, String> {
    let t0 = std::time::Instant::now();
    let c = open_read_only(db)?;
    let mut stmt = c.prepare("PRAGMA integrity_check").map_err(|e| e.to_string())?;
    let integrity = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut stmt = c.prepare("PRAGMA foreign_key_check").map_err(|e| e.to_string())?;
    let fk = stmt
        .query_map([], |r| {
            let table: String = r.get(0)?;
            let rowid: Option<i64> = r.get(1)?;
            let parent: String = r.get(2)?;
            Ok(format!(
                "{table} (rowid {}) aponta para {parent} inexistente",
                rowid.map(|v| v.to_string()).unwrap_or_else(|| "?".into())
            ))
        })
        .map_err(|e| e.to_string())?
        .take(200)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let ok = integrity.len() == 1 && integrity[0] == "ok" && fk.is_empty();
    Ok(DbCheck { integrity, foreign_key_violations: fk, ok, checked_at: now(), duration_ms: t0.elapsed().as_millis() })
}

pub fn preview(db: &Path, table: &str, limit: i64) -> Result<TablePreview, String> {
    let c = open_read_only(db)?;
    if !table_names(&c)?.iter().any(|t| t == table) {
        return Err(format!("Tabela inexistente: {table}"));
    }
    let q = quote_ident(table);
    let total: i64 = c.query_row(&format!("SELECT COUNT(*) FROM {q}"), [], |r| r.get(0)).unwrap_or(0);
    let mut stmt = c
        .prepare(&format!("SELECT * FROM {q} LIMIT ?1"))
        .map_err(|e| e.to_string())?;
    let columns: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let n = columns.len();
    let rows = stmt
        .query_map([limit.clamp(1, 200)], |r| {
            let mut out = Vec::with_capacity(n);
            for i in 0..n {
                let v: rusqlite::types::Value = r.get(i)?;
                out.push(match v {
                    rusqlite::types::Value::Null => None,
                    rusqlite::types::Value::Integer(i) => Some(i.to_string()),
                    rusqlite::types::Value::Real(f) => Some(f.to_string()),
                    rusqlite::types::Value::Text(t) => {
                        let short: String = t.chars().take(160).collect();
                        Some(if t.chars().count() > 160 { format!("{short}…") } else { short })
                    }
                    rusqlite::types::Value::Blob(b) => Some(format!("[blob {} bytes]", b.len())),
                });
            }
            Ok(out)
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(TablePreview { columns, rows, total })
}

fn backups_dir(dev_dir: &Path) -> Result<PathBuf, String> {
    let d = dev_dir.join("backups");
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

pub fn create_backup(db: &Path, dev_dir: &Path) -> Result<BackupFile, String> {
    let dir = backups_dir(dev_dir)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let name = format!("atlas-test-{stamp}.db");
    let dest = dir.join(&name);
    if dest.exists() {
        return Err("Já existe um backup com este horário; tente de novo em um segundo.".into());
    }
    let c = open_read_only(db)?;
    c.execute("VACUUM INTO ?1", [dest.display().to_string()])
        .map_err(|e| format!("Falha ao criar backup: {e}"))?;
    let meta = std::fs::metadata(&dest).map_err(|e| e.to_string())?;
    Ok(BackupFile { file_name: name, size_bytes: meta.len(), modified_at: now() })
}

pub fn list_backups(dev_dir: &Path) -> Result<Vec<BackupFile>, String> {
    let dir = backups_dir(dev_dir)?;
    let mut out = Vec::new();
    for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let p = e.path();
        if p.is_file() && p.extension().and_then(|x| x.to_str()) == Some("db") {
            let meta = e.metadata().map_err(|e| e.to_string())?;
            let modified: chrono::DateTime<chrono::Utc> =
                meta.modified().map(Into::into).unwrap_or_else(|_| chrono::Utc::now());
            out.push(BackupFile {
                file_name: e.file_name().to_string_lossy().to_string(),
                size_bytes: meta.len(),
                modified_at: modified.to_rfc3339(),
            });
        }
    }
    out.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(out)
}

/// Só nomes simples dentro da pasta de backups (sem `..`, barras ou unidades).
fn backup_file(dev_dir: &Path, file_name: &str) -> Result<PathBuf, String> {
    let ok = !file_name.is_empty()
        && file_name.ends_with(".db")
        && !file_name.contains(['/', '\\', ':'])
        && !file_name.contains("..");
    if !ok {
        return Err("Nome de backup inválido.".into());
    }
    let p = backups_dir(dev_dir)?.join(file_name);
    if !p.is_file() {
        return Err("Backup não encontrado.".into());
    }
    Ok(p)
}

/// Um backup só é aceito se abrir, passar no quick_check e não vier de um esquema futuro.
pub fn validate_backup(path: &Path) -> Result<i64, String> {
    let c = open_read_only(path)?;
    let qc: String = c
        .query_row("PRAGMA quick_check", [], |r| r.get(0))
        .map_err(|e| format!("Backup ilegível: {e}"))?;
    if qc != "ok" {
        return Err(format!("Backup corrompido (quick_check: {qc})."));
    }
    let version: i64 = c
        .query_row("SELECT COALESCE(MAX(version),0) FROM schema_migrations", [], |r| r.get(0))
        .map_err(|_| "O arquivo não é um banco do Atlas (sem schema_migrations).".to_string())?;
    if version > crate::db::LATEST_MIGRATION {
        return Err(format!(
            "Backup de uma versão mais nova do Atlas (esquema {version}; este app conhece até {})."
            , crate::db::LATEST_MIGRATION
        ));
    }
    Ok(version)
}

pub fn schedule_restore(dev_dir: &Path, file_name: &str, target_db: &Path) -> Result<(), String> {
    let p = backup_file(dev_dir, file_name)?;
    validate_backup(&p)?;
    let pending = PendingRestore {
        file_name: file_name.to_string(),
        scheduled_at: now(),
        target_db: Some(db_key(target_db)),
    };
    std::fs::write(
        dev_dir.join(PENDING_FILE),
        serde_json::to_vec_pretty(&pending).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

pub fn cancel_restore(dev_dir: &Path) -> bool {
    std::fs::remove_file(dev_dir.join(PENDING_FILE)).is_ok()
}

fn read_pending(dev_dir: &Path) -> Option<PendingRestore> {
    let raw = std::fs::read(dev_dir.join(PENDING_FILE)).ok()?;
    serde_json::from_slice::<PendingRestore>(&raw).ok()
}

pub fn pending_restore(dev_dir: &Path) -> Option<String> {
    read_pending(dev_dir).map(|p| p.file_name)
}

/// Aplicada na partida, ANTES de abrir o banco acadêmico. Em qualquer falha o banco atual
/// fica como estava. Retorna a descrição do que aconteceu (também enviada ao log).
pub fn apply_pending_restore(dev_dir: &Path, db: &Path) -> Option<String> {
    let pending = read_pending(dev_dir)?;
    let file_name = pending.file_name.clone();
    // A tentativa é única: o agendamento sai antes de mexer em qualquer arquivo.
    let _ = std::fs::remove_file(dev_dir.join(PENDING_FILE));
    let result = (|| -> Result<String, String> {
        match pending.target_db.as_deref() {
            Some(t) if t == db_key(db) => {}
            Some(_) => return Err("Ela foi agendada em outro perfil (modo local ou outra conta); nada foi alterado.".into()),
            None => return Err("Agendamento sem perfil de destino (formato antigo); agende de novo.".into()),
        }
        let src = backup_file(dev_dir, &file_name)?;
        validate_backup(&src)?;
        let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
        let keep = backups_dir(dev_dir)?.join(format!("pre-restore-{stamp}"));
        std::fs::create_dir_all(&keep).map_err(|e| e.to_string())?;
        let moves: Vec<(PathBuf, PathBuf)> = [db.to_path_buf(), wal_path(db), shm_path(db)]
            .into_iter()
            .filter(|p| p.exists())
            .map(|p| {
                let dest = keep.join(p.file_name().unwrap());
                (p, dest)
            })
            .collect();
        let mut done: Vec<(PathBuf, PathBuf)> = Vec::new();
        for (from, to) in &moves {
            if let Err(e) = std::fs::rename(from, to) {
                for (f, t) in done.iter().rev() {
                    let _ = std::fs::rename(t, f);
                }
                return Err(format!("Não foi possível preservar o banco atual: {e}"));
            }
            done.push((from.clone(), to.clone()));
        }
        if let Err(e) = std::fs::copy(&src, db) {
            let _ = std::fs::remove_file(db);
            for (f, t) in done.iter().rev() {
                let _ = std::fs::rename(t, f);
            }
            return Err(format!("Falha ao copiar o backup: {e}"));
        }
        Ok(format!(
            "Backup {file_name} restaurado. O banco anterior foi guardado em backups/{}",
            keep.file_name().unwrap().to_string_lossy()
        ))
    })();
    let msg = match result {
        Ok(m) => {
            early_event("INFO", "database", m.clone());
            m
        }
        Err(e) => {
            let m = format!("Restauração de {file_name} não aplicada; banco atual mantido. {e}");
            early_event("ERROR", "database", m.clone());
            m
        }
    };
    Some(msg)
}

// ------------------------------------------------------------------ commands

fn academic_db(app: &AppHandle) -> Result<PathBuf, String> {
    let p = crate::db::db_path(app)?;
    let dir = p.parent().ok_or("Diretório de dados inválido.")?;
    let base = app.path().app_data_dir().map_err(|e| e.to_string())?;
    super::guard_test_db_dir(&base, dir, &app.config().identifier)?;
    Ok(p)
}

#[tauri::command]
pub fn dev_db_overview(app: AppHandle) -> Result<DbOverview, String> {
    overview(&academic_db(&app)?)
}

#[tauri::command]
pub fn dev_db_check(app: AppHandle, dev: tauri::State<'_, DevState>) -> Result<DbCheck, String> {
    let r = check(&academic_db(&app)?)?;
    logs::insert(
        &dev.conn(),
        if r.ok { "INFO" } else { "ERROR" },
        "database",
        "db-inspector",
        &format!(
            "Verificação de integridade: {} ({} ms)",
            if r.ok { "ok".to_string() } else { format!("{} problema(s)", r.integrity.len() + r.foreign_key_violations.len()) },
            r.duration_ms
        ),
        None,
    );
    Ok(r)
}

#[tauri::command]
pub fn dev_db_preview(app: AppHandle, table: String, limit: Option<i64>) -> Result<TablePreview, String> {
    preview(&academic_db(&app)?, &table, limit.unwrap_or(50))
}

#[tauri::command]
pub fn dev_db_backup_create(app: AppHandle, dev: tauri::State<'_, DevState>) -> Result<BackupFile, String> {
    let b = create_backup(&academic_db(&app)?, &dev.dir)?;
    logs::insert(&dev.conn(), "INFO", "database", "db-inspector", &format!("Backup experimental criado: {}", b.file_name), None);
    Ok(b)
}

#[tauri::command]
pub fn dev_db_backups_list(dev: tauri::State<'_, DevState>) -> Result<(Vec<BackupFile>, Option<String>), String> {
    Ok((list_backups(&dev.dir)?, pending_restore(&dev.dir)))
}

#[tauri::command]
pub fn dev_db_restore_schedule(
    app: AppHandle,
    dev: tauri::State<'_, DevState>,
    file_name: String,
    confirm: String,
) -> Result<(), String> {
    if confirm != "RESTAURAR" {
        return Err("Confirmação ausente: digite RESTAURAR.".into());
    }
    let db = academic_db(&app)?;
    schedule_restore(&dev.dir, &file_name, &db)?;
    logs::insert(
        &dev.conn(),
        "WARNING",
        "database",
        "db-inspector",
        &format!("Restauração de {file_name} agendada para o próximo início do Atlas Test"),
        None,
    );
    Ok(())
}

#[tauri::command]
pub fn dev_db_restore_cancel(dev: tauri::State<'_, DevState>) -> bool {
    cancel_restore(&dev.dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-dbinspect-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn make_db(path: &Path, marker: &str) {
        let c = crate::db::open_db(&path.to_path_buf()).unwrap();
        c.execute(
            "INSERT INTO courses (id, name, kind, archived, created_at, updated_at) VALUES (?1, ?2, 'formal', 0, 'x', 'x')",
            [marker, marker],
        )
        .unwrap();
        c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
    }

    fn course_names(path: &Path) -> Vec<String> {
        let c = open_read_only(path).unwrap();
        let mut s = c.prepare("SELECT name FROM courses ORDER BY name").unwrap();
        s.query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
    }

    #[test]
    fn overview_check_and_preview_are_read_only() {
        let d = temp_dir();
        let db = d.join("atlas.db");
        make_db(&db, "A");
        let o = overview(&db).unwrap();
        assert_eq!(o.summary.schema_version, crate::db::LATEST_MIGRATION);
        assert!(o.tables.iter().any(|t| t.name == "courses" && t.rows == 1));
        assert!(check(&db).unwrap().ok);
        let p = preview(&db, "courses", 10).unwrap();
        assert_eq!(p.total, 1);
        assert!(preview(&db, "courses; DROP TABLE courses", 10).is_err());
        // A conexão de leitura não grava.
        let ro = open_read_only(&db).unwrap();
        assert!(ro.execute("DELETE FROM courses", []).is_err());
        drop(ro);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn backup_and_scheduled_restore_preserve_the_previous_db() {
        let d = temp_dir();
        let dev = d.join("devcenter");
        std::fs::create_dir_all(&dev).unwrap();
        let db = d.join("atlas.db");
        make_db(&db, "ANTES");
        let b = create_backup(&db, &dev).unwrap();
        // Depois do backup o banco muda.
        {
            let c = Connection::open(&db).unwrap();
            c.execute("UPDATE courses SET name = 'DEPOIS'", []).unwrap();
        }
        assert!(schedule_restore(&dev, "../atlas.db", &db).is_err());
        schedule_restore(&dev, &b.file_name, &db).unwrap();
        let msg = apply_pending_restore(&dev, &db).unwrap();
        assert!(msg.contains("restaurado"), "{msg}");
        assert_eq!(course_names(&db), vec!["ANTES".to_string()]);
        // O banco substituído foi guardado, não apagado.
        let kept = std::fs::read_dir(dev.join("backups"))
            .unwrap()
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("pre-restore-"))
            .expect("pasta pre-restore");
        assert_eq!(course_names(&kept.path().join("atlas.db")), vec!["DEPOIS".to_string()]);
        // Sem agendamento, nada acontece.
        assert!(apply_pending_restore(&dev, &db).is_none());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn corrupted_or_future_backups_are_refused_and_db_is_kept() {
        let d = temp_dir();
        let dev = d.join("devcenter");
        std::fs::create_dir_all(dev.join("backups")).unwrap();
        let db = d.join("atlas.db");
        make_db(&db, "ATUAL");
        std::fs::write(dev.join("backups").join("lixo.db"), b"isto nao e sqlite").unwrap();
        assert!(schedule_restore(&dev, "lixo.db", &db).is_err());
        // Agendamento forjado também é recusado na partida.
        std::fs::write(
            dev.join(PENDING_FILE),
            br#"{"fileName":"lixo.db","scheduledAt":"x"}"#,
        )
        .unwrap();
        let msg = apply_pending_restore(&dev, &db).unwrap();
        assert!(msg.contains("não aplicada"), "{msg}");
        assert_eq!(course_names(&db), vec!["ATUAL".to_string()]);
        // Esquema futuro.
        let fut = dev.join("backups").join("futuro.db");
        make_db(&fut, "F");
        Connection::open(&fut)
            .unwrap()
            .execute("INSERT INTO schema_migrations (version, applied_at) VALUES (999, 'x')", [])
            .unwrap();
        assert!(validate_backup(&fut).unwrap_err().contains("mais nova"));
        let _ = std::fs::remove_dir_all(d);
    }

    /// CDX-008: agendada no modo local, a restauração não é aplicada se a partida abrir uma conta.
    #[test]
    fn cdx008_scheduled_restore_only_applies_to_the_profile_it_was_scheduled_for() {
        let d = temp_dir();
        let dev = d.join("devcenter");
        std::fs::create_dir_all(&dev).unwrap();
        let local_db = d.join("atlas.db");
        make_db(&local_db, "LOCAL");
        let account_dir = d.join("profiles").join("11111111-1111-4111-8111-111111111111");
        std::fs::create_dir_all(&account_dir).unwrap();
        let account_db = account_dir.join("atlas.db");
        make_db(&account_db, "CONTA");
        let b = create_backup(&local_db, &dev).unwrap();
        schedule_restore(&dev, &b.file_name, &local_db).unwrap();
        let msg = apply_pending_restore(&dev, &account_db).unwrap();
        assert!(msg.contains("outro perfil"), "{msg}");
        assert_eq!(course_names(&account_db), vec!["CONTA".to_string()], "banco da conta intocado");
        assert!(pending_restore(&dev).is_none(), "tentativa única");
        // Agendamento antigo, sem destino: recusado.
        std::fs::write(dev.join(PENDING_FILE), format!(r#"{{"fileName":"{}","scheduledAt":"x"}}"#, b.file_name)).unwrap();
        let msg = apply_pending_restore(&dev, &local_db).unwrap();
        assert!(msg.contains("não aplicada"), "{msg}");
        // No perfil certo, aplica.
        schedule_restore(&dev, &b.file_name, &local_db).unwrap();
        assert!(apply_pending_restore(&dev, &local_db).unwrap().contains("restaurado"));
        let _ = std::fs::remove_dir_all(d);
    }
}
