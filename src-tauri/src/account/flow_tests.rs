//! Testes de fluxo de conta contra um servidor HTTP **fictício** (mock) em 127.0.0.1.
//!
//! O mock imita as respostas do Supabase Auth (GoTrue) e do PostgREST que o Atlas usa, inclusive
//! a regra de RLS "cada usuário só vê o próprio perfil". Ele exercita o cliente HTTP real, o cofre,
//! o registro de perfis e os estados — mas **não** substitui um teste contra um projeto Supabase
//! real (ver `docs/SUPABASE_SETUP.md` §6 e `TESTING.md`).

use super::config::{ConfigSource, SupabaseConfig};
use super::profiles::{ProfileId, Registry};
use super::session::{MemoryVault, SessionVault, StoredSession};
use super::AccountState;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Clone)]
struct User {
    id: String,
    email: String,
    password: String,
    name: String,
    confirmed: bool,
}

#[derive(Default)]
struct Mock {
    users: Vec<User>,
    confirm_required: bool,
    /// access token → (user id, emitido por login com senha?)
    access: HashMap<String, (String, bool)>,
    refresh: HashMap<String, String>,
    /// token_hash → (user id, tipo)
    hashes: HashMap<String, (String, String)>,
    profiles: HashMap<String, String>,
    expires_in: i64,
    seq: usize,
    deleted: Vec<String>,
}

struct Server {
    url: String,
    state: Arc<Mutex<Mock>>,
    down: Arc<AtomicBool>,
    drop_conn: Arc<AtomicBool>,
    delay_ms: Arc<AtomicUsize>,
    calls: Arc<Mutex<Vec<String>>>,
}

fn read_request(stream: &mut TcpStream) -> Option<(String, String, HashMap<String, String>, String)> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let path = parts.next()?.to_string();
    let mut headers = HashMap::new();
    loop {
        let mut h = String::new();
        reader.read_line(&mut h).ok()?;
        let h = h.trim_end().to_string();
        if h.is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.insert(k.trim().to_lowercase(), v.trim().to_string());
        }
    }
    let len: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let mut body = vec![0u8; len];
    reader.read_exact(&mut body).ok()?;
    Some((method, path, headers, String::from_utf8_lossy(&body).into_owned()))
}

