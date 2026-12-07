//! Release Readiness: checklist para preparar uma versão oficial.
//!
//! Itens AUTOMÁTICOS são calculados a partir de evidência gravada (execuções reais do Test
//! Runner, bugs do tracker, esquema do banco). Eles não podem ser marcados à mão.
//! Itens MANUAIS são marcados pelo desenvolvedor, com nota e horário.
//! Um item automático só fica aprovado se a última execução passou E foi feita no mesmo commit
//! do repositório que a mais recente das demais — um checklist preenchido nunca substitui testes.
//! A publicação pelo GitHub continua desabilitada nesta etapa.

use super::{bugs, dbinspect, now, runner, DevState};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::AppHandle;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadinessItem {
    pub key: &'static str,
    pub label: &'static str,
    pub kind: &'static str, // "auto" | "manual"
    pub status: String,     // "ok" | "pendente" | "falhou"
    pub detail: String,
    pub note: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Readiness {
    pub items: Vec<ReadinessItem>,
    pub ready: bool,
    pub publish_enabled: bool,
    pub publish_disabled_reason: &'static str,
}

pub const MANUAL: &[(&str, &str)] = &[
    ("functional", "Testes funcionais (roteiro manual do TESTING.md)"),
    ("known-bugs", "Bugs conhecidos revisados e aceitos"),
    ("security", "Revisão de segurança"),
    ("compatibility", "Compatibilidade com instalações e dados anteriores"),
    ("changelog", "Changelog atualizado"),
    ("docs", "Documentação atualizada"),
    ("approval", "Aprovação manual do desenvolvedor"),
];

fn auto_from_runs(
    runs: &[runner::TestRun],
    suites: &[&str],
) -> (String, String) {
    let mut missing = Vec::new();
    let mut failed = Vec::new();
    let mut commits = std::collections::BTreeSet::new();
    for s in suites {
        match runs.iter().find(|r| r.suite == *s) {
            None => missing.push(s.to_string()),
            Some(r) if r.status != "passed" => failed.push(format!("{s} ({})", r.status)),
            Some(r) => {
                if let Some(c) = &r.repo_commit {
                    commits.insert(c.clone());
                }
            }
        }
    }
    if !failed.is_empty() {
        return ("falhou".into(), format!("Última execução não passou: {}", failed.join(", ")));
    }
    if !missing.is_empty() {
        return ("pendente".into(), format!("Ainda não executado: {}", missing.join(", ")));
    }
    if commits.len() > 1 {
        return (
            "pendente".into(),
            format!("Execuções em commits diferentes ({}); rode de novo no mesmo código.", commits.into_iter().collect::<Vec<_>>().join(", ")),
        );
    }
    let when = runs
        .iter()
        .filter(|r| suites.contains(&r.suite.as_str()))
        .filter_map(|r| r.finished_at.clone())
        .max()
        .unwrap_or_default();
    ("ok".into(), format!("Aprovado em {}{}", short_utc(&when), commits.iter().next().map(|c| format!(" · commit {c}")).unwrap_or_default()))
}

/// "2026-12-04T23:28:13.63+00:00" → "2026-12-04 23:28 UTC" (legível no checklist).
fn short_utc(rfc3339: &str) -> String {
    match (rfc3339.get(..10), rfc3339.get(11..16)) {
        (Some(d), Some(t)) if rfc3339.as_bytes().get(10) == Some(&b'T') => format!("{d} {t} UTC"),
        _ => rfc3339.to_string(),
    }
}

pub fn compute(dev: &Connection, academic_db: &std::path::Path) -> Readiness {
    let runs = runner::latest_per_suite(dev);
    let mut items = Vec::new();
    let mut auto = |key, label, (status, detail): (String, String)| {
        items.push(ReadinessItem { key, label, kind: "auto", status, detail, note: None, updated_at: None });
    };
    auto("automated-tests", "Testes automatizados (Vitest, TypeScript, Rust oficial e Test)", auto_from_runs(&runs, &["vitest", "typescript", "cargo", "cargo-devcenter"]));
    let critical = bugs::open_critical_count(dev);
    auto(
        "critical-bugs",
        "Nenhum bug crítico aberto",
        if critical == 0 { ("ok".into(), "0 bugs críticos abertos no tracker.".into()) } else { ("falhou".into(), format!("{critical} bug(s) crítico(s) aberto(s).")) },
    );
    auto("data-integrity", "Integridade dos dados", auto_from_runs(&runs, &["db-integrity"]));
    let s = dbinspect::summary(academic_db);
    auto(
        "migrations",
        "Migrações aplicadas",
        if s.schema_version == s.expected_schema_version {
            ("ok".into(), format!("Esquema {} de {}.", s.schema_version, s.expected_schema_version))
        } else {
            ("falhou".into(), format!("Esquema {} — esperado {}.", s.schema_version, s.expected_schema_version))
        },
    );
    auto("isolation", "Isolamento entre canais e persistência", auto_from_runs(&runs, &["channel-isolation", "persistence"]));
    auto("updater", "Validação do atualizador (criptografia)", auto_from_runs(&runs, &["updater"]));
    let open = bugs::open_count(dev);
    let manual_rows: Vec<(String, bool, Option<String>, String)> = dev
        .prepare("SELECT key, checked, note, updated_at FROM readiness_manual")
        .and_then(|mut s| s.query_map([], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? == 1, r.get(2)?, r.get(3)?)))?.collect())
        .unwrap_or_default();
    for (key, label) in MANUAL {
        let found = manual_rows.iter().find(|(k, ..)| k == key);
        let checked = found.map(|f| f.1).unwrap_or(false);
        let mut detail = if checked { "Marcado manualmente.".to_string() } else { "Aguardando verificação manual.".to_string() };
        if *key == "known-bugs" {
            detail = format!("{detail} {open} bug(s) aberto(s) no tracker.");
        }
        items.push(ReadinessItem {
            key,
            label,
            kind: "manual",
            status: if checked { "ok".into() } else { "pendente".into() },
            detail,
            note: found.and_then(|f| f.2.clone()),
            updated_at: found.map(|f| f.3.clone()),
        });
    }
    let ready = items.iter().all(|i| i.status == "ok");
    Readiness {
        items,
        ready,
        publish_enabled: false,
        publish_disabled_reason: "Publicação pelo GitHub desabilitada nesta etapa (0.5.3). A promoção para o Stable exige aprovação do usuário e a configuração de produção.",
    }
}

