//! Atlas Developer Center (0.5.3 — Developer Edition). Compilado SOMENTE no canal Test
//! (`--features devcenter`). Nada deste módulo existe no binário do Atlas Stable.
//!
//! Armazenamento próprio: `<app_data>/devcenter/devcenter.db` (logs, bugs, flags, execuções de
//! testes, dados fictícios gerados, checklist de versão, eventos de atualização). O banco
//! acadêmico do Atlas Test (`atlas.db`) só é tocado pelo gerador de dados fictícios e pela
//! restauração de backup, ambos com confirmação explícita; o banco do Stable nunca é tocado
//! (o binário recusa rodar com o identificador do Stable — ver `channel::validate_identity`).

pub mod bugs;
pub mod dbinspect;
pub mod flags;
pub mod logs;
pub mod perf;
pub mod readiness;
pub mod runner;
pub mod sanitize;
pub mod testdata;
pub mod updater;

use rusqlite::Connection;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Manager};

pub struct DevState {
    pub db: Mutex<Connection>,
    pub dir: PathBuf,
    pub ready_ms: Mutex<Option<u128>>,
}

impl DevState {
    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        // Um panic com o mutex preso não pode inutilizar o console de diagnóstico.
        self.db.lock().unwrap_or_else(|p| p.into_inner())
    }
}

static PROCESS_START: OnceLock<Instant> = OnceLock::new();
static DEV_DB_PATH: OnceLock<PathBuf> = OnceLock::new();
/// Mensagens geradas antes de o devcenter.db abrir (ex.: restauração aplicada na partida).
static EARLY_EVENTS: Mutex<Vec<(String, String, String)>> = Mutex::new(Vec::new());

pub fn mark_process_start() {
    let _ = PROCESS_START.set(Instant::now());
}