fn respond(stream: &mut TcpStream, status: u16, body: &str) {
    let msg = format!(
        "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(msg.as_bytes());
}

impl Mock {
    fn user_json(u: &User, identities: bool) -> Value {
        json!({
            "id": u.id, "email": u.email,
            "email_confirmed_at": if u.confirmed { json!("2026-12-09T00:00:00Z") } else { Value::Null },
            "user_metadata": { "display_name": u.name },
            "identities": if identities { json!([{ "id": "i" }]) } else { json!([]) },
            "created_at": "2026-12-09T00:00:00Z"
        })
    }
    fn session(&mut self, uid: &str, password_grant: bool) -> Value {
        self.seq += 1;
        let at = format!("at-{uid}-{}", self.seq);
        let rt = format!("rt-{uid}-{}", self.seq);
        self.access.insert(at.clone(), (uid.to_string(), password_grant));
        self.refresh.insert(rt.clone(), uid.to_string());
        let u = self.users.iter().find(|u| u.id == uid).unwrap().clone();
        json!({ "access_token": at, "refresh_token": rt, "expires_in": self.expires_in, "token_type": "bearer",
                "user": Self::user_json(&u, true) })
    }
    fn bearer(&self, h: &HashMap<String, String>) -> Option<(String, bool)> {
        let t = h.get("authorization")?.strip_prefix("Bearer ")?.to_string();
        self.access.get(&t).cloned()
    }
    fn handle(&mut self, method: &str, path: &str, h: &HashMap<String, String>, body: &str) -> (u16, String) {
        if h.get("apikey").map(String::as_str) != Some("sb_publishable_teste") {
            return (401, json!({ "message": "No API key found in request" }).to_string());
        }
        let b: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let s = |k: &str| b.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
        let err = |code: u16, ec: &str| (code, json!({ "code": code, "error_code": ec, "msg": ec }).to_string());
        match (method, path) {
            ("GET", "/auth/v1/health") => (200, json!({ "name": "GoTrue" }).to_string()),
            ("POST", "/auth/v1/signup") => {
                let email = s("email");
                if let Some(u) = self.users.iter().find(|u| u.email == email).cloned() {
                    return if self.confirm_required { (200, Self::user_json(&u, false).to_string()) } else { err(422, "user_already_exists") };
                }
                let id = uuid::Uuid::new_v4().to_string();
                let name = b["data"]["display_name"].as_str().unwrap_or("").to_string();
                let u = User { id: id.clone(), email, password: s("password"), name: name.clone(), confirmed: !self.confirm_required };
                self.users.push(u.clone());
                self.profiles.insert(id.clone(), name);
                if self.confirm_required {
                    self.hashes.insert(format!("sh-{id}"), (id, "signup".into()));
                    (200, Self::user_json(&u, true).to_string())
                } else {
                    (200, self.session(&id, true).to_string())
                }
            }
            ("POST", "/auth/v1/token?grant_type=password") => {
                let Some(u) = self.users.iter().find(|u| u.email == s("email")).cloned() else { return err(400, "invalid_credentials") };
                if u.password != s("password") {
                    return err(400, "invalid_credentials");
                }
                if !u.confirmed {
                    return err(400, "email_not_confirmed");
                }
                (200, self.session(&u.id, true).to_string())
            }
            ("POST", "/auth/v1/token?grant_type=refresh_token") => match self.refresh.remove(&s("refresh_token")) {
                Some(uid) if self.users.iter().any(|u| u.id == uid) => (200, self.session(&uid, false).to_string()),
                _ => (400, json!({ "error": "invalid_grant", "error_description": "Invalid Refresh Token: Refresh Token Not Found" }).to_string()),
            },
            ("POST", "/auth/v1/recover") => {
                if let Some(u) = self.users.iter().find(|u| u.email == s("email")) {
                    self.hashes.insert(format!("rh-{}", u.id), (u.id.clone(), "recovery".into()));
                }
                (200, "{}".into())
            }
            ("POST", "/auth/v1/resend") => (200, "{}".into()),
            ("POST", "/auth/v1/verify") => match self.hashes.remove(&s("token_hash")) {
                Some((uid, kind)) if kind == s("type") => {
                    if let Some(u) = self.users.iter_mut().find(|u| u.id == uid) {
                        u.confirmed = true;
                    }
                    (200, self.session(&uid, false).to_string())
                }
                _ => err(403, "otp_expired"),
            },
            ("GET", "/auth/v1/user") => match self.bearer(h) {
                Some((uid, _)) => {
                    let u = self.users.iter().find(|u| u.id == uid).unwrap().clone();
                    (200, Self::user_json(&u, true).to_string())
                }
                None => err(401, "bad_jwt"),
            },
            ("PUT", "/auth/v1/user") => match self.bearer(h) {
                Some((uid, _)) => {
                    let u = self.users.iter_mut().find(|u| u.id == uid).unwrap();
                    if let Some(p) = b.get("password").and_then(|v| v.as_str()) {
                        if p == u.password {
                            return err(422, "same_password");
                        }
                        u.password = p.to_string();
                    }
                    if let Some(n) = b["data"]["display_name"].as_str() {
                        u.name = n.to_string();
                    }
                    let u = u.clone();
                    (200, Self::user_json(&u, true).to_string())
                }
                None => err(401, "bad_jwt"),
            },
            ("POST", "/auth/v1/logout?scope=local") => {
                if let Some(t) = h.get("authorization").and_then(|v| v.strip_prefix("Bearer ")) {
                    self.access.remove(t);
                }
                (204, String::new())
            }
            ("GET", p) if p.starts_with("/rest/v1/profiles?select=display_name&id=eq.") => {
                // RLS: só a linha do próprio usuário.
                let id = p.rsplit("eq.").next().unwrap_or("");
                match self.bearer(h) {
                    Some((uid, _)) if uid == id => (200, json!([{ "display_name": self.profiles.get(id) }]).to_string()),
                    Some(_) => (200, "[]".into()),
                    None => (401, json!({ "code": "PGRST301", "message": "JWT" }).to_string()),
                }
            }
            ("PATCH", p) if p.starts_with("/rest/v1/profiles?id=eq.") => {
                let id = p.rsplit("eq.").next().unwrap_or("").to_string();
                match self.bearer(h) {
                    Some((uid, _)) if uid == id => {
                        self.profiles.insert(id.clone(), s("display_name"));
                        (200, json!([{ "id": id, "display_name": s("display_name") }]).to_string())
                    }
                    Some(_) => (200, "[]".into()),
                    None => (401, json!({ "code": "PGRST301" }).to_string()),
                }
            }
            ("POST", "/rest/v1/rpc/delete_my_account") => match self.bearer(h) {
                Some((uid, true)) if s("confirmation") == "EXCLUIR" => {
                    self.users.retain(|u| u.id != uid);
                    self.profiles.remove(&uid);
                    self.refresh.retain(|_, v| *v != uid);
                    self.deleted.push(uid);
                    (204, String::new())
                }
                Some(_) => (400, json!({ "code": "42501", "message": "reauth" }).to_string()),
                None => (401, json!({ "code": "PGRST301" }).to_string()),
            },
            _ => (404, json!({ "msg": "not found" }).to_string()),
        }
    }
}

impl Server {
    fn start(confirm_required: bool) -> Server {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let state = Arc::new(Mutex::new(Mock { confirm_required, expires_in: 3600, ..Default::default() }));
        let down = Arc::new(AtomicBool::new(false));
        let drop_conn = Arc::new(AtomicBool::new(false));
        let delay_ms = Arc::new(AtomicUsize::new(0));
        let calls = Arc::new(Mutex::new(Vec::new()));
        let (st, dn, dc, dl, cl) = (state.clone(), down.clone(), drop_conn.clone(), delay_ms.clone(), calls.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let (st, dn, dc, dl, cl) = (st.clone(), dn.clone(), dc.clone(), dl.clone(), cl.clone());
                std::thread::spawn(move || {
                    let Some((m, p, h, b)) = read_request(&mut stream) else { return };
                    cl.lock().unwrap().push(format!("{m} {p}"));
                    let d = dl.load(Ordering::SeqCst);
                    if d > 0 {
                        std::thread::sleep(std::time::Duration::from_millis(d as u64));
                    }
                    if dc.load(Ordering::SeqCst) {
                        // Queda de conexão no meio da autenticação: fecha sem responder.
                        let _ = stream.shutdown(std::net::Shutdown::Both);
                        return;
                    }
                    if dn.load(Ordering::SeqCst) {
                        respond(&mut stream, 503, "<html>Service Unavailable</html>");
                        return;
                    }
                    let (code, body) = st.lock().unwrap().handle(&m, &p, &h, &b);
                    respond(&mut stream, code, &body);
                });
            }
        });
        Server { url, state, down, drop_conn, delay_ms, calls }
    }
    fn config(&self) -> SupabaseConfig {
        super::config::validate(&self.url, "sb_publishable_teste", ConfigSource::File).unwrap()
    }
    fn calls(&self, prefix: &str) -> usize {
        self.calls.lock().unwrap().iter().filter(|c| c.starts_with(prefix)).count()
    }
    fn add_user(&self, email: &str, password: &str, confirmed: bool) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        let mut m = self.state.lock().unwrap();
        m.users.push(User { id: id.clone(), email: email.into(), password: password.into(), name: "Pessoa Teste".into(), confirmed });
        m.profiles.insert(id.clone(), "Pessoa Teste".into());
        id
    }
}

