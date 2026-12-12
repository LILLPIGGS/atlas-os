//! Cliente HTTP do Supabase Auth (GoTrue) e do PostgREST, só com a chave pública.
//!
//! Tudo roda no host Rust: os tokens nunca chegam ao JavaScript da interface. Nenhuma função
//! deste módulo registra tokens, senhas ou corpos de resposta em log.

use super::config::SupabaseConfig;
use super::error::{map_http_error, AccountError, Ctx};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AuthUser {
    pub id: String,
    pub email: String,
    pub email_confirmed: bool,
    pub display_name: Option<String>,
    pub created_at: Option<String>,
    pub last_sign_in_at: Option<String>,
}

#[derive(Clone, PartialEq, Eq)]
pub struct Session {
    pub access_token: String,
    pub refresh_token: String,
    /// Expiração do access token (segundos Unix).
    pub expires_at: i64,
    pub user: AuthUser,
}

impl std::fmt::Debug for Session {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Session")
            .field("access_token", &"<oculto>")
            .field("refresh_token", &"<oculto>")
            .field("expires_at", &self.expires_at)
            .field("user", &self.user.id)
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SignUpOutcome {
    /// Conta criada; o servidor enviou o e-mail de confirmação.
    ConfirmEmail(AuthUser),
    /// Confirmação de e-mail desativada no projeto: a sessão já veio na resposta.
    SignedIn(Session),
    /// O e-mail já tem conta (o Supabase devolve um usuário sem identidades).
    AlreadyExists,
}

/// O que confirma um e-mail ou uma redefinição de senha.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VerifyInput {
    /// Código numérico do e-mail (exige modelo de e-mail com `{{ .Token }}`).
    Code { email: String, code: String, kind: &'static str },
    /// `token_hash` tirado do link do e-mail.
    TokenHash { token_hash: String, kind: &'static str },
}

pub fn now_unix() -> i64 {
    chrono::Utc::now().timestamp()
}

pub fn parse_user(v: &Value) -> Option<AuthUser> {
    let id = v.get("id")?.as_str()?.to_string();
    let meta = v.get("user_metadata").cloned().unwrap_or(Value::Null);
    let name = ["display_name", "name", "full_name"]
        .iter()
        .find_map(|k| meta.get(*k).and_then(|x| x.as_str()).map(str::trim).filter(|s| !s.is_empty()))
        .map(String::from);
    let confirmed = ["email_confirmed_at", "confirmed_at"]
        .iter()
        .any(|k| v.get(*k).and_then(|x| x.as_str()).is_some_and(|s| !s.is_empty()));
    Some(AuthUser {
        id,
        email: v.get("email").and_then(|x| x.as_str()).unwrap_or("").to_string(),
        email_confirmed: confirmed,
        display_name: name,
        created_at: v.get("created_at").and_then(|x| x.as_str()).map(String::from),
        last_sign_in_at: v.get("last_sign_in_at").and_then(|x| x.as_str()).map(String::from),
    })
}

pub fn parse_session(v: &Value) -> Option<Session> {
    let access = v.get("access_token")?.as_str()?.to_string();
    let refresh = v.get("refresh_token")?.as_str()?.to_string();
    if access.is_empty() || refresh.is_empty() {
        return None;
    }
    let expires_at = v
        .get("expires_at")
        .and_then(|x| x.as_i64())
        .or_else(|| v.get("expires_in").and_then(|x| x.as_i64()).map(|s| now_unix() + s))
        .unwrap_or_else(|| now_unix() + 3600);
    let user = parse_user(v.get("user")?)?;
    Some(Session { access_token: access, refresh_token: refresh, expires_at, user })
}

/// Extrai o meio de confirmação de um link colado pelo usuário. Aceita:
/// - o link do e-mail (`…/auth/v1/verify?token=<hash>&type=recovery`) — host precisa ser o do projeto;
/// - um link de modelo próprio com `token_hash` e `type`;
/// - o endereço para onde o navegador foi depois de clicar (`#access_token=…&refresh_token=…`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PastedLink {
    TokenHash { token_hash: String, kind: String },
    Tokens { access_token: String, refresh_token: String, kind: String },
}

pub fn parse_pasted_link(raw: &str, project_host: &str) -> Result<PastedLink, AccountError> {
    let bad = || AccountError::invalid_input("Link não reconhecido. Copie o link inteiro do e-mail do Atlas e cole aqui.");
    let raw = raw.trim();
    if raw.is_empty() || raw.len() > 4096 {
        return Err(bad());
    }
    let url = reqwest::Url::parse(raw).map_err(|_| bad())?;
    let mut params: Vec<(String, String)> = url.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
    if let Some(frag) = url.fragment() {
        params.extend(
            reqwest::Url::parse(&format!("http://x/?{frag}"))
                .map_err(|_| bad())?
                .query_pairs()
                .map(|(k, v)| (k.into_owned(), v.into_owned())),
        );
    }
    let get = |k: &str| params.iter().find(|(pk, _)| pk == k).map(|(_, v)| v.clone()).filter(|v| !v.is_empty());
    if let Some(desc) = get("error_description").or_else(|| get("error_code")) {
        let lower = desc.to_lowercase();
        if lower.contains("expired") || lower.contains("invalid") {
            return Err(AccountError::new("link_invalid", "Este link expirou ou já foi usado. Peça um novo e-mail."));
        }
        return Err(bad());
    }
    let kind = get("type").unwrap_or_default();
    if let (Some(access), Some(refresh)) = (get("access_token"), get("refresh_token")) {
        return Ok(PastedLink::Tokens { access_token: access, refresh_token: refresh, kind });
    }
    let hash = get("token_hash").or_else(|| {
        // Link padrão do Supabase: só vale se apontar para o próprio projeto.
        let host = url.host_str().unwrap_or("").to_ascii_lowercase();
        if url.path().ends_with("/auth/v1/verify") && !project_host.is_empty() && host == project_host {
            get("token")
        } else {
            None
        }
    });
    match hash {
        Some(h) if !kind.is_empty() && h.len() <= 512 => Ok(PastedLink::TokenHash { token_hash: h, kind }),
        _ => Err(bad()),
    }
}

pub struct AuthClient {
    http: reqwest::Client,
    cfg: SupabaseConfig,
}

impl AuthClient {
    pub fn new(cfg: SupabaseConfig) -> Result<Self, AccountError> {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .user_agent(concat!("Atlas/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|_| AccountError::local("Não foi possível iniciar o cliente de rede."))?;
        Ok(Self { http, cfg })
    }

    pub fn config(&self) -> &SupabaseConfig {
        &self.cfg
    }

    fn base(&self, method: reqwest::Method, url: String, bearer: Option<&str>) -> reqwest::RequestBuilder {
        let req = self
            .http
            .request(method, url)
            .header("apikey", &self.cfg.anon_key)
            .header("Content-Type", "application/json");
        match bearer {
            Some(token) => req.bearer_auth(token),
            None => req,
        }
    }

    async fn send(&self, req: reqwest::RequestBuilder, ctx: Ctx) -> Result<Value, AccountError> {
        let resp = req.send().await.map_err(|e| {
            if e.is_timeout() || e.is_connect() || e.is_request() {
                AccountError::network()
            } else {
                AccountError::unavailable()
            }
        })?;
        let status = resp.status().as_u16();
        let body = resp.text().await.map_err(|_| AccountError::network())?;
        if (200..300).contains(&status) {
            if body.trim().is_empty() {
                return Ok(Value::Null);
            }
            return serde_json::from_str(&body).map_err(|_| AccountError::unavailable());
        }
        Err(map_http_error(status, &body, ctx))
    }

    pub async fn health(&self) -> Result<(), AccountError> {
        self.send(self.base(reqwest::Method::GET, self.cfg.auth_url("health"), None), Ctx::Public)
            .await
            .map(|_| ())
    }

    pub async fn sign_up(&self, email: &str, password: &str, name: &str) -> Result<SignUpOutcome, AccountError> {
        let body = json!({ "email": email, "password": password, "data": { "display_name": name } });
        let v = self
            .send(self.base(reqwest::Method::POST, self.cfg.auth_url("signup"), None).json(&body), Ctx::SignUp)
            .await?;
        if let Some(s) = parse_session(&v) {
            return Ok(SignUpOutcome::SignedIn(s));
        }
        // Resposta é o próprio usuário (versões novas) ou `{ user: … }`.
        let user_v = if v.get("id").is_some() { v.clone() } else { v.get("user").cloned().unwrap_or(Value::Null) };
        let user = parse_user(&user_v).ok_or_else(AccountError::unavailable)?;
        if user_v.get("identities").and_then(|i| i.as_array()).is_some_and(|a| a.is_empty()) {
            return Ok(SignUpOutcome::AlreadyExists);
        }
        Ok(SignUpOutcome::ConfirmEmail(user))
    }

    pub async fn sign_in_password(&self, email: &str, password: &str) -> Result<Session, AccountError> {
        let v = self
            .send(
                self.base(reqwest::Method::POST, self.cfg.auth_url("token?grant_type=password"), None)
                    .json(&json!({ "email": email, "password": password })),
                Ctx::SignIn,
            )
            .await?;
        parse_session(&v).ok_or_else(AccountError::unavailable)
    }

    pub async fn refresh(&self, refresh_token: &str) -> Result<Session, AccountError> {
        let v = self
            .send(
                self.base(reqwest::Method::POST, self.cfg.auth_url("token?grant_type=refresh_token"), None)
                    .json(&json!({ "refresh_token": refresh_token })),
                Ctx::Refresh,
            )
            .await?;
        parse_session(&v).ok_or_else(AccountError::unavailable)
    }

    pub async fn recover(&self, email: &str) -> Result<(), AccountError> {
        self.send(
            self.base(reqwest::Method::POST, self.cfg.auth_url("recover"), None).json(&json!({ "email": email })),
            Ctx::Public,
        )
        .await
        .map(|_| ())
    }

    pub async fn resend_signup(&self, email: &str) -> Result<(), AccountError> {
        self.send(
            self.base(reqwest::Method::POST, self.cfg.auth_url("resend"), None)
                .json(&json!({ "type": "signup", "email": email })),
            Ctx::Public,
        )
        .await
        .map(|_| ())
    }

    pub async fn verify(&self, input: &VerifyInput) -> Result<Session, AccountError> {
        let body = match input {
            VerifyInput::Code { email, code, kind } => json!({ "type": kind, "email": email, "token": code }),
            VerifyInput::TokenHash { token_hash, kind } => json!({ "type": kind, "token_hash": token_hash }),
        };
        let v = self
            .send(self.base(reqwest::Method::POST, self.cfg.auth_url("verify"), None).json(&body), Ctx::Verify)
            .await?;
        parse_session(&v).ok_or_else(|| {
            AccountError::new("link_invalid", "O servidor confirmou o código, mas não devolveu uma sessão. Entre com e-mail e senha.")
        })
    }

    pub async fn get_user(&self, access: &str) -> Result<AuthUser, AccountError> {
        let v = self
            .send(self.base(reqwest::Method::GET, self.cfg.auth_url("user"), Some(access)), Ctx::Authenticated)
            .await?;
        parse_user(&v).ok_or_else(AccountError::unavailable)
    }

    pub async fn update_user(&self, access: &str, body: Value) -> Result<AuthUser, AccountError> {
        let v = self
            .send(
                self.base(reqwest::Method::PUT, self.cfg.auth_url("user"), Some(access)).json(&body),
                Ctx::Authenticated,
            )
            .await?;
        parse_user(&v).ok_or_else(AccountError::unavailable)
    }

    /// Revoga a sessão no servidor (`scope=local`: só este dispositivo).
    pub async fn logout(&self, access: &str) -> Result<(), AccountError> {
        self.send(
            self.base(reqwest::Method::POST, self.cfg.auth_url("logout?scope=local"), Some(access)),
            Ctx::Authenticated,
        )
        .await
        .map(|_| ())
    }

    /// Nome no perfil público (`public.profiles`, protegido por RLS). `Ok(None)` = sem linha.
    pub async fn get_profile_name(&self, access: &str, user_id: &str) -> Result<Option<String>, AccountError> {
        let url = self.cfg.rest_url(&format!("profiles?select=display_name&id=eq.{}", uuid_param(user_id)?));
        let v = self.send(self.base(reqwest::Method::GET, url, Some(access)), Ctx::Authenticated).await?;
        Ok(v.as_array()
            .and_then(|a| a.first())
            .and_then(|row| row.get("display_name"))
            .and_then(|n| n.as_str())
            .map(String::from))
    }

    pub async fn update_profile_name(&self, access: &str, user_id: &str, name: &str) -> Result<(), AccountError> {
        let url = self.cfg.rest_url(&format!("profiles?id=eq.{}", uuid_param(user_id)?));
        let v = self
            .send(
                self.base(reqwest::Method::PATCH, url, Some(access))
                    .header("Prefer", "return=representation")
                    .json(&json!({ "display_name": name })),
                Ctx::Authenticated,
            )
            .await?;
        // RLS: zero linhas atualizadas significa que a linha não é deste usuário (ou não existe).
        if v.as_array().is_some_and(|a| a.is_empty()) {
            return Err(AccountError::new("server_not_ready", "O perfil desta conta não foi encontrado no servidor."));
        }
        Ok(())
    }

    /// Exclusão autorizada no servidor (função `delete_my_account`, exige login recente com senha).
    pub async fn delete_account(&self, access: &str) -> Result<(), AccountError> {
        self.send(
            self.base(reqwest::Method::POST, self.cfg.rest_url("rpc/delete_my_account"), Some(access))
                .json(&json!({ "confirmation": "EXCLUIR" })),
            Ctx::Authenticated,
        )
        .await
        .map(|_| ())
    }
}

/// O ID vai para a URL do PostgREST: só aceitamos UUID canônico (nada de operadores injetados).
fn uuid_param(id: &str) -> Result<String, AccountError> {
    uuid::Uuid::parse_str(id)
        .map(|u| u.hyphenated().to_string())
        .map_err(|_| AccountError::local("Identificador de conta inválido."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_session_and_user() {
        let v = json!({
            "access_token": "a", "refresh_token": "r", "expires_in": 3600, "token_type": "bearer",
            "user": { "id": "u1", "email": "x@y.com", "email_confirmed_at": "2026-01-01T00:00:00Z",
                      "user_metadata": { "display_name": " Ana " } }
        });
        let s = parse_session(&v).unwrap();
        assert_eq!(s.user.display_name.as_deref(), Some("Ana"));
        assert!(s.user.email_confirmed);
        assert!(s.expires_at > now_unix());
        assert!(!format!("{s:?}").contains("\"a\""));
        assert!(parse_session(&json!({ "user": {"id": "u"} })).is_none());
    }

    #[test]
    fn pasted_links_are_parsed_and_foreign_hosts_refused() {
        let host = "abcd.supabase.co";
        let l = parse_pasted_link("https://abcd.supabase.co/auth/v1/verify?token=pkce_123&type=recovery&redirect_to=http://localhost:3000", host).unwrap();
        assert_eq!(l, PastedLink::TokenHash { token_hash: "pkce_123".into(), kind: "recovery".into() });
        // Link de outro host com `token` não é aceito (só com `token_hash`, que é verificado no servidor).
        assert!(parse_pasted_link("https://evil.example/auth/v1/verify?token=x&type=recovery", host).is_err());
        let l = parse_pasted_link("https://site.example/confirm?token_hash=abc&type=signup", host).unwrap();
        assert_eq!(l, PastedLink::TokenHash { token_hash: "abc".into(), kind: "signup".into() });
        let l = parse_pasted_link("http://localhost:3000/#access_token=AT&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery", host).unwrap();
        assert_eq!(l, PastedLink::Tokens { access_token: "AT".into(), refresh_token: "RT".into(), kind: "recovery".into() });
        let e = parse_pasted_link("http://localhost:3000/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", host).unwrap_err();
        assert_eq!(e.code, "link_invalid");
        assert!(parse_pasted_link("não é link", host).is_err());
        assert!(parse_pasted_link("https://abcd.supabase.co/auth/v1/verify?token=x", host).is_err());
    }

    #[test]
    fn uuid_param_rejects_injection() {
        assert!(uuid_param("00000000-0000-0000-0000-000000000001").is_ok());
        assert!(uuid_param("x&or=(id.neq.0)").is_err());
    }
}
