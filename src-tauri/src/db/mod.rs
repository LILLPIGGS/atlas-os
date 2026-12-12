mod migrate;
mod models;

pub use migrate::run_migrations;
#[allow(unused_imports)]
pub use migrate::LATEST_MIGRATION;
pub use models::*;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, State};
use uuid::Uuid;

pub struct DbState(pub Mutex<Connection>);

/// Banco do perfil ativo (0.6.0): no modo local é o `atlas.db` de sempre, na pasta do canal;
/// numa conta, `profiles/<uuid>/atlas.db`.
pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = crate::account::profiles::active_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("atlas.db"))
}

pub fn open_db(path: &PathBuf) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;",
    )
    .map_err(|e| e.to_string())?;
    run_migrations(&conn)?;
    seed_defaults(&conn)?;
    Ok(conn)
}

fn seed_defaults(conn: &Connection) -> Result<(), String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM dashboard_widgets",
            [],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    if count == 0 {
        let widgets = [
            ("upcoming_assessments", 0),
            ("active_subjects", 1),
            ("pending_contents", 2),
            ("recommended_reviews", 3),
            ("recent_performance", 4),
            ("goals", 5),
            ("subject_progress", 6),
            ("continue_study", 7),
            ("recent_activity", 8),
        ];
        for (key, pos) in widgets {
            conn.execute(
                "INSERT INTO dashboard_widgets (id, widget_key, enabled, position) VALUES (?1, ?2, 1, ?3)",
                params![Uuid::new_v4().to_string(), key, pos],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let theme: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'theme'",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if theme.is_none() {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('theme', 'dark')",
            [],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('locale', 'pt-BR')",
            [],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('auto_backup', 'false')",
            [],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}

pub fn with_db<T, F>(state: &State<DbState>, f: F) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, String>,
{
    with_conn(&state.0, f)
}

/// Núcleo testável de `with_db` (independe do Tauri).
///
/// ATL-002 — garantias:
/// 1. Um panic dentro de `f` é isolado (não atravessa o IPC nem o thread da UI).
/// 2. Transações deixadas abertas são desfeitas e verificadas antes de reutilizar a conexão.
/// 3. O mutex só volta a ser usado depois de verificar o estado da transação e a
///    integridade (`PRAGMA quick_check`). Se a verificação falhar, o banco permanece
///    bloqueado (mutex "envenenado" de propósito) e cada chamada tenta verificar de novo.
pub fn with_conn<T, F>(mutex: &Mutex<Connection>, f: F) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, String>,
{
    with_conn_verified(mutex, f, verify_connection)
}

pub(crate) const DB_UNHEALTHY_MSG: &str = "O banco de dados local não passou na verificação de integridade após uma falha. \
Feche e reabra o Atlas. Se persistir, verifique o estado dos dados antes de restaurar um backup.";

pub(crate) fn with_conn_verified<T, F, V>(mutex: &Mutex<Connection>, f: F, verify: V) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, String>,
    V: Fn(&Connection) -> Result<(), String>,
{
    let guard = match mutex.lock() {
        Ok(g) => g,
        Err(poisoned) => {
            let g = poisoned.into_inner();
            if let Err(e) = verify(&g) {
                // Continua envenenado: a próxima chamada verifica de novo.
                return Err(format!("{DB_UNHEALTHY_MSG} ({e})"));
            }
            mutex.clear_poison();
            g
        }
    };

    match catch_unwind(AssertUnwindSafe(|| f(&guard))) {
        Ok(result) if guard.is_autocommit() => result,
        Ok(result) => {
            if let Err(e) = verify(&guard) {
                mark_unhealthy(guard);
                return Err(format!("{DB_UNHEALTHY_MSG} ({e})"));
            }
            result.and(Err("Operação terminou com transação aberta; a transação foi desfeita.".into()))
        }
        Err(payload) => {
            let detail = crate::security::redact_for_log(&panic_message(payload.as_ref()), 300);
            match verify(&guard) {
                Ok(()) => Err(format!(
                    "Falha interna isolada ({detail}). Confira o estado da operação antes de tentar novamente."
                )),
                Err(e) => {
                    mark_unhealthy(guard);
                    Err(format!("{DB_UNHEALTHY_MSG} ({e})"))
                }
            }
        }
    }
}

/// Desfaz transação pendente e confere a integridade estrutural do arquivo.
pub(crate) fn verify_connection(conn: &Connection) -> Result<(), String> {
    if !conn.is_autocommit() {
        conn.execute_batch("ROLLBACK")
            .map_err(|e| format!("ROLLBACK falhou: {e}"))?;
    }
    if !conn.is_autocommit() {
        return Err("transação ainda aberta após ROLLBACK".into());
    }
    let check: String = conn
        .query_row("PRAGMA quick_check(1)", [], |r| r.get(0))
        .map_err(|e| format!("quick_check falhou: {e}"))?;
    if check != "ok" {
        return Err(format!("quick_check: {check}"));
    }
    Ok(())
}

/// Envenena o mutex de propósito para impedir uso até nova verificação bem-sucedida.
fn mark_unhealthy(guard: MutexGuard<'_, Connection>) {
    let _ = catch_unwind(AssertUnwindSafe(move || {
        let _held = guard;
        panic!("Atlas: conexão SQLite marcada para nova verificação de integridade");
    }));
}

fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = payload.downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = payload.downcast_ref::<String>() {
        s.clone()
    } else {
        "panic sem mensagem".into()
    }
}

pub fn log_activity(
    conn: &Connection,
    kind: &str,
    title: &str,
    entity_type: Option<&str>,
    entity_id: Option<&str>,
    meta: Option<Value>,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO activity_log (id, kind, title, entity_type, entity_id, meta_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            new_id(),
            kind,
            title,
            entity_type,
            entity_id,
            meta.map(|v| v.to_string()),
            now()
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod guard_tests {
    use super::*;

    fn test_db() -> Mutex<Connection> {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&conn).unwrap();
        Mutex::new(conn)
    }

    fn count_settings(m: &Mutex<Connection>, key: &str) -> i64 {
        with_conn(m, |c| {
            c.query_row(
                "SELECT COUNT(*) FROM settings WHERE key = ?1",
                params![key],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())
        })
        .unwrap()
    }

    #[test]
    fn atl002_panic_in_closure_does_not_disable_database() {
        let db = test_db();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            with_conn(&db, |_c| -> Result<(), String> { panic!("falha simulada ção") })
        }));
        // Seja propagado ou convertido em erro, o banco precisa continuar usável
        assert!(r.is_err() || r.unwrap().is_err());
        let after = with_conn(&db, |c| {
            c.execute(
                "INSERT INTO settings (key, value) VALUES ('t.after', '1')",
                [],
            )
            .map_err(|e| e.to_string())
        });
        assert!(after.is_ok(), "banco ficou inutilizável: {after:?}");
    }

    #[test]
    fn atl002_panic_inside_open_transaction_rolls_back() {
        let db = test_db();
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            with_conn(&db, |c| -> Result<(), String> {
                c.execute_batch("BEGIN").unwrap();
                c.execute(
                    "INSERT INTO settings (key, value) VALUES ('t.partial', 'x')",
                    [],
                )
                .unwrap();
                panic!("falha no meio da transação");
            })
        }));
        assert_eq!(count_settings(&db, "t.partial"), 0, "escrita parcial persistiu");
        let autocommit = with_conn(&db, |c| Ok(c.is_autocommit())).unwrap();
        assert!(autocommit, "transação ficou aberta após a falha");
    }

    #[test]
    fn atl002_externally_poisoned_mutex_is_recovered_after_verification() {
        let db = std::sync::Arc::new(test_db());
        let d2 = db.clone();
        let _ = std::thread::spawn(move || {
            let _g = d2.lock().unwrap();
            panic!("envenena o mutex");
        })
        .join();
        assert!(db.is_poisoned());
        let r = with_conn(&db, |c| {
            c.execute(
                "INSERT INTO settings (key, value) VALUES ('t.recovered', '1')",
                [],
            )
            .map_err(|e| e.to_string())
        });
        assert!(r.is_ok(), "mutex envenenado não foi recuperado: {r:?}");
        assert!(!db.is_poisoned());
    }

    #[test]
    fn atl002_panic_becomes_error_message_not_crash() {
        let db = test_db();
        let r: Result<(), String> =
            with_conn(&db, |_c| panic!("índice inválido em ação 💧"));
        let err = r.unwrap_err();
        assert!(err.contains("Falha interna isolada"), "{err}");
        assert!(err.contains("ação 💧"), "{err}");
    }

    #[test]
    fn atl002_failed_verification_keeps_database_blocked_until_healthy() {
        use std::cell::Cell;
        let db = test_db();
        let healthy = Cell::new(false);
        let verify = |_c: &Connection| {
            if healthy.get() {
                Ok(())
            } else {
                Err("simulado: quick_check falhou".to_string())
            }
        };
        let r: Result<(), String> =
            with_conn_verified(&db, |_c| panic!("falha"), verify);
        assert!(r.unwrap_err().contains("não passou na verificação"));
        assert!(db.is_poisoned(), "banco inconsistente não pode voltar a ser usado");

        // Enquanto não estiver saudável, continua bloqueado
        let r2 = with_conn_verified(&db, |_c| Ok(1), verify);
        assert!(r2.is_err());
        // Verificação passa → recupera
        healthy.set(true);
        let r3 = with_conn_verified(&db, |_c| Ok(1), verify);
        assert_eq!(r3, Ok(1));
        assert!(!db.is_poisoned());
    }

    #[test]
    fn atl002_success_with_open_transaction_is_rolled_back_and_reported() {
        let db = test_db();
        let r = with_conn(&db, |c| {
            c.execute_batch("BEGIN").map_err(|e| e.to_string())?;
            c.execute("INSERT INTO settings (key, value) VALUES ('t.dangling', 'x')", [])
                .map_err(|e| e.to_string())?;
            Ok(())
        });
        assert!(r.is_err());
        assert_eq!(count_settings(&db, "t.dangling"), 0);
    }

    #[test]
    fn atl002_error_inside_transaction_rolls_back() {
        let db = test_db();
        let r: Result<(), String> = with_conn(&db, |c| {
            c.execute_batch("BEGIN").map_err(|e| e.to_string())?;
            c.execute("INSERT INTO settings (key, value) VALUES ('t.err', 'x')", [])
                .map_err(|e| e.to_string())?;
            Err("falhou depois de escrever".into())
        });
        assert!(r.is_err());
        assert_eq!(count_settings(&db, "t.err"), 0);
    }

    #[test]
    fn atl002_failed_rollback_on_return_quarantines_the_connection() {
        let db = test_db();
        let verification_fails = |_: &Connection| Err("ROLLBACK falhou (simulado)".into());
        let result: Result<(), String> = with_conn_verified(&db, |c| {
            c.execute_batch("BEGIN").unwrap();
            Err("falhou dentro do comando".into())
        }, verification_fails);
        assert!(result.unwrap_err().contains(DB_UNHEALTHY_MSG));
        assert!(db.is_poisoned());
        let result: Result<(), String> = with_conn_verified(&db, |_| panic!("não deve executar"), verification_fails);
        assert!(result.unwrap_err().contains(DB_UNHEALTHY_MSG));
        assert!(with_conn(&db, |c| Ok(c.is_autocommit())).unwrap());
    }
}
