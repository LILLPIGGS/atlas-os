//! Test Runner do Developer Center. Executa SOMENTE suítes predefinidas — não existe terminal
//! arbitrário. Dois tipos:
//! - Externas (precisam do repositório e das ferramentas Node/Rust na máquina): Vitest,
//!   TypeScript, testes Rust (oficial e canal Test). O caminho do repositório vem da
//!   compilação (`ATLAS_REPO_DIR`, definido pelo script de build) e é conferido antes de rodar.
//! - Internas (rodam dentro do app): integridade do banco, isolamento entre canais,
//!   persistência e verificação criptográfica do atualizador local.
//!
//! Resultados reais (status, duração, código de saída, resumo e o fim da saída, sanitizado)
//! ficam em `test_runs`.

use super::{logs, now, sanitize::sanitize, DevState};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const OUTPUT_TAIL_CHARS: usize = 12_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuiteInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub kind: &'static str,
    pub description: &'static str,
    pub available: bool,
    pub unavailable_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestRun {
    pub id: String,
    pub suite: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub duration_ms: Option<i64>,
    pub exit_code: Option<i64>,
    pub summary: Option<String>,
    pub output: Option<String>,
    pub repo_commit: Option<String>,
    pub build_number: Option<i64>,
}

struct ExternalSuite {
    id: &'static str,
    label: &'static str,
    description: &'static str,
    program: &'static str,
    args: &'static [&'static str],
    cargo_target: bool,
}

const EXTERNAL: &[ExternalSuite] = &[
    ExternalSuite {
        id: "vitest",
        label: "Vitest (interface)",
        description: "npx vitest run — todos os testes de interface e regressão do frontend.",
        program: "cmd",
        args: &["/C", "npx", "vitest", "run"],
        cargo_target: false,
    },
    ExternalSuite {
        id: "typescript",
        label: "TypeScript",
        description: "npx tsc --noEmit — verificação de tipos.",
        program: "cmd",
        args: &["/C", "npx", "tsc", "--noEmit"],
        cargo_target: false,
    },
    ExternalSuite {
        id: "cargo",
        label: "Testes Rust (build oficial)",
        description: "cargo test — backend, persistência, migrações e regressões, sem o Developer Center.",
        program: "cargo",
        args: &["test", "--manifest-path", "src-tauri/Cargo.toml"],
        cargo_target: true,
    },
    ExternalSuite {
        id: "cargo-devcenter",
        label: "Testes Rust (canal Test)",
        description: "cargo test --features devcenter — inclui Developer Center, isolamento e atualizador local.",
        program: "cargo",
        args: &["test", "--manifest-path", "src-tauri/Cargo.toml", "--features", "devcenter"],
        cargo_target: true,
    },
];

const INTERNAL: &[(&str, &str, &str)] = &[
    ("db-integrity", "Integridade do banco", "PRAGMA integrity_check e foreign_key_check no banco do Atlas Test."),
    ("channel-isolation", "Isolamento entre canais", "Identificador, pastas de dados, WebView, cofre de chaves e executável separados do Stable."),
    ("persistence", "Persistência", "Grava, relê e apaga um registro de prova no banco do Atlas Test e no devcenter.db."),
    ("updater", "Atualizador local", "Verificação real de assinatura e manifesto, incluindo pacotes adulterados e de outro canal."),
];

pub fn repo_dir() -> Result<PathBuf, String> {
    let dir = option_env!("ATLAS_REPO_DIR")
        .map(PathBuf::from)
        .ok_or("Esta build não registrou o caminho do repositório (ATLAS_REPO_DIR).")?;
    let pkg = std::fs::read_to_string(dir.join("package.json"))
        .map_err(|_| format!("Repositório não encontrado em {}", sanitize(&dir.display().to_string())))?;
    if !pkg.contains("\"name\": \"atlas\"") {
        return Err("A pasta registrada não é o repositório do Atlas.".into());
    }
    Ok(dir)
}

pub fn suites() -> Vec<SuiteInfo> {
    let repo = repo_dir();
    let mut out: Vec<SuiteInfo> = EXTERNAL
        .iter()
        .map(|s| SuiteInfo {
            id: s.id,
            label: s.label,
            kind: "external",
            description: s.description,
            available: repo.is_ok(),
            unavailable_reason: repo.as_ref().err().cloned(),
        })
        .collect();
    out.extend(INTERNAL.iter().map(|(id, label, description)| SuiteInfo {
        id,
        label,
        kind: "internal",
        description,
        available: true,
        unavailable_reason: None,
    }));
    out
}