pub fn set_manual(dev: &Connection, key: &str, checked: bool, note: Option<String>) -> Result<(), String> {
    if !MANUAL.iter().any(|(k, _)| *k == key) {
        return Err("Somente itens manuais podem ser marcados. Itens automáticos dependem de execuções reais.".into());
    }
    dev.execute(
        "INSERT INTO readiness_manual (key, checked, note, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(key) DO UPDATE SET checked = excluded.checked, note = excluded.note, updated_at = excluded.updated_at",
        params![key, checked as i64, note.map(|n| super::sanitize::sanitize(n.trim())).filter(|n| !n.is_empty()), now()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn dev_readiness(app: AppHandle, dev: tauri::State<'_, DevState>) -> Result<Readiness, String> {
    let db = crate::db::db_path(&app)?;
    Ok(compute(&dev.conn(), &db))
}

#[tauri::command]
pub fn dev_readiness_set(dev: tauri::State<'_, DevState>, key: String, checked: bool, note: Option<String>) -> Result<(), String> {
    let conn = dev.conn();
    set_manual(&conn, &key, checked, note)?;
    super::logs::insert(&conn, "INFO", "release", "readiness", &format!("Item manual {key}: {}", if checked { "marcado" } else { "desmarcado" }), None);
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

    fn run(c: &Connection, suite: &str, status: &str, commit: &str, at: &str) {
        c.execute(
            "INSERT INTO test_runs (id, suite, status, started_at, finished_at, repo_commit) VALUES (?1, ?2, ?3, ?4, ?4, ?5)",
            params![uuid::Uuid::new_v4().to_string(), suite, status, at, commit],
        )
        .unwrap();
    }

    fn status(r: &Readiness, key: &str) -> String {
        r.items.iter().find(|i| i.key == key).unwrap().status.clone()
    }

    #[test]
    fn automated_items_cannot_be_checked_by_hand() {
        let c = mem();
        assert!(set_manual(&c, "automated-tests", true, None).is_err());
        assert!(set_manual(&c, "updater", true, None).is_err());
        assert!(set_manual(&c, "approval", true, Some("ok".into())).is_ok());
    }

    #[test]
    fn automated_tests_need_real_passing_runs_on_one_commit() {
        let c = mem();
        let db = std::path::Path::new("nao-existe.db");
        assert_eq!(status(&compute(&c, db), "automated-tests"), "pendente");
        for s in ["vitest", "typescript", "cargo"] {
            run(&c, s, "passed", "abc", "2026-12-04T10:00:00Z");
        }
        run(&c, "cargo-devcenter", "failed", "abc", "2026-12-04T10:01:00Z");
        assert_eq!(status(&compute(&c, db), "automated-tests"), "falhou");
        run(&c, "cargo-devcenter", "passed", "def", "2026-12-04T11:00:00Z");
        assert_eq!(status(&compute(&c, db), "automated-tests"), "pendente", "commits diferentes");
        for s in ["vitest", "typescript", "cargo"] {
            run(&c, s, "passed", "def", "2026-12-04T11:05:00Z");
        }
        assert_eq!(status(&compute(&c, db), "automated-tests"), "ok");
    }

    #[test]
    fn approval_time_is_human_readable() {
        assert_eq!(short_utc("2026-12-04T23:28:13.631321300+00:00"), "2026-12-04 23:28 UTC");
        assert_eq!(short_utc(""), "");
    }

    #[test]
    fn checklist_never_enables_publishing() {
        let c = mem();
        for (k, _) in MANUAL {
            set_manual(&c, k, true, None).unwrap();
        }
        let r = compute(&c, std::path::Path::new("nao-existe.db"));
        assert!(!r.ready, "itens automáticos sem evidência");
        assert!(!r.publish_enabled);
    }
}