#[derive(Clone, Default)]
struct SharedVault(Arc<MemoryVault>);
impl SessionVault for SharedVault {
    fn load(&self) -> Result<Option<StoredSession>, String> {
        self.0.load()
    }
    fn save(&self, s: &StoredSession) -> Result<(), String> {
        self.0.save(s)
    }
    fn clear(&self) -> Result<(), String> {
        self.0.clear()
    }
    fn load_pending_revocations(&self) -> Result<Vec<StoredSession>, String> {
        self.0.load_pending_revocations()
    }
    fn save_pending_revocations(&self, list: &[StoredSession]) -> Result<(), String> {
        self.0.save_pending_revocations(list)
    }
}

fn tmp() -> PathBuf {
    let d = std::env::temp_dir().join(format!("atlas-acc-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// "Abre o Atlas": lê o registro do disco como na partida real.
fn boot(root: &Path, cfg: Option<SupabaseConfig>, vault: &SharedVault) -> AccountState {
    let (reg, warn) = Registry::load(root);
    AccountState::new(root.to_path_buf(), reg, warn, cfg, None, Box::new(vault.clone()), true)
}

fn run<F: std::future::Future>(f: F) -> F::Output {
    tauri::async_runtime::block_on(f)
}

#[test]
fn signup_with_email_confirmation_then_link_signs_in() {
    let srv = Server::start(true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    let r = run(st.sign_up("Ana Souza", "ana@exemplo.com", "senhaforte1")).unwrap();
    assert_eq!(r.outcome, "confirm_email");
    assert!(vault.load().unwrap().is_none(), "nada é guardado antes da confirmação");
    // Sem confirmar, o login é recusado com mensagem própria.
    let e = run(st.sign_in("ana@exemplo.com", "senhaforte1")).unwrap_err();
    assert_eq!(e.code, "email_not_confirmed");
    // Link padrão do e-mail colado no app.
    let id = srv.state.lock().unwrap().users[0].id.clone();
    let link = format!("{}/auth/v1/verify?token=sh-{id}&type=signup&redirect_to=http://localhost:3000", srv.url);
    let sw = run(st.confirm_email(Some(&link), None, None)).unwrap();
    assert!(sw.restart_required, "do modo local para a conta é preciso reiniciar");
    assert_eq!(vault.load().unwrap().unwrap().user_id, id);
    let reg = Registry::load(&root).0;
    assert_eq!(reg.startup_profile(), ProfileId::Account(id.clone()));
    assert_eq!(reg.accounts[&id].display_name.as_deref(), Some("Ana Souza"));
    // O mesmo link não vale duas vezes.
    let e = run(st.confirm_email(Some(&link), None, None)).unwrap_err();
    assert_eq!(e.code, "link_invalid");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn signup_validation_happens_before_any_network_call() {
    let srv = Server::start(true);
    let root = tmp();
    let st = boot(&root, Some(srv.config()), &SharedVault::default());
    for (n, e, p) in [("", "a@b.com", "senhaforte1"), ("Ana", "ana", "senhaforte1"), ("Ana", "a@b.com", "curta1"), ("Ana", "a@b.com", "semnumero")] {
        assert_eq!(run(st.sign_up(n, e, p)).unwrap_err().code, "invalid_input");
    }
    assert_eq!(srv.calls("POST /auth/v1/signup"), 0);
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn signup_with_existing_email_is_reported_in_both_server_modes() {
    for confirm in [true, false] {
        let srv = Server::start(confirm);
        srv.add_user("ja@exemplo.com", "senhaforte1", true);
        let root = tmp();
        let st = boot(&root, Some(srv.config()), &SharedVault::default());
        match run(st.sign_up("Ana", "ja@exemplo.com", "outrasenha1")) {
            // CDX-002: com confirmação obrigatória (produção), a resposta é igual à de um e-mail
            // novo — a tela não revela que o endereço tem conta. Sem confirmação, o próprio
            // servidor responde "já existe" (limitação do Supabase, documentada).
            Ok(r) => {
                assert!(confirm, "sem confirmação o servidor recusa");
                assert_eq!(r.outcome, "confirm_email");
            }
            Err(e) => {
                assert!(!confirm);
                assert_eq!(e.code, "user_already_exists");
            }
        }
        if confirm {
            let fresh = run(st.sign_up("Bia", "nova@exemplo.com", "outrasenha1")).unwrap();
            assert_eq!(fresh.outcome, "confirm_email", "endereço novo e existente: mesma resposta");
        }
        let _ = std::fs::remove_dir_all(root);
    }
}

#[test]
fn signup_without_confirmation_signs_in_directly() {
    let srv = Server::start(false);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    let r = run(st.sign_up("Bia", "bia@exemplo.com", "senhaforte1")).unwrap();
    assert_eq!(r.outcome, "signed_in");
    assert!(r.restart_required);
    assert!(vault.load().unwrap().is_some());
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn sign_in_valid_and_invalid_and_session_never_stores_the_password() {
    let srv = Server::start(true);
    let id = srv.add_user("cleo@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(run(st.sign_in("cleo@exemplo.com", "errada123")).unwrap_err().code, "invalid_credentials");
    assert_eq!(run(st.sign_in("ninguem@exemplo.com", "senhaforte1")).unwrap_err().code, "invalid_credentials");
    assert!(vault.load().unwrap().is_none());
    let sw = run(st.sign_in("  CLEO@exemplo.com ", "senhaforte1")).unwrap();
    assert!(sw.restart_required);
    let stored = vault.load().unwrap().unwrap();
    assert_eq!(stored.user_id, id);
    // Nada do que fica em disco contém a senha ou o token de acesso.
    let reg_raw = std::fs::read_to_string(root.join("profiles").join("registry.json")).unwrap();
    assert!(!reg_raw.contains("senhaforte1") && !reg_raw.contains("at-") && !reg_raw.contains("rt-"));
    assert!(!serde_json::to_string(&stored).unwrap().contains("senhaforte1"));
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn session_persists_across_restart_and_refresh_rotates_the_token() {
    let srv = Server::start(true);
    let id = srv.add_user("davi@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("davi@exemplo.com", "senhaforte1")).unwrap();
    let first_rt = vault.load().unwrap().unwrap().refresh_token;
    drop(st);
    // Reinício: abre direto no perfil da conta, ainda sem verificar o servidor.
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.active, ProfileId::Account(id.clone()));
    assert_eq!(st.status().session, "checking");
    let status = run(st.refresh(false));
    assert_eq!(status.session, "online");
    let second_rt = vault.load().unwrap().unwrap().refresh_token;
    assert_ne!(first_rt, second_rt, "o refresh token novo precisa ser guardado");
    assert!(!srv.state.lock().unwrap().refresh.contains_key(&first_rt), "o token antigo foi consumido");
    // Token perto de expirar: renova sozinho.
    srv.state.lock().unwrap().expires_in = 30;
    assert_eq!(run(st.refresh(true)).session, "online");
    let before = srv.calls("POST /auth/v1/token?grant_type=refresh_token");
    run(st.refresh(false));
    assert_eq!(srv.calls("POST /auth/v1/token?grant_type=refresh_token"), before + 1, "faltando menos de 2 min, renova");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn expired_session_keeps_local_access_and_asks_to_sign_in_again() {
    let srv = Server::start(true);
    let id = srv.add_user("eva@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("eva@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    srv.state.lock().unwrap().refresh.clear(); // sessão revogada no servidor
    let st = boot(&root, Some(srv.config()), &vault);
    let status = run(st.refresh(false));
    assert_eq!(status.session, "expired");
    assert_eq!(status.mode, "account", "os dados locais da conta continuam abertos");
    assert!(vault.load().unwrap().is_none(), "token inválido não fica no cofre");
    assert_eq!(Registry::load(&root).0.startup_profile(), ProfileId::Account(id.clone()));
    // Entrar de novo com a mesma conta não exige reiniciar.
    let sw = run(st.sign_in("eva@exemplo.com", "senhaforte1")).unwrap();
    assert!(!sw.restart_required);
    assert_eq!(st.status().session, "online");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn offline_and_server_down_never_sign_out_or_lose_the_session() {
    let srv = Server::start(true);
    let id = srv.add_user("fabi@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("fabi@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let stored = vault.load().unwrap().unwrap();

    // Queda de conexão (o servidor fecha sem responder).
    srv.drop_conn.store(true, Ordering::SeqCst);
    let st = boot(&root, Some(srv.config()), &vault);
    let status = run(st.refresh(false));
    assert_eq!(status.session, "offline");
    assert_eq!(status.mode, "account");
    assert_eq!(vault.load().unwrap().unwrap(), stored, "falha de rede não mexe no cofre");
    // Login exige internet.
    assert_eq!(run(st.sign_in("fabi@exemplo.com", "senhaforte1")).unwrap_err().code, "network");

    // Supabase fora do ar (503).
    srv.drop_conn.store(false, Ordering::SeqCst);
    srv.down.store(true, Ordering::SeqCst);
    let status = run(st.refresh(true));
    assert_eq!(status.session, "offline");
    assert_eq!(run(st.sign_in("fabi@exemplo.com", "senhaforte1")).unwrap_err().code, "server_unavailable");
    assert_eq!(Registry::load(&root).0.startup_profile(), ProfileId::Account(id));

    // Volta a conexão: online de novo, sem novo login.
    srv.down.store(false, Ordering::SeqCst);
    assert_eq!(run(st.refresh(true)).session, "online");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn unreachable_server_is_a_network_error() {
    let root = tmp();
    // Porta fechada: ninguém escuta.
    let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let cfg = super::config::validate(&format!("http://127.0.0.1:{port}"), "sb_publishable_teste", ConfigSource::File).unwrap();
    let st = boot(&root, Some(cfg), &SharedVault::default());
    assert_eq!(run(st.sign_in("x@exemplo.com", "senhaforte1")).unwrap_err().code, "network");
    assert_eq!(run(st.check_connection()).unwrap_err().code, "network");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn missing_configuration_keeps_local_mode_working() {
    let root = tmp();
    let st = boot(&root, None, &SharedVault::default());
    let s = st.status();
    assert!(!s.configured);
    assert!(!s.needs_welcome, "sem Supabase não há tela de boas-vindas");
    assert_eq!(s.mode, "local");
    assert_eq!(s.session, "none");
    assert_eq!(run(st.sign_in("a@exemplo.com", "senhaforte1")).unwrap_err().code, "not_configured");
    assert_eq!(run(st.refresh(false)).mode, "local");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn password_recovery_by_pasted_link_then_new_password_works() {
    let srv = Server::start(true);
    let id = srv.add_user("gabi@exemplo.com", "senhaantiga1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.request_password_reset("gabi@exemplo.com")).unwrap();
    // E-mail inexistente responde igual (não revela quem tem conta).
    run(st.request_password_reset("ninguem@exemplo.com")).unwrap();
    // Link de outro tipo é recusado.
    let wrong = format!("{}/auth/v1/verify?token=rh-{id}&type=signup", srv.url);
    assert!(run(st.verify_recovery(Some(&wrong), None, None)).is_err());
    let link = format!("{}/auth/v1/verify?token=rh-{id}&type=recovery&redirect_to=x", srv.url);
    let email = run(st.verify_recovery(Some(&link), None, None)).unwrap();
    assert_eq!(email, "gabi@exemplo.com");
    assert!(vault.load().unwrap().is_none(), "a sessão de recuperação não conecta a conta");
    assert_eq!(run(st.complete_password_reset("curta")).unwrap_err().code, "invalid_input");
    run(st.complete_password_reset("senhanova22")).unwrap();
    assert_eq!(run(st.sign_in("gabi@exemplo.com", "senhaantiga1")).unwrap_err().code, "invalid_credentials");
    run(st.sign_in("gabi@exemplo.com", "senhanova22")).unwrap();
    // Sem verificação ativa, a redefinição não roda.
    assert_eq!(run(st.complete_password_reset("outrasenha3")).unwrap_err().code, "link_invalid");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn recovery_link_after_browser_redirect_is_accepted() {
    let srv = Server::start(true);
    let id = srv.add_user("hana@exemplo.com", "senhaantiga1", true);
    let root = tmp();
    let st = boot(&root, Some(srv.config()), &SharedVault::default());
    let session = srv.state.lock().unwrap().session(&id, false);
    let at = session["access_token"].as_str().unwrap();
    let rt = session["refresh_token"].as_str().unwrap();
    let pasted = format!("http://localhost:3000/#access_token={at}&expires_in=3600&refresh_token={rt}&token_type=bearer&type=recovery");
    run(st.verify_recovery(Some(&pasted), None, None)).unwrap();
    run(st.complete_password_reset("senhanova22")).unwrap();
    // Token forjado é recusado pelo servidor.
    let forged = "http://localhost:3000/#access_token=falso&refresh_token=falso&type=recovery";
    assert_eq!(run(st.verify_recovery(Some(forged), None, None)).unwrap_err().code, "link_invalid");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn sign_out_clears_the_session_but_never_the_data() {
    let srv = Server::start(true);
    let id = srv.add_user("ivo@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("ivo@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    let dir = super::profiles::account_dir(&root, &id).unwrap();
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("atlas.db"), b"dados da conta").unwrap();
    run(st.refresh(false));
    let sw = run(st.sign_out()).unwrap();
    assert!(sw.restart_required);
    assert!(vault.load().unwrap().is_none());
    assert_eq!(srv.calls("POST /auth/v1/logout"), 1, "a sessão é revogada no servidor quando há internet");
    assert_eq!(Registry::load(&root).0.startup_profile(), ProfileId::Local);
    assert_eq!(std::fs::read(dir.join("atlas.db")).unwrap(), b"dados da conta");
    // Sair sem internet também funciona (localmente).
    run(st.sign_in("ivo@exemplo.com", "senhaforte1")).unwrap();
    srv.drop_conn.store(true, Ordering::SeqCst);
    run(st.sign_out()).unwrap();
    assert!(vault.load().unwrap().is_none());
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn switching_users_isolates_profiles() {
    let srv = Server::start(true);
    let a = srv.add_user("a@exemplo.com", "senhaforte1", true);
    let b = srv.add_user("b@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("a@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.active, ProfileId::Account(a.clone()));
    // Entrar com B direto: A perde o acesso local; reinício abre B.
    let sw = run(st.sign_in("b@exemplo.com", "senhaforte1")).unwrap();
    assert!(sw.restart_required);
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.active, ProfileId::Account(b.clone()));
    let reg = Registry::load(&root).0;
    assert!(!reg.accounts[&a].signed_in);
    // O cofre só tem a sessão de B; a renovação nunca usa a sessão de A para abrir B.
    assert_eq!(vault.load().unwrap().unwrap().user_id, b);
    // Cofre adulterado com a sessão de A enquanto B está ativo: recusado, nada misturado.
    let st_rt = srv.state.lock().unwrap().session(&a, true)["refresh_token"].as_str().unwrap().to_string();
    vault.save(&StoredSession { user_id: a.clone(), refresh_token: st_rt, saved_at: "x".into() }).unwrap();
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(run(st.refresh(false)).session, "expired");
    assert!(st.live_user().is_none());
    let dirs = super::profiles::other_profile_dirs(&root, &ProfileId::Account(b.clone()));
    assert!(!dirs.iter().any(|d| d.ends_with(&b)));
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn duplicate_requests_are_blocked_while_the_first_runs() {
    let srv = Server::start(true);
    srv.add_user("jo@exemplo.com", "senhaforte1", true);
    srv.delay_ms.store(400, Ordering::SeqCst);
    let root = tmp();
    let st = Arc::new(boot(&root, Some(srv.config()), &SharedVault::default()));
    let (s1, s2) = (st.clone(), st.clone());
    let (r1, r2) = run(async move {
        let a = tauri::async_runtime::spawn(async move { s1.sign_in("jo@exemplo.com", "senhaforte1").await });
        tokio_sleep(50).await;
        let b = tauri::async_runtime::spawn(async move { s2.sign_in("jo@exemplo.com", "senhaforte1").await });
        (a.await.unwrap(), b.await.unwrap())
    });
    assert!(r1.is_ok());
    assert_eq!(r2.unwrap_err().code, "busy");
    assert_eq!(srv.calls("POST /auth/v1/token?grant_type=password"), 1, "só uma solicitação chegou ao servidor");
    let _ = std::fs::remove_dir_all(root);
}

async fn tokio_sleep(ms: u64) {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(ms));
        let _ = tx.send(());
    });
    let _ = tauri::async_runtime::spawn_blocking(move || rx.recv()).await;
}

#[test]
fn name_password_and_rls_like_isolation_on_the_server() {
    let srv = Server::start(true);
    let a = srv.add_user("kai@exemplo.com", "senhaforte1", true);
    let b = srv.add_user("lia@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("kai@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(run(st.update_name("  Kai   Lima ")).unwrap(), "Kai Lima");
    assert_eq!(srv.state.lock().unwrap().profiles[&a], "Kai Lima");
    assert_eq!(srv.state.lock().unwrap().profiles[&b], "Pessoa Teste", "o nome de B não muda");
    // Acesso direto ao perfil de B com o token de A: o servidor não devolve nem altera nada.
    let client = super::client::AuthClient::new(srv.config()).unwrap();
    let s = run(client.sign_in_password("kai@exemplo.com", "senhaforte1")).unwrap();
    assert_eq!(run(client.get_profile_name(&s.access_token, &b)).unwrap(), None);
    assert!(run(client.update_profile_name(&s.access_token, &b, "invasor")).is_err());
    assert_eq!(srv.state.lock().unwrap().profiles[&b], "Pessoa Teste");
    // Troca de senha exige a senha atual.
    assert_eq!(run(st.change_password("errada000", "novasenha9")).unwrap_err().code, "invalid_credentials");
    assert_eq!(run(st.change_password("senhaforte1", "senhaforte1")).unwrap_err().code, "same_password");
    run(st.change_password("senhaforte1", "novasenha9")).unwrap();
    assert!(run(client.sign_in_password("kai@exemplo.com", "novasenha9")).is_ok());
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn account_deletion_requires_confirmation_and_password_and_keeps_local_files() {
    let srv = Server::start(true);
    let id = srv.add_user("mel@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("mel@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    let dir = super::profiles::account_dir(&root, &id).unwrap();
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("atlas.db"), b"x").unwrap();
    assert_eq!(run(st.delete_account("senhaforte1", "excluir", false)).unwrap_err().code, "invalid_input");
    assert_eq!(run(st.delete_account("errada000", "EXCLUIR", false)).unwrap_err().code, "invalid_credentials");
    assert!(srv.state.lock().unwrap().deleted.is_empty());
    // Token sem login recente com senha é recusado pelo servidor.
    let client = super::client::AuthClient::new(srv.config()).unwrap();
    let refreshed = run(client.refresh(&vault.load().unwrap().unwrap().refresh_token)).unwrap();
    assert_eq!(run(client.delete_account(&refreshed.access_token)).unwrap_err().code, "reauth_required");
    vault.save(&StoredSession { user_id: id.clone(), refresh_token: refreshed.refresh_token, saved_at: "x".into() }).unwrap();
    let sw = run(st.delete_account("senhaforte1", "EXCLUIR", false)).unwrap();
    assert!(sw.restart_required);
    assert_eq!(srv.state.lock().unwrap().deleted, vec![id.clone()]);
    assert!(vault.load().unwrap().is_none());
    let reg = Registry::load(&root).0;
    assert!(reg.accounts[&id].deleted_at.is_some());
    assert_eq!(reg.startup_profile(), ProfileId::Local);
    assert!(dir.join("atlas.db").exists(), "os dados deste PC não são apagados");
    assert_eq!(st.status().deleted_accounts.len(), 1);
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn keyring_failure_still_signs_in_but_reports_the_session_is_not_remembered() {
    let srv = Server::start(true);
    srv.add_user("nina@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    vault.0.fail_save.store(true, Ordering::SeqCst);
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("nina@exemplo.com", "senhaforte1")).unwrap();
    assert!(!st.status().session_persisted);
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn welcome_is_shown_once_and_only_when_accounts_exist() {
    let srv = Server::start(true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    assert!(st.status().needs_welcome);
    st.finish_welcome().unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert!(!st.status().needs_welcome);
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn test_channel_config_refuses_admin_keys_and_switching_while_signed_in() {
    let srv = Server::start(true);
    srv.add_user("olga@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let st = boot(&root, None, &SharedVault::default());
    if super::config::embedded().is_none() {
        assert_eq!(st.save_config(&srv.url, "sb_secret_x").unwrap_err().code, "invalid_input");
        st.save_config(&srv.url, "sb_publishable_teste").unwrap();
        assert!(st.status().configured);
        run(st.sign_in("olga@exemplo.com", "senhaforte1")).unwrap();
        assert!(st.save_config(&srv.url, "sb_publishable_teste").is_err());
        assert!(st.clear_config().is_err());
    }
    let _ = std::fs::remove_dir_all(root);
}

/// 0.6.0 — exercícios gerados a partir de vários conteúdos ficam no banco do perfil ativo:
/// a conta B (e o modo local) não veem os exercícios nem o desempenho da conta A.
#[test]
fn multi_content_exercises_are_isolated_between_accounts() {
    use crate::commands::{import_atlas_payload_on, AiImportDestination, AiImportPayload, SelectedContent};
    const A: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const B: &str = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let root = tmp();
    let open = |p: &ProfileId| {
        let dir = super::profiles::profile_dir(&root, p).unwrap();
        std::fs::create_dir_all(&dir).unwrap();
        let c = rusqlite::Connection::open(dir.join("atlas.db")).unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        crate::db::run_migrations(&c).unwrap();
        c
    };
    let seed = "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('co', 'Curso', '1', '1');
         INSERT INTO subjects (id, course_id, name, created_at, updated_at) VALUES ('s', 'co', 'Química', '1', '1');
         INSERT INTO contents (id, subject_id, title, position, created_at, updated_at)
           VALUES ('c1', 's', 'Ligações', 0, '1', '1'), ('c2', 's', 'Polaridade', 1, '1', '1');";
    let a = open(&ProfileId::Account(A.into()));
    let b = open(&ProfileId::Account(B.into()));
    let local = open(&ProfileId::Local);
    for c in [&a, &b, &local] {
        c.execute_batch(seed).unwrap();
    }
    let selection = vec![
        SelectedContent { reference: "sel-1".into(), content_id: "c1".into(), title: None },
        SelectedContent { reference: "sel-2".into(), content_id: "c2".into(), title: None },
    ];
    import_atlas_payload_on(
        &a,
        &AiImportPayload {
            source: "claude".into(),
            prompt_template: Some("exercises_only".into()),
            payload: json!({ "format": "atlas-ai-v1", "version": 1, "exercises": [
                { "title": "Misto", "stemMd": "?", "kind": "discursive", "contentRef": "sel-1", "contentRefs": ["sel-2"] } ] }),
            apply: true,
            destination: Some(AiImportDestination {
                course_id: Some("co".into()),
                subject_id: Some("s".into()),
                contents: Some(selection),
                ..Default::default()
            }),
            merge_mode: None,
        },
    )
    .unwrap();
    let count = |c: &rusqlite::Connection, sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
    assert_eq!(count(&a, "SELECT COUNT(*) FROM exercises"), 1);
    assert_eq!(count(&a, "SELECT COUNT(*) FROM material_links"), 1);
    for other in [&b, &local] {
        assert_eq!(count(other, "SELECT COUNT(*) FROM exercises"), 0);
        assert_eq!(count(other, "SELECT COUNT(*) FROM material_links"), 0);
        let perf = crate::commands::content_performance(other, Some("s"), None).unwrap();
        assert!(perf.iter().all(|p| p.exercises == 0));
    }
    drop((a, b, local));
    let _ = std::fs::remove_dir_all(root);
}

/// CDX-013: depois de adotar a conta B, o processo (ainda do perfil A) não faz nenhuma operação
/// online com sessão nenhuma até reiniciar — nem com a de A, nem com a de B.
#[test]
fn cdx013_adopted_account_waits_for_restart_before_any_online_call() {
    let srv = Server::start(true);
    let a = srv.add_user("a@exemplo.com", "senhaforte1", true);
    let b = srv.add_user("b@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("a@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(run(st.refresh(false)).session, "online");
    let sw = run(st.sign_in("b@exemplo.com", "senhaforte1")).unwrap();
    assert!(sw.restart_required);
    assert!(st.status().restart_pending);
    assert!(st.live_user().is_none(), "a sessão de B não fica em memória no processo de A");
    let e = run(st.update_name("Nome Trocado")).unwrap_err();
    assert_eq!(e.code, "restart_required");
    let profiles = srv.state.lock().unwrap().profiles.clone();
    assert_eq!(profiles[&a], "Pessoa Teste");
    assert_eq!(profiles[&b], "Pessoa Teste", "nada foi gravado na conta B pelo processo de A");
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.active, ProfileId::Account(b.clone()));
    assert!(!st.status().restart_pending);
    run(st.update_name("Bia")).unwrap();
    assert_eq!(srv.state.lock().unwrap().profiles[&b], "Bia");
    let _ = std::fs::remove_dir_all(root);
}

/// ATL-064: sair sem internet tira a sessão deste PC na hora e a revoga no servidor quando a
/// conexão volta — mesmo já no modo local. Sem repetir e sem perder a fila se a rede cair de novo.
#[test]
fn atl064_offline_sign_out_is_revoked_when_the_connection_returns() {
    let srv = Server::start(true);
    let id = srv.add_user("rui@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("rui@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.refresh(false));
    let rt_before = vault.load().unwrap().unwrap().refresh_token;
    srv.drop_conn.store(true, Ordering::SeqCst);
    run(st.sign_out()).unwrap();
    assert!(vault.load().unwrap().is_none(), "a sessão sai deste PC na hora");
    assert_eq!(vault.load_pending_revocations().unwrap().len(), 1);
    assert!(srv.state.lock().unwrap().refresh.contains_key(&rt_before), "ainda válida no servidor (sem rede)");
    drop(st);
    // Próxima abertura, modo local, ainda sem rede: a fila fica.
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.active, ProfileId::Local);
    assert_eq!(run(st.refresh(false)).pending_revocations, 1);
    // A conexão volta: a sessão é revogada no servidor (renovação + logout) e sai da fila.
    let logouts_before = srv.calls("POST /auth/v1/logout");
    srv.drop_conn.store(false, Ordering::SeqCst);
    let status = run(st.refresh(false));
    assert_eq!(status.pending_revocations, 0);
    assert_eq!(srv.calls("POST /auth/v1/logout"), logouts_before + 1, "logout enviado ao servidor");
    assert!(!srv.state.lock().unwrap().refresh.contains_key(&rt_before), "refresh token antigo não vale mais");
    // Nada é repetido nas próximas renovações.
    run(st.refresh(false));
    assert_eq!(srv.calls("POST /auth/v1/logout"), logouts_before + 1);
    let _ = id;
    let _ = std::fs::remove_dir_all(root);
}

/// ATL-064: partida offline (sem sessão em memória) e saída — a sessão guardada também entra na fila.
#[test]
fn atl064_sign_out_after_an_offline_start_queues_the_stored_session() {
    let srv = Server::start(true);
    srv.add_user("lia@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    run(st.sign_in("lia@exemplo.com", "senhaforte1")).unwrap();
    drop(st);
    srv.drop_conn.store(true, Ordering::SeqCst);
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(run(st.refresh(false)).session, "offline");
    run(st.sign_out()).unwrap();
    assert!(vault.load().unwrap().is_none());
    assert_eq!(vault.load_pending_revocations().unwrap().len(), 1);
    srv.drop_conn.store(false, Ordering::SeqCst);
    assert_eq!(run(st.refresh(false)).pending_revocations, 0);
    let _ = std::fs::remove_dir_all(root);
}

/// CDX-001/CUR-006: endereço com tokens no fragmento só vale com `type` igual ao da tela.
#[test]
fn cdx001_pasted_session_link_needs_the_declared_purpose() {
    let srv = Server::start(true);
    let id = srv.add_user("teo@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    let st = boot(&root, Some(srv.config()), &vault);
    let mk = |kind: &str| {
        let s = srv.state.lock().unwrap().session(&id, false);
        let (at, rt) = (s["access_token"].as_str().unwrap().to_string(), s["refresh_token"].as_str().unwrap().to_string());
        format!("http://localhost:3000/#access_token={at}&refresh_token={rt}&token_type=bearer{kind}")
    };
    for bad in [mk(""), mk("&type=signup"), mk("&type=magiclink")] {
        assert_eq!(run(st.verify_recovery(Some(&bad), None, None)).unwrap_err().code, "invalid_input", "{bad}");
    }
    assert_eq!(run(st.confirm_email(Some(&mk("")), None, None)).unwrap_err().code, "invalid_input");
    assert_eq!(run(st.confirm_email(Some(&mk("&type=recovery")), None, None)).unwrap_err().code, "invalid_input");
    assert!(vault.load().unwrap().is_none(), "nenhum link recusado conectou a conta");
    run(st.verify_recovery(Some(&mk("&type=recovery")), None, None)).unwrap();
    let _ = std::fs::remove_dir_all(root);
}

/// ATL-065: excluir a conta com "apagar deste computador" remove a pasta, as chaves do perfil e o
/// e-mail do registro na próxima partida; sem a opção, os dados ficam e podem ser apagados depois.
#[test]
fn atl065_deleted_account_local_data_is_erased_only_when_asked() {
    let srv = Server::start(true);
    let a = srv.add_user("ana@exemplo.com", "senhaforte1", true);
    let b = srv.add_user("bia@exemplo.com", "senhaforte1", true);
    let root = tmp();
    let vault = SharedVault::default();
    // Modo local com dados próprios: nunca pode ser tocado.
    std::fs::write(root.join("atlas.db"), b"dados locais").unwrap();
    for (email, id, erase) in [("ana@exemplo.com", &a, true), ("bia@exemplo.com", &b, false)] {
        let st = boot(&root, Some(srv.config()), &vault);
        run(st.sign_in(email, "senhaforte1")).unwrap();
        drop(st);
        let st = boot(&root, Some(srv.config()), &vault);
        let dir = super::profiles::account_dir(&root, id).unwrap();
        std::fs::create_dir_all(dir.join("library")).unwrap();
        std::fs::write(dir.join("atlas.db"), b"dados da conta").unwrap();
        std::fs::write(dir.join("library").join("x.pdf"), b"%PDF").unwrap();
        run(st.delete_account("senhaforte1", "EXCLUIR", erase)).unwrap();
        assert!(dir.join("atlas.db").exists(), "o banco aberto não é apagado no mesmo processo");
    }
    // Partida seguinte (o que `commands::init` faz antes de abrir o banco).
    let (mut reg, _) = Registry::load(&root);
    let pending = reg.pending_erasures();
    assert_eq!(pending, vec![a.clone()]);
    for id in pending {
        super::profiles::erase_account_dir(&root, &id).unwrap();
        reg.forget_account(&id);
    }
    reg.save(&root).unwrap();
    assert!(!super::profiles::account_dir(&root, &a).unwrap().exists(), "dados de A apagados");
    let raw = std::fs::read_to_string(root.join("profiles").join("registry.json")).unwrap();
    assert!(!raw.contains("ana@exemplo.com"), "o e-mail de A não fica no registro");
    assert_eq!(std::fs::read(root.join("atlas.db")).unwrap(), b"dados locais");
    // B ficou; apagar depois, no modo local, também funciona — e só para conta excluída.
    let st = boot(&root, Some(srv.config()), &vault);
    assert_eq!(st.status().deleted_accounts.len(), 1);
    let erased_keys = std::sync::Mutex::new(Vec::new());
    st.erase_deleted_account(&b, &|id| erased_keys.lock().unwrap().push(id.to_string())).unwrap();
    assert_eq!(erased_keys.lock().unwrap().as_slice(), std::slice::from_ref(&b));
    assert!(!super::profiles::account_dir(&root, &b).unwrap().exists());
    assert!(st.status().deleted_accounts.is_empty());
    let other = srv.add_user("caio@exemplo.com", "senhaforte1", true);
    assert!(st.erase_deleted_account(&other, &|_| {}).is_err(), "conta não excluída não é apagada");
    assert!(st.erase_deleted_account("../../etc", &|_| {}).is_err());
    assert_eq!(std::fs::read(root.join("atlas.db")).unwrap(), b"dados locais");
    let _ = std::fs::remove_dir_all(root);
}