pub fn process_uptime_ms() -> u128 {
    PROCESS_START.get().map(|t| t.elapsed().as_millis()).unwrap_or(0)
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

pub(crate) fn early_event(level: &str, category: &str, message: String) {
    if let Ok(mut v) = EARLY_EVENTS.lock() {
        v.push((level.to_string(), category.to_string(), message));
    }
}

pub fn dev_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Diretório de dados indisponível: {e}"))?;
    guard_test_data_dir(&base, &app.config().identifier)?;
    let dir = base.join("devcenter");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Defesa em profundidade: qualquer operação de escrita do Developer Center confere que o
/// diretório de dados pertence ao Atlas Test e não ao Stable.
pub fn guard_test_data_dir(app_data: &Path, identifier: &str) -> Result<(), String> {
    crate::channel::validate_identity(identifier, true)?;
    let name = app_data
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default();
    if name == crate::channel::STABLE_IDENTIFIER || !name.starts_with(crate::channel::TEST_IDENTIFIER)
    {
        return Err(format!(
            "Operação recusada: o diretório de dados \"{name}\" não é o do Atlas Test."
        ));
    }
    Ok(())
}

/// CDX-009: o banco acadêmico do Test pode estar na raiz do canal (modo local) ou em
/// `profiles/<uuid>/` (conta). A guarda confere a raiz do canal e o subdiretório exato do perfil —
/// nunca só o último componente do caminho (que, numa conta, é o UUID).
pub fn guard_test_db_dir(app_data: &Path, db_dir: &Path, identifier: &str) -> Result<(), String> {
    guard_test_data_dir(app_data, identifier)?;
    if db_dir == app_data {
        return Ok(());
    }
    let ok = db_dir.parent() == Some(crate::account::profiles::profiles_root(app_data).as_path())
        && db_dir
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| crate::account::profiles::canonical_account_id(n).ok().as_deref() == Some(n))
            .unwrap_or(false);
    if ok {
        Ok(())
    } else {
        Err("Operação recusada: o banco não está na pasta de um perfil do Atlas Test.".into())
    }
}

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  level TEXT NOT NULL,
  category TEXT NOT NULL,
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  context TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_level ON logs(level);
CREATE INDEX IF NOT EXISTS idx_logs_category ON logs(category);
CREATE TABLE IF NOT EXISTS bugs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  affected_version TEXT,
  steps TEXT,
  expected TEXT,
  observed TEXT,
  identified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bug_attachments (
  id TEXT PRIMARY KEY,
  bug_id TEXT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bug_logs (
  bug_id TEXT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
  log_id INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  PRIMARY KEY (bug_id, log_id)
);
CREATE TABLE IF NOT EXISTS feature_flags (
  key TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS flag_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  enabled INTEGER,
  action TEXT NOT NULL,
  ts TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS test_runs (
  id TEXT PRIMARY KEY,
  suite TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  duration_ms INTEGER,
  exit_code INTEGER,
  summary TEXT,
  output TEXT,
  repo_commit TEXT,
  build_number INTEGER
);
CREATE TABLE IF NOT EXISTS generated_batches (
  id TEXT PRIMARY KEY,
  volume TEXT NOT NULL,
  created_at TEXT NOT NULL,
  counts_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS generated_records (
  batch_id TEXT NOT NULL REFERENCES generated_batches(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  PRIMARY KEY (table_name, record_id)
);
CREATE TABLE IF NOT EXISTS readiness_manual (
  key TEXT PRIMARY KEY,
  checked INTEGER NOT NULL,
  note TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS update_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  from_build INTEGER,
  to_build INTEGER,
  detail TEXT
);
"#;

pub fn open_dev_db(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
    Ok(conn)
}

/// Antes de abrir o banco acadêmico: aplica uma restauração de backup agendada.
pub fn before_academic_db_open(app: &AppHandle) -> Result<(), String> {
    let dir = dev_dir(app)?;
    let db = crate::db::db_path(app)?;
    let base = app.path().app_data_dir().map_err(|e| e.to_string())?;
    guard_test_db_dir(&base, db.parent().ok_or("Diretório inválido")?, &app.config().identifier)?;
    dbinspect::apply_pending_restore(&dir, &db);
    Ok(())
}

/// Depois de abrir o banco acadêmico: abre o devcenter.db, instala o registro de crashes e
/// concilia o resultado de uma atualização local iniciada antes de reiniciar.
pub fn init(app: &AppHandle) -> Result<(), String> {
    let dir = dev_dir(app)?;
    let path = dir.join("devcenter.db");
    let conn = open_dev_db(&path)?;
    runner::mark_interrupted(&conn);
    let _ = DEV_DB_PATH.set(path);
    install_panic_hook(dir.join("crash.log"));

    let info = crate::channel::build_info(
        &app.config().identifier,
        &app.package_info().version.to_string(),
    );
    logs::insert(
        &conn,
        "INFO",
        "app",
        "rust",
        &format!(
            "Atlas Test iniciado (versão {}, build {}, commit {})",
            info.version,
            info.build_number.map(|b| b.to_string()).unwrap_or_else(|| "não informada".into()),
            info.commit.clone().unwrap_or_else(|| "não informado".into())
        ),
        None,
    );
    if let Ok(mut early) = EARLY_EVENTS.lock() {
        for (level, category, message) in early.drain(..) {
            logs::insert(&conn, &level, &category, "rust", &message, None);
        }
    }
    updater::reconcile_after_restart(&conn, info.build_number);

    app.manage(DevState {
        db: Mutex::new(conn),
        dir,
        ready_ms: Mutex::new(None),
    });
    Ok(())
}

fn install_panic_hook(crash_file: PathBuf) {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let location = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_else(|| "desconhecido".into());
        let payload = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "panic sem mensagem".into());
        let message = sanitize::sanitize(&format!("panic em {location}: {payload}"));
        // Arquivo primeiro (não depende do SQLite) e depois o banco, numa conexão nova:
        // o mutex do DevState pode estar preso pela thread que entrou em panic.
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&crash_file)
            .and_then(|mut f| {
                use std::io::Write;
                writeln!(f, "{} {}", now(), message)
            });
        if let Some(path) = DEV_DB_PATH.get() {
            if let Ok(conn) = Connection::open(path) {
                logs::insert(&conn, "ERROR", "crash", "rust", &message, None);
            }
        }
        previous(info);
    }));
}

// ---------------------------------------------------------------- dashboard

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevDashboard {
    pub build: crate::channel::BuildInfo,
    pub uptime_ms: u128,
    pub startup_ms: Option<u128>,
    pub errors_total: i64,
    pub errors_24h: i64,
    pub warnings_24h: i64,
    pub recent_crashes: Vec<logs::LogEntry>,
    pub database: dbinspect::DbSummary,
    pub last_update: Option<updater::UpdateEvent>,
    pub flags_enabled: Vec<String>,
    pub last_tests: Vec<runner::TestRun>,
    pub data_dir: String,
}