fn strip_ansi(s: &str) -> String {
    let re = regex::Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]").unwrap();
    re.replace_all(s, "").into_owned()
}

fn tail(s: &str, n: usize) -> String {
    let count = s.chars().count();
    if count <= n {
        s.to_string()
    } else {
        format!("…\n{}", s.chars().skip(count - n).collect::<String>())
    }
}

/// Resumo legível a partir da saída real de cada ferramenta.
pub fn summarize(suite: &str, output: &str, exit_code: i32) -> String {
    match suite {
        "vitest" => {
            let lines: Vec<&str> = output
                .lines()
                .map(str::trim)
                .filter(|l| l.starts_with("Test Files") || l.starts_with("Tests "))
                .collect();
            if lines.is_empty() {
                format!("Sem resumo do Vitest (código {exit_code}).")
            } else {
                lines.join(" · ")
            }
        }
        "cargo" | "cargo-devcenter" => {
            let re = regex::Regex::new(r"test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored").unwrap();
            let (mut p, mut f, mut i) = (0u64, 0u64, 0u64);
            let mut found = false;
            for c in re.captures_iter(output) {
                found = true;
                p += c[1].parse::<u64>().unwrap_or(0);
                f += c[2].parse::<u64>().unwrap_or(0);
                i += c[3].parse::<u64>().unwrap_or(0);
            }
            if found {
                format!("{p} aprovados · {f} falharam · {i} ignorados")
            } else if exit_code != 0 {
                format!("Não compilou ou não executou (código {exit_code}).")
            } else {
                "Sem resumo do cargo.".into()
            }
        }
        "typescript" => {
            let errors = output.lines().filter(|l| l.contains("error TS")).count();
            if exit_code == 0 {
                "Sem erros de tipo.".into()
            } else {
                format!("{errors} erro(s) de tipo.")
            }
        }
        _ => String::new(),
    }
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<TestRun> {
    Ok(TestRun {
        id: r.get(0)?,
        suite: r.get(1)?,
        status: r.get(2)?,
        started_at: r.get(3)?,
        finished_at: r.get(4)?,
        duration_ms: r.get(5)?,
        exit_code: r.get(6)?,
        summary: r.get(7)?,
        output: r.get(8)?,
        repo_commit: r.get(9)?,
        build_number: r.get(10)?,
    })
}

const COLS: &str = "id, suite, status, started_at, finished_at, duration_ms, exit_code, summary, output, repo_commit, build_number";

pub fn latest_per_suite(conn: &Connection) -> Vec<TestRun> {
    let sql = format!(
        "SELECT {COLS} FROM test_runs t WHERE started_at = (SELECT MAX(started_at) FROM test_runs WHERE suite = t.suite) ORDER BY suite"
    );
    conn.prepare(&sql)
        .and_then(|mut s| s.query_map([], row)?.collect())
        .map(|mut v: Vec<TestRun>| {
            for r in &mut v {
                r.output = None;
            }
            v
        })
        .unwrap_or_default()
}

/// Execuções que ficaram "em andamento" quando o app fechou viram "interrompida".
pub fn mark_interrupted(conn: &Connection) {
    let _ = conn.execute(
        "UPDATE test_runs SET status = 'interrupted', summary = 'O Atlas Test fechou antes do fim.' WHERE status = 'running'",
        [],
    );
}

fn finish(conn: &Connection, id: &str, status: &str, started: std::time::Instant, exit: Option<i64>, summary: &str, output: &str) {
    let _ = conn.execute(
        "UPDATE test_runs SET status=?2, finished_at=?3, duration_ms=?4, exit_code=?5, summary=?6, output=?7 WHERE id=?1",
        params![id, status, now(), started.elapsed().as_millis() as i64, exit, sanitize(summary), sanitize(&tail(output, OUTPUT_TAIL_CHARS))],
    );
}

fn git_commit(repo: &Path) -> Option<String> {
    let run = |args: &[&str]| -> Option<String> {
        let mut cmd = std::process::Command::new("git");
        cmd.args(args).current_dir(repo);
        no_window(&mut cmd);
        let o = cmd.output().ok()?;
        o.status.success().then(|| String::from_utf8_lossy(&o.stdout).trim().to_string())
    };
    let head = run(&["rev-parse", "--short", "HEAD"])?;
    let dirty = run(&["status", "--porcelain"]).map(|s| s.lines().count()).unwrap_or(0);
    Some(if dirty > 0 { format!("{head} (+{dirty} alterações locais)") } else { head })
}

fn no_window(cmd: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

fn run_external(suite: &ExternalSuite, repo: &Path) -> (Option<i64>, String) {
    let mut cmd = std::process::Command::new(suite.program);
    cmd.args(suite.args)
        .current_dir(repo)
        .env("FORCE_COLOR", "0")
        .env("NO_COLOR", "1")
        .env("CI", "1")
        .stdin(std::process::Stdio::null());
    if suite.cargo_target {
        // Pasta própria: não disputa o cache da build em uso.
        cmd.env("CARGO_TARGET_DIR", repo.join("src-tauri").join("target").join("devcenter-tests"));
    }
    no_window(&mut cmd);
    match cmd.output() {
        Ok(o) => {
            let text = format!("{}\n{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
            (o.status.code().map(i64::from), strip_ansi(&text))
        }
        Err(e) => (None, format!("Não foi possível iniciar {}: {e}", suite.program)),
    }
}

fn run_internal(app: &AppHandle, suite: &str) -> Result<(bool, String, String), String> {
    match suite {
        "db-integrity" => {
            let db = crate::db::db_path(app)?;
            let r = super::dbinspect::check(&db)?;
            let detail = format!(
                "integrity_check: {}\nforeign_key_check: {} violação(ões)\n{}",
                r.integrity.join("; "),
                r.foreign_key_violations.len(),
                r.foreign_key_violations.join("\n")
            );
            Ok((r.ok, if r.ok { "Banco íntegro.".into() } else { "Problemas encontrados.".into() }, detail))
        }
        "channel-isolation" => {
            let checks = isolation_checks(app);
            let ok = checks.iter().all(|(_, pass, _)| *pass);
            let passed = checks.iter().filter(|(_, p, _)| *p).count();
            let detail = checks
                .iter()
                .map(|(name, pass, info)| format!("[{}] {name} — {info}", if *pass { "ok" } else { "FALHOU" }))
                .collect::<Vec<_>>()
                .join("\n");
            Ok((ok, format!("{passed}/{} verificações aprovadas.", checks.len()), detail))
        }
        "persistence" => persistence_probe(app),
        "updater" => {
            let results = super::updater::self_test();
            let ok = results.iter().all(|(_, pass, _)| *pass);
            let passed = results.iter().filter(|(_, p, _)| *p).count();
            let detail = results
                .iter()
                .map(|(name, pass, info)| format!("[{}] {name} — {info}", if *pass { "ok" } else { "FALHOU" }))
                .collect::<Vec<_>>()
                .join("\n");
            Ok((ok, format!("{passed}/{} verificações aprovadas.", results.len()), detail))
        }
        other => Err(format!("Suíte desconhecida: {other}")),
    }
}

/// Isolamento verificado no próprio app em execução (sem ler nenhum dado do Stable).
pub fn isolation_checks(app: &AppHandle) -> Vec<(String, bool, String)> {
    use crate::channel::*;
    let id = app.config().identifier.clone();
    let mut v = Vec::new();
    v.push(("Identificador do canal Test".to_string(), validate_identity(&id, true).is_ok(), id.clone()));
    let data = app.path().app_data_dir().ok();
    let data_name = data.as_ref().and_then(|d| d.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    v.push((
        "Pasta de dados própria".into(),
        data_name.starts_with(TEST_IDENTIFIER) && data_name != STABLE_IDENTIFIER,
        format!("%APPDATA%\\{data_name}"),
    ));
    let local = app.path().app_local_data_dir().ok();
    let local_name = local.as_ref().and_then(|d| d.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    v.push((
        "WebView, cache e armazenamento local próprios".into(),
        local_name.starts_with(TEST_IDENTIFIER),
        format!("%LOCALAPPDATA%\\{local_name}"),
    ));
    // CDX-009: numa conta o banco está em `profiles/<uuid>/`; vale a mesma guarda das escritas.
    let db_ok = match (crate::db::db_path(app), data.as_ref()) {
        (Ok(p), Some(base)) => p
            .parent()
            .map(|d| super::guard_test_db_dir(base, d, &app.config().identifier).is_ok())
            .unwrap_or(false),
        _ => false,
    };
    v.push(("Banco acadêmico próprio".into(), db_ok, "atlas.db dentro da pasta do Atlas Test".into()));
    let svc = secrets_service(&id);
    v.push(("Cofre de chaves próprio".into(), svc != STABLE_SECRETS_SERVICE, svc));
    let exe = std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default();
    let exe_name = Path::new(&exe).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    v.push(("Executável próprio".into(), exe_name != "atlas.exe", sanitize(&exe)));
    let logs_ok = app.state::<DevState>().dir.starts_with(data.clone().unwrap_or_default());
    v.push(("Logs e Developer Center dentro da pasta do Test".into(), logs_ok, "devcenter\\devcenter.db".into()));
    v.push((
        "Canal compilado".into(),
        crate::channel::CHANNEL == "test",
        format!("feature devcenter = {}", cfg!(feature = "devcenter")),
    ));
    v
}

fn persistence_probe(app: &AppHandle) -> Result<(bool, String, String), String> {
    let token = uuid::Uuid::new_v4().to_string();
    let mut lines = Vec::new();
    let db = app.state::<crate::db::DbState>();
    let academic = crate::db::with_db(&db, |c| {
        c.execute(
            "INSERT INTO settings (key, value) VALUES ('devcenter.persistence_probe', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [&token],
        )
        .map_err(|e| e.to_string())?;
        let back: String = c
            .query_row("SELECT value FROM settings WHERE key = 'devcenter.persistence_probe'", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        c.execute("DELETE FROM settings WHERE key = 'devcenter.persistence_probe'", [])
            .map_err(|e| e.to_string())?;
        let gone: Option<String> = c
            .query_row("SELECT value FROM settings WHERE key = 'devcenter.persistence_probe'", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        Ok(back == token && gone.is_none())
    })?;
    lines.push(format!("[{}] banco acadêmico: gravar → reler → apagar", if academic { "ok" } else { "FALHOU" }));
    let dev = app.state::<DevState>();
    let devdb = {
        let c = dev.conn();
        c.execute_batch("CREATE TEMP TABLE IF NOT EXISTS _probe (v TEXT)").map_err(|e| e.to_string())?;
        c.execute("INSERT INTO _probe (v) VALUES (?1)", [&token]).map_err(|e| e.to_string())?;
        let back: String = c.query_row("SELECT v FROM _probe WHERE v = ?1", [&token], |r| r.get(0)).map_err(|e| e.to_string())?;
        c.execute("DELETE FROM _probe", []).map_err(|e| e.to_string())?;
        back == token
    };
    lines.push(format!("[{}] devcenter.db: gravar → reler → apagar", if devdb { "ok" } else { "FALHOU" }));
    let ok = academic && devdb;
    Ok((ok, if ok { "Leitura e escrita confirmadas.".into() } else { "Falha de persistência.".into() }, lines.join("\n")))
}

pub fn start(app: &AppHandle, suite_id: &str) -> Result<TestRun, String> {
    let dev = app.state::<DevState>();
    let external = EXTERNAL.iter().find(|s| s.id == suite_id);
    let internal = INTERNAL.iter().any(|(id, _, _)| *id == suite_id);
    if external.is_none() && !internal {
        return Err(format!("Suíte desconhecida: {suite_id}"));
    }
    let repo = if external.is_some() { Some(repo_dir()?) } else { None };
    let id = uuid::Uuid::new_v4().to_string();
    let started_at = now();
    let commit = repo.as_deref().and_then(git_commit);
    let build = crate::channel::build_number().map(i64::from);
    {
        let conn = dev.conn();
        let busy: Option<String> = conn
            .query_row("SELECT suite FROM test_runs WHERE status = 'running' LIMIT 1", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(s) = busy {
            return Err(format!("Já existe uma execução em andamento ({s}). Aguarde o fim."));
        }
        conn.execute(
            "INSERT INTO test_runs (id, suite, status, started_at, repo_commit, build_number) VALUES (?1, ?2, 'running', ?3, ?4, ?5)",
            params![id, suite_id, started_at, commit, build],
        )
        .map_err(|e| e.to_string())?;
        logs::insert(&conn, "INFO", "tests", "test-runner", &format!("Execução iniciada: {suite_id}"), None);
    }
    let app2 = app.clone();
    let suite_owned = suite_id.to_string();
    let run_id = id.clone();
    std::thread::spawn(move || {
        let t0 = std::time::Instant::now();
        let (status, exit, summary, output) = if let Some(s) = EXTERNAL.iter().find(|s| s.id == suite_owned) {
            let (code, out) = run_external(s, repo.as_deref().unwrap());
            let summary = summarize(&suite_owned, &out, code.unwrap_or(-1) as i32);
            let status = match code {
                Some(0) => "passed",
                Some(_) => "failed",
                None => "error",
            };
            (status, code, summary, out)
        } else {
            match run_internal(&app2, &suite_owned) {
                Ok((true, s, d)) => ("passed", Some(0), s, d),
                Ok((false, s, d)) => ("failed", Some(1), s, d),
                Err(e) => ("error", None, e.clone(), e),
            }
        };
        let dev = app2.state::<DevState>();
        let conn = dev.conn();
        finish(&conn, &run_id, status, t0, exit, &summary, &output);
        logs::insert(
            &conn,
            if status == "passed" { "INFO" } else { "ERROR" },
            "tests",
            "test-runner",
            &format!("{suite_owned}: {status} — {summary}"),
            None,
        );
    });
    let conn = dev.conn();
    let run = get(&conn, &id);
    drop(conn);
    run
}

pub fn get(conn: &Connection, id: &str) -> Result<TestRun, String> {
    conn.query_row(&format!("SELECT {COLS} FROM test_runs WHERE id = ?1"), [id], row)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dev_test_suites() -> Vec<SuiteInfo> {
    suites()
}

#[tauri::command]
pub fn dev_test_run(app: AppHandle, suite: String) -> Result<TestRun, String> {
    start(&app, &suite)
}

#[tauri::command]
pub fn dev_test_runs(dev: tauri::State<'_, DevState>, limit: Option<i64>) -> Result<Vec<TestRun>, String> {
    let conn = dev.conn();
    let mut stmt = conn
        .prepare(&format!("SELECT {COLS} FROM test_runs ORDER BY started_at DESC LIMIT ?1"))
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([limit.unwrap_or(50).clamp(1, 500)], row).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dev_test_run_get(dev: tauri::State<'_, DevState>, id: String) -> Result<TestRun, String> {
    get(&dev.conn(), &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summarizes_real_tool_output() {
        let vitest = " Test Files  97 passed (97)\n      Tests  413 passed (413)\n   Start at  10:00";
        assert_eq!(summarize("vitest", vitest, 0), "Test Files  97 passed (97) · Tests  413 passed (413)");
        let cargo = "test result: ok. 70 passed; 0 failed; 1 ignored; 0 measured\n...\ntest result: FAILED. 9 passed; 2 failed; 0 ignored;";
        assert_eq!(summarize("cargo", cargo, 101), "79 aprovados · 2 falharam · 1 ignorados");
        assert_eq!(summarize("cargo", "error[E0425]: x", 101), "Não compilou ou não executou (código 101).");
        assert_eq!(summarize("typescript", "a.ts(1,1): error TS2322: x\nb.ts(2,2): error TS1005: y", 2), "2 erro(s) de tipo.");
        assert_eq!(summarize("typescript", "", 0), "Sem erros de tipo.");
    }

    #[test]
    fn output_is_cleaned() {
        assert_eq!(strip_ansi("\x1b[32mok\x1b[0m"), "ok");
        let long = "x".repeat(20_000);
        assert!(tail(&long, 100).chars().count() <= 102);
    }

    #[test]
    fn only_predefined_suites_exist() {
        let ids: Vec<&str> = suites().iter().map(|s| s.id).collect();
        assert_eq!(
            ids,
            vec!["vitest", "typescript", "cargo", "cargo-devcenter", "db-integrity", "channel-isolation", "persistence", "updater"]
        );
        for s in EXTERNAL {
            assert!(matches!(s.program, "cmd" | "cargo"));
        }
    }

    #[test]
    fn interrupted_runs_are_marked() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(super::super::SCHEMA).unwrap();
        c.execute("INSERT INTO test_runs (id, suite, status, started_at) VALUES ('a', 'vitest', 'running', 'x')", []).unwrap();
        mark_interrupted(&c);
        let s: String = c.query_row("SELECT status FROM test_runs", [], |r| r.get(0)).unwrap();
        assert_eq!(s, "interrupted");
        assert_eq!(latest_per_suite(&c).len(), 1);
    }
}