#[tauri::command]
pub fn dev_dashboard(
    app: AppHandle,
    dev: tauri::State<'_, DevState>,
) -> Result<DevDashboard, String> {
    let build = crate::channel::build_info(
        &app.config().identifier,
        &app.package_info().version.to_string(),
    );
    let academic = crate::db::db_path(&app)?;
    let database = dbinspect::summary(&academic);
    let conn = dev.conn();
    let since = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
    let count = |sql: &str, p: &[&dyn rusqlite::ToSql]| -> i64 {
        conn.query_row(sql, p, |r| r.get(0)).unwrap_or(0)
    };
    let errors_total = count("SELECT COUNT(*) FROM logs WHERE level = 'ERROR'", &[]);
    let errors_24h = count(
        "SELECT COUNT(*) FROM logs WHERE level = 'ERROR' AND ts >= ?1",
        &[&since],
    );
    let warnings_24h = count(
        "SELECT COUNT(*) FROM logs WHERE level = 'WARNING' AND ts >= ?1",
        &[&since],
    );
    let recent_crashes = logs::query(
        &conn,
        &logs::LogQuery {
            category: Some("crash".into()),
            limit: Some(5),
            ..Default::default()
        },
    )?;
    let last_update = updater::last_event(&conn);
    let flags_enabled = flags::enabled_keys(&conn);
    let last_tests = runner::latest_per_suite(&conn);
    let startup_ms = *dev.ready_ms.lock().unwrap_or_else(|p| p.into_inner());
    Ok(DevDashboard {
        build,
        uptime_ms: process_uptime_ms(),
        startup_ms,
        errors_total,
        errors_24h,
        warnings_24h,
        recent_crashes,
        database,
        last_update,
        flags_enabled,
        last_tests,
        data_dir: sanitize::sanitize(&dev.dir.parent().unwrap_or(&dev.dir).display().to_string()),
    })
}

/// A interface avisa quando terminou de montar a primeira tela: tempo real de inicialização.
#[tauri::command]
pub fn dev_mark_ready(dev: tauri::State<'_, DevState>) -> u128 {
    let mut slot = dev.ready_ms.lock().unwrap_or_else(|p| p.into_inner());
    if slot.is_none() {
        let ms = process_uptime_ms();
        *slot = Some(ms);
        logs::insert(
            &dev.conn(),
            "INFO",
            "performance",
            "rust",
            &format!("Primeira tela pronta em {ms} ms desde o início do processo"),
            None,
        );
    }
    slot.unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guard_accepts_only_the_test_data_dir() {
        let base = PathBuf::from(r"C:\Users\x\AppData\Roaming");
        assert!(guard_test_data_dir(&base.join("com.atlas.pls.test"), "com.atlas.pls.test").is_ok());
        assert!(guard_test_data_dir(&base.join("com.atlas.pls"), "com.atlas.pls.test").is_err());
        assert!(guard_test_data_dir(&base.join("com.atlas.pls"), "com.atlas.pls").is_err());
        assert!(guard_test_data_dir(&base.join("outra"), "com.atlas.pls.test").is_err());
    }

    /// CDX-009: perfil de conta (`profiles/<uuid>`) é aceito; qualquer outro caminho, não.
    #[test]
    fn cdx009_account_profile_db_dir_is_accepted_inside_the_test_root_only() {
        let base = std::env::temp_dir();
        let test = base.join("com.atlas.pls.test");
        let stable = base.join("com.atlas.pls");
        let id = "abcdef01-1111-4111-8111-111111111111";
        let id_test = "com.atlas.pls.test";
        assert!(guard_test_db_dir(&test, &test, id_test).is_ok());
        assert!(guard_test_db_dir(&test, &test.join("profiles").join(id), id_test).is_ok());
        assert!(guard_test_db_dir(&stable, &stable.join("profiles").join(id), id_test).is_err());
        assert!(guard_test_db_dir(&test, &stable, id_test).is_err());
        assert!(guard_test_db_dir(&test, &test.join("profiles").join("nao-e-uuid"), id_test).is_err());
        assert!(guard_test_db_dir(&test, &test.join("profiles").join(id.to_uppercase()), id_test).is_err());
        assert!(guard_test_db_dir(&test, &test.join("outra").join(id), id_test).is_err());
    }

    #[test]
    fn dev_schema_is_idempotent() {
        let dir = std::env::temp_dir().join(format!("atlas-dev-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("devcenter.db");
        drop(open_dev_db(&p).unwrap());
        let c = open_dev_db(&p).unwrap();
        let n: i64 = c
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table'", [], |r| r.get(0))
            .unwrap();
        assert!(n >= 10);
        drop(c);
        let _ = std::fs::remove_dir_all(dir);
    }
}
