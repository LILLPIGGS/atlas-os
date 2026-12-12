//! Atlas 0.6.0 — Account & Authentication.
//!
//! Contas opcionais com Supabase Auth (plano gratuito). Arquitetura e decisões em
//! `docs/ACCOUNTS.md`; configuração do projeto em `docs/SUPABASE_SETUP.md`.
//!
//! Três estados de uso:
//! - **local**: sem conta (perfil local = pasta de dados original do canal);
//! - **conta, online**: sessão confirmada pelo servidor nesta execução;
//! - **conta, offline**: acesso local autorizado (a conta continua conectada neste PC), mas o
//!   servidor não foi alcançado. Falha de rede nunca desconecta nem apaga nada.
//!
//! Sessão recusada pelo servidor vira **expirada**: os dados locais continuam acessíveis e o
//! usuário é convidado a entrar de novo.

pub mod client;
pub mod commands;
pub mod config;
pub mod error;
pub mod migration;
pub mod profiles;
pub mod session;
pub mod validate;

#[cfg(test)]
mod flow_tests;

#[cfg(test)]
use client::AuthUser;
use client::{AuthClient, PastedLink, Session, SignUpOutcome, VerifyInput};
use config::{ConfigSource, SupabaseConfig};
use error::AccountError;
use profiles::{ProfileId, Registry};
use serde::Serialize;
use session::{SessionVault, StoredSession};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, PartialEq, Eq)]
enum Health {
    /// Modo local ou conta sem verificação ainda nesta execução.
    Unverified,
    Online(String),
    Offline(String),
    Expired,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub id: String,
    pub email: String,
    pub display_name: Option<String>,
    pub email_confirmed: bool,
    pub created_at: Option<String>,
    pub last_sign_in_at: Option<String>,
    pub last_verified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedAccountView {
    pub id: String,
    pub email: String,
    pub deleted_at: Option<String>,
    pub data_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStatus {
    pub configured: bool,
    pub config_source: Option<ConfigSource>,
    pub config_error: Option<String>,
    /// Só o Atlas Test aceita configurar um projeto pela interface.
    pub config_editable: bool,
    pub project_host: Option<String>,
    pub channel: &'static str,
    /// Perfil aberto neste processo.
    pub mode: &'static str,
    pub account: Option<AccountView>,
    /// `none` (local) · `checking` · `online` · `offline` · `expired`.
    pub session: &'static str,
    pub session_detail: Option<String>,
    pub session_persisted: bool,
    pub expires_at: Option<i64>,
    pub welcome_done: bool,
    pub needs_welcome: bool,
    pub profile_dir: String,
    pub registry_warning: Option<String>,
    pub deleted_accounts: Vec<DeletedAccountView>,
    /// CDX-013: outra conta já foi adotada nesta execução; só o reinício conclui a troca.
    pub restart_pending: bool,
    /// ATL-064: sessões encerradas sem internet ainda não revogadas no servidor.
    pub pending_revocations: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SwitchResult {
    /// O perfil aberto mudou: a interface grava o que estiver pendente e reinicia o Atlas.
    pub restart_required: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SignUpResult {
    /// `confirm_email` · `signed_in` · `already_exists`.
    pub outcome: &'static str,
    pub email: String,
    pub restart_required: bool,
}

pub struct AccountState {
    pub root: PathBuf,
    pub active: ProfileId,
    pub test_channel: bool,
    client: Mutex<Option<Arc<AuthClient>>>,
    config_error: Mutex<Option<String>>,
    vault: Box<dyn SessionVault>,
    registry: Mutex<Registry>,
    registry_warning: Option<String>,
    live: Mutex<Option<Session>>,
    recovery: Mutex<Option<Session>>,
    /// CDX-013: conta adotada que só abre depois do reinício. Enquanto houver, nenhuma operação
    /// online usa sessão nenhuma (o processo ainda é do perfil anterior).
    pending_switch: Mutex<Option<String>>,
    health: Mutex<Health>,
    persisted: AtomicBool,
    /// Serializa as chamadas de rede (uma renovação por vez, sem corrida entre login e renovação).
    ops: tauri::async_runtime::Mutex<()>,
    /// Bloqueia a mesma solicitação enquanto a anterior não termina (duplo clique, Enter repetido).
    inflight: Mutex<HashSet<&'static str>>,
    pub(crate) migrating: AtomicBool,
}

pub(crate) struct InflightGuard<'a> {
    set: &'a Mutex<HashSet<&'static str>>,
    key: &'static str,
}

impl Drop for InflightGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut s) = self.set.lock() {
            s.remove(self.key);
        }
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

impl AccountState {
    pub fn new(
        root: PathBuf,
        registry: Registry,
        registry_warning: Option<String>,
        config: Option<SupabaseConfig>,
        config_error: Option<String>,
        vault: Box<dyn SessionVault>,
        test_channel: bool,
    ) -> Self {
        let active = registry.startup_profile();
        let client = config.and_then(|c| AuthClient::new(c).ok()).map(Arc::new);
        Self {
            root,
            active,
            test_channel,
            client: Mutex::new(client),
            config_error: Mutex::new(config_error),
            vault,
            registry: Mutex::new(registry),
            registry_warning,
            live: Mutex::new(None),
            recovery: Mutex::new(None),
            pending_switch: Mutex::new(None),
            health: Mutex::new(Health::Unverified),
            persisted: AtomicBool::new(true),
            ops: tauri::async_runtime::Mutex::new(()),
            inflight: Mutex::new(HashSet::new()),
            migrating: AtomicBool::new(false),
        }
    }

    pub(crate) fn begin(&self, key: &'static str) -> Result<InflightGuard<'_>, AccountError> {
        let mut s = lock(&self.inflight);
        if !s.insert(key) {
            return Err(AccountError::busy());
        }
        Ok(InflightGuard { set: &self.inflight, key })
    }

    fn client(&self) -> Result<Arc<AuthClient>, AccountError> {
        lock(&self.client).clone().ok_or_else(AccountError::not_configured)
    }

    pub fn registry_snapshot(&self) -> Registry {
        lock(&self.registry).clone()
    }

    fn update_registry(&self, f: impl FnOnce(&mut Registry) -> Result<(), String>) -> Result<(), AccountError> {
        let mut reg = lock(&self.registry);
        let mut next = reg.clone();
        f(&mut next).map_err(AccountError::local)?;
        next.save(&self.root).map_err(AccountError::local)?;
        *reg = next;
        Ok(())
    }

    fn set_health(&self, h: Health) {
        *lock(&self.health) = h;
    }

    pub fn status(&self) -> AccountStatus {
        let reg = self.registry_snapshot();
        let client = lock(&self.client).clone();
        let configured = client.is_some();
        let account = self.active.account_id().and_then(|id| {
            reg.accounts.get(id).map(|a| AccountView {
                id: id.to_string(),
                email: a.email.clone(),
                display_name: a.display_name.clone(),
                email_confirmed: a.email_confirmed,
                created_at: a.created_at.clone(),
                last_sign_in_at: a.last_sign_in_at.clone(),
                last_verified_at: a.last_verified_at.clone(),
            })
        });
        let (session, detail) = match (&self.active, lock(&self.health).clone()) {
            (ProfileId::Local, _) => ("none", None),
            (_, Health::Unverified) => ("checking", None),
            (_, Health::Online(at)) => ("online", Some(at)),
            (_, Health::Offline(why)) => ("offline", Some(why)),
            (_, Health::Expired) => ("expired", None),
        };
        let expires_at = lock(&self.live).as_ref().map(|s| s.expires_at);
        let profile_dir = profiles::profile_dir(&self.root, &self.active).unwrap_or_else(|_| self.root.clone());
        let deleted_accounts = reg
            .accounts
            .iter()
            .filter(|(_, a)| a.deleted_at.is_some() && !a.erase_pending)
            .map(|(id, a)| DeletedAccountView {
                id: id.clone(),
                email: a.email.clone(),
                deleted_at: a.deleted_at.clone(),
                data_dir: profiles::account_dir(&self.root, id).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
            })
            .collect();
        AccountStatus {
            configured,
            config_source: client.as_ref().map(|c| c.config().source),
            config_error: lock(&self.config_error).clone(),
            config_editable: self.test_channel,
            project_host: client.as_ref().map(|c| c.config().host()),
            channel: crate::channel::CHANNEL,
            mode: if self.active == ProfileId::Local { "local" } else { "account" },
            account,
            session,
            session_detail: detail,
            session_persisted: self.persisted.load(Ordering::SeqCst),
            expires_at,
            welcome_done: reg.welcome_done,
            needs_welcome: configured && !reg.welcome_done && self.active == ProfileId::Local,
            profile_dir: profile_dir.to_string_lossy().into_owned(),
            registry_warning: self.registry_warning.clone(),
            deleted_accounts,
            restart_pending: lock(&self.pending_switch).is_some(),
            pending_revocations: self.vault.load_pending_revocations().map(|l| l.len()).unwrap_or(0),
        }
    }

    fn restart_required_error() -> AccountError {
        AccountError::new("restart_required", "Reinicie o Atlas para concluir a troca de conta.")
    }

    /// ATL-064: guarda uma sessão para revogar quando a conexão voltar.
    fn queue_revocation(&self, user_id: &str, refresh_token: &str) {
        let mut list = self.vault.load_pending_revocations().unwrap_or_default();
        list.retain(|s| s.refresh_token != refresh_token);
        list.push(StoredSession {
            user_id: user_id.to_string(),
            refresh_token: refresh_token.to_string(),
            saved_at: chrono::Utc::now().to_rfc3339(),
        });
        let excess = list.len().saturating_sub(session::MAX_PENDING_REVOCATIONS);
        list.drain(..excess);
        let _ = self.vault.save_pending_revocations(&list);
    }

    /// ATL-064: revoga no servidor as sessões encerradas sem internet. Cada uma é renovada (o
    /// servidor emite um access token) e encerrada com `logout`; token já recusado também sai da
    /// fila. Falha de rede mantém o item para a próxima tentativa. Requer `ops` já obtido.
    async fn flush_revocations(&self, client: &AuthClient) {
        let list = match self.vault.load_pending_revocations() {
            Ok(l) if !l.is_empty() => l,
            _ => return,
        };
        let mut keep = Vec::new();
        for item in list {
            match client.refresh(&item.refresh_token).await {
                Ok(s) => {
                    if client.logout(&s.access_token).await.is_err() {
                        keep.push(StoredSession { refresh_token: s.refresh_token, ..item });
                    }
                }
                Err(e) if e.code == "session_expired" => {}
                Err(_) => keep.push(item),
            }
        }
        let _ = self.vault.save_pending_revocations(&keep);
    }

    fn persist_session(&self, s: &Session) {
        let ok = self
            .vault
            .save(&StoredSession {
                user_id: s.user.id.clone(),
                refresh_token: s.refresh_token.clone(),
                saved_at: chrono::Utc::now().to_rfc3339(),
            })
            .is_ok();
        self.persisted.store(ok, Ordering::SeqCst);
    }

    /// Adota uma sessão nova: cofre, registro (conta conectada neste PC) e memória.
    async fn adopt(&self, client: &AuthClient, s: Session) -> Result<SwitchResult, AccountError> {
        let id = profiles::canonical_account_id(&s.user.id).map_err(AccountError::local)?;
        let name = match client.get_profile_name(&s.access_token, &id).await {
            Ok(Some(n)) if !n.trim().is_empty() => Some(n),
            _ => s.user.display_name.clone(),
        };
        // Outra conta conectada neste PC perde a sessão guardada (só uma por canal).
        let prev = lock(&self.live).clone();
        if let Some(prev) = prev {
            if prev.user.id != id {
                let _ = client.logout(&prev.access_token).await;
            }
        }
        self.persist_session(&s);
        let user = s.user.clone();
        if let Err(e) = self.update_registry(|r| {
            r.sign_in(&id, &user.email, name.as_deref(), user.email_confirmed, user.created_at.as_deref(), user.last_sign_in_at.as_deref())
        }) {
            let _ = self.vault.clear();
            return Err(e);
        }
        let switching = self.active != ProfileId::Account(id.clone());
        if switching {
            // CDX-013: o processo continua sendo do perfil anterior até reiniciar; a sessão nova
            // fica só no cofre e nenhuma operação online roda nesse intervalo.
            *lock(&self.live) = None;
            *lock(&self.pending_switch) = Some(id);
        } else {
            *lock(&self.pending_switch) = None;
            *lock(&self.live) = Some(s);
            self.set_health(Health::Online(chrono::Utc::now().to_rfc3339()));
        }
        Ok(SwitchResult { restart_required: switching })
    }

    pub async fn sign_up(&self, name: &str, email: &str, password: &str) -> Result<SignUpResult, AccountError> {
        let name = validate::name(name)?;
        let email = validate::email(email)?;
        validate::new_password(password)?;
        let _g = self.begin("sign_up")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        match client.sign_up(&email, password, &name).await? {
            // CDX-002: com confirmação de e-mail, a resposta é a mesma para endereço novo e já
            // cadastrado — a tela de cadastro não revela quem tem conta.
            SignUpOutcome::AlreadyExists => Ok(SignUpResult { outcome: "confirm_email", email, restart_required: false }),
            SignUpOutcome::ConfirmEmail(_) => Ok(SignUpResult { outcome: "confirm_email", email, restart_required: false }),
            SignUpOutcome::SignedIn(s) => {
                let r = self.adopt(&client, s).await?;
                Ok(SignUpResult { outcome: "signed_in", email, restart_required: r.restart_required })
            }
        }
    }

    pub async fn sign_in(&self, email: &str, password: &str) -> Result<SwitchResult, AccountError> {
        let email = validate::email(email)?;
        validate::password_present(password)?;
        let _g = self.begin("sign_in")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        let s = client.sign_in_password(&email, password).await?;
        self.adopt(&client, s).await
    }

    pub async fn resend_confirmation(&self, email: &str) -> Result<(), AccountError> {
        let email = validate::email(email)?;
        let _g = self.begin("resend")?;
        let client = self.client()?;
        client.resend_signup(&email).await
    }

    async fn verify_pasted(&self, client: &AuthClient, link: &str, expected: &[&'static str]) -> Result<Session, AccountError> {
        match client::parse_pasted_link(link, &client.config().host())? {
            PastedLink::TokenHash { token_hash, kind } => {
                let kind: &'static str = expected
                    .iter()
                    .find(|k| **k == kind)
                    .copied()
                    .ok_or_else(|| AccountError::invalid_input("Este link é de outro tipo de e-mail do Atlas."))?;
                client.verify(&VerifyInput::TokenHash { token_hash, kind }).await
            }
            PastedLink::Tokens { access_token, refresh_token, kind } => {
                // CDX-001/CUR-006: link com sessão só vale com o propósito declarado (`type`) e igual
                // ao desta tela; um endereço com tokens sem `type` não é um link de e-mail do Atlas.
                if kind.is_empty() || !expected.contains(&kind.as_str()) {
                    return Err(AccountError::invalid_input("Este link é de outro tipo de e-mail do Atlas."));
                }
                // O token só vale se o próprio servidor do projeto o reconhecer.
                let user = client.get_user(&access_token).await.map_err(|e| {
                    if e.code == "session_expired" {
                        AccountError::new("link_invalid", "Este link expirou ou já foi usado. Peça um novo e-mail.")
                    } else {
                        e
                    }
                })?;
                Ok(Session { access_token, refresh_token, expires_at: client::now_unix() + 300, user })
            }
        }
    }

    /// Confirmação de e-mail pelo link colado ou pelo código; entra na conta em seguida.
    pub async fn confirm_email(&self, link: Option<&str>, email: Option<&str>, code: Option<&str>) -> Result<SwitchResult, AccountError> {
        let _g = self.begin("confirm_email")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        let s = match (link.map(str::trim).filter(|l| !l.is_empty()), code) {
            (Some(l), _) => self.verify_pasted(&client, l, &["signup", "email", "magiclink", "invite"]).await?,
            (None, Some(c)) => {
                let email = validate::email(email.unwrap_or(""))?;
                let code = validate::code(c)?;
                client.verify(&VerifyInput::Code { email, code, kind: "signup" }).await?
            }
            _ => return Err(AccountError::invalid_input("Cole o link do e-mail ou digite o código.")),
        };
        self.adopt(&client, s).await
    }

    pub async fn request_password_reset(&self, email: &str) -> Result<(), AccountError> {
        let email = validate::email(email)?;
        let _g = self.begin("reset_request")?;
        let client = self.client()?;
        client.recover(&email).await
    }

    /// Valida o link/código de redefinição. A sessão de recuperação fica só na memória: não
    /// conecta a conta neste PC nem é gravada no cofre.
    pub async fn verify_recovery(&self, link: Option<&str>, email: Option<&str>, code: Option<&str>) -> Result<String, AccountError> {
        let _g = self.begin("reset_verify")?;
        let client = self.client()?;
        let s = match (link.map(str::trim).filter(|l| !l.is_empty()), code) {
            (Some(l), _) => self.verify_pasted(&client, l, &["recovery"]).await?,
            (None, Some(c)) => {
                let email = validate::email(email.unwrap_or(""))?;
                let code = validate::code(c)?;
                client.verify(&VerifyInput::Code { email, code, kind: "recovery" }).await?
            }
            _ => return Err(AccountError::invalid_input("Cole o link do e-mail ou digite o código.")),
        };
        let email = s.user.email.clone();
        *lock(&self.recovery) = Some(s);
        Ok(email)
    }

    pub async fn complete_password_reset(&self, new_password: &str) -> Result<(), AccountError> {
        validate::new_password(new_password)?;
        let _g = self.begin("reset_complete")?;
        let client = self.client()?;
        let recovery = lock(&self.recovery).clone();
        let s = recovery.ok_or_else(|| {
            AccountError::new("link_invalid", "Abra de novo o link de redefinição: a verificação anterior não está mais ativa.")
        })?;
        client.update_user(&s.access_token, serde_json::json!({ "password": new_password })).await?;
        let _ = client.logout(&s.access_token).await;
        *lock(&self.recovery) = None;
        Ok(())
    }

    /// Renova a sessão quando necessário (chamado na partida, por um temporizador e quando a
    /// conexão volta). Nunca desconecta por falha de rede.
    pub async fn refresh(&self, force: bool) -> AccountStatus {
        let client = self.client();
        if let Ok(c) = &client {
            let _ops = self.ops.lock().await;
            self.flush_revocations(c).await;
        }
        if self.active == ProfileId::Local {
            return self.status();
        }
        let Ok(client) = client else {
            self.set_health(Health::Offline("As contas não estão configuradas nesta instalação.".into()));
            return self.status();
        };
        let _ops = self.ops.lock().await;
        let _ = self.ensure_fresh(&client, force).await;
        self.status()
    }

    /// Garante um access token válido (renova se faltar pouco). Requer `ops` já obtido.
    async fn ensure_fresh(&self, client: &AuthClient, force: bool) -> Result<Session, AccountError> {
        let expected = self.active.account_id().ok_or_else(AccountError::not_signed_in)?.to_string();
        if lock(&self.pending_switch).is_some() {
            return Err(Self::restart_required_error());
        }
        let current = lock(&self.live).clone();
        if let Some(s) = current {
            // CDX-013: a sessão em memória só é reaproveitada se for da conta deste processo.
            if s.user.id != expected {
                *lock(&self.live) = None;
                return Err(Self::restart_required_error());
            }
            if !force && !session::needs_refresh(s.expires_at, client::now_unix()) {
                return Ok(s);
            }
        }
        let live_rt = lock(&self.live).as_ref().map(|s| s.refresh_token.clone());
        let refresh_token = match live_rt {
            Some(rt) => rt,
            None => match self.vault.load() {
                Ok(Some(stored)) if stored.user_id == expected => stored.refresh_token,
                Ok(_) => {
                    self.set_health(Health::Expired);
                    return Err(AccountError::session_expired());
                }
                Err(e) => {
                    self.set_health(Health::Offline(e.clone()));
                    return Err(AccountError::local(e));
                }
            },
        };
        match client.refresh(&refresh_token).await {
            Ok(s) if s.user.id == expected => {
                self.persist_session(&s);
                let user = s.user.clone();
                let _ = self.update_registry(|r| {
                    if let Some(a) = r.accounts.get_mut(&expected) {
                        a.email = user.email.clone();
                        a.email_confirmed = user.email_confirmed;
                        a.last_verified_at = Some(chrono::Utc::now().to_rfc3339());
                    }
                    Ok(())
                });
                *lock(&self.live) = Some(s.clone());
                self.set_health(Health::Online(chrono::Utc::now().to_rfc3339()));
                Ok(s)
            }
            Ok(_) => {
                // Sessão de outra conta no cofre: descartada, nada é misturado.
                let _ = self.vault.clear();
                *lock(&self.live) = None;
                self.set_health(Health::Expired);
                Err(AccountError::session_expired())
            }
            Err(e) if e.code == "session_expired" => {
                let _ = self.vault.clear();
                *lock(&self.live) = None;
                self.set_health(Health::Expired);
                Err(e)
            }
            Err(e) => {
                self.set_health(Health::Offline(e.message.clone()));
                Err(e)
            }
        }
    }

    fn active_email(&self) -> Result<String, AccountError> {
        let id = self.active.account_id().ok_or_else(AccountError::not_signed_in)?;
        self.registry_snapshot()
            .accounts
            .get(id)
            .map(|a| a.email.clone())
            .filter(|e| !e.is_empty())
            .ok_or_else(AccountError::not_signed_in)
    }

    pub async fn sign_out(&self) -> Result<SwitchResult, AccountError> {
        let _g = self.begin("sign_out")?;
        let _ops = self.ops.lock().await;
        let live = lock(&self.live).take();
        let stored = self.vault.load().ok().flatten();
        // Sessão a encerrar: a da memória ou, sem ela (partida offline), a guardada no cofre.
        let target = live
            .as_ref()
            .map(|s| (s.user.id.clone(), s.refresh_token.clone(), Some(s.access_token.clone())))
            .or_else(|| stored.as_ref().map(|s| (s.user_id.clone(), s.refresh_token.clone(), None)));
        if let Some((user_id, refresh_token, access)) = target {
            let revoked = match self.client() {
                Ok(client) => match access {
                    Some(at) => client.logout(&at).await.is_ok(),
                    None => match client.refresh(&refresh_token).await {
                        Ok(s) => client.logout(&s.access_token).await.is_ok(),
                        Err(e) => e.code == "session_expired",
                    },
                },
                Err(_) => false,
            };
            // ATL-064: sem internet, a sessão sai deste PC agora e é revogada no servidor quando a
            // conexão voltar (próxima renovação, inclusive no modo local).
            if !revoked {
                self.queue_revocation(&user_id, &refresh_token);
            }
        }
        let _ = self.vault.clear();
        *lock(&self.pending_switch) = None;
        *lock(&self.recovery) = None;
        let ids: Vec<String> = {
            let reg = self.registry_snapshot();
            reg.accounts.iter().filter(|(_, a)| a.signed_in).map(|(id, _)| id.clone()).collect()
        };
        self.update_registry(|r| {
            for id in &ids {
                r.sign_out(id);
            }
            r.active = None;
            Ok(())
        })?;
        self.set_health(Health::Unverified);
        Ok(SwitchResult { restart_required: self.active != ProfileId::Local })
    }

    pub async fn update_name(&self, name: &str) -> Result<String, AccountError> {
        let name = validate::name(name)?;
        let _g = self.begin("update_name")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        let s = self.ensure_fresh(&client, false).await?;
        match client.update_profile_name(&s.access_token, &s.user.id, &name).await {
            Ok(()) => {}
            Err(e) if e.code == "server_not_ready" => {}
            Err(e) => return Err(e),
        }
        let _ = client.update_user(&s.access_token, serde_json::json!({ "data": { "display_name": name } })).await;
        let id = s.user.id.clone();
        self.update_registry(|r| {
            if let Some(a) = r.accounts.get_mut(&id) {
                a.display_name = Some(name.clone());
            }
            Ok(())
        })?;
        Ok(name)
    }

    /// Confirma a senha atual com um login novo (também satisfaz a exigência de login recente
    /// do servidor) e devolve a sessão nova, já guardada.
    async fn reauthenticate(&self, client: &AuthClient, password: &str) -> Result<Session, AccountError> {
        validate::password_present(password)?;
        let email = self.active_email()?;
        let s = client.sign_in_password(&email, password).await.map_err(|e| {
            if e.code == "invalid_credentials" {
                AccountError::new("invalid_credentials", "Senha atual incorreta.")
            } else {
                e
            }
        })?;
        if Some(s.user.id.as_str()) != self.active.account_id() {
            return Err(AccountError::local("A senha confirmada é de outra conta."));
        }
        self.persist_session(&s);
        *lock(&self.live) = Some(s.clone());
        self.set_health(Health::Online(chrono::Utc::now().to_rfc3339()));
        Ok(s)
    }

    pub async fn change_password(&self, current: &str, new_password: &str) -> Result<(), AccountError> {
        validate::new_password(new_password)?;
        if current == new_password {
            return Err(AccountError::new("same_password", "A nova senha precisa ser diferente da atual."));
        }
        let _g = self.begin("change_password")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        let s = self.reauthenticate(&client, current).await?;
        client.update_user(&s.access_token, serde_json::json!({ "password": new_password })).await?;
        Ok(())
    }

    /// Exclui a conta no servidor (RPC `delete_my_account`, que exige login com senha nos
    /// últimos minutos). Os dados deste PC **não** são apagados: a pasta do perfil continua no disco.
    pub async fn delete_account(&self, password: &str, confirmation: &str, erase_local: bool) -> Result<SwitchResult, AccountError> {
        if confirmation.trim() != "EXCLUIR" {
            return Err(AccountError::invalid_input("Digite EXCLUIR para confirmar."));
        }
        let _g = self.begin("delete_account")?;
        let client = self.client()?;
        let _ops = self.ops.lock().await;
        let s = self.reauthenticate(&client, password).await?;
        client.delete_account(&s.access_token).await?;
        let _ = self.vault.clear();
        *lock(&self.live) = None;
        let id = s.user.id.clone();
        self.update_registry(|r| {
            r.mark_deleted(&id);
            // ATL-065: os dados deste PC são apagados na próxima partida (o banco desta conta
            // está aberto neste processo), antes de qualquer perfil abrir.
            if erase_local {
                if let Some(a) = r.accounts.get_mut(&id) {
                    a.erase_pending = true;
                }
            }
            Ok(())
        })?;
        self.set_health(Health::Unverified);
        Ok(SwitchResult { restart_required: self.active != ProfileId::Local })
    }

    /// ATL-065: apaga agora os dados deste PC de uma conta já excluída (modo local, pasta fechada).
    pub fn erase_deleted_account(&self, id: &str, erase_keys: &dyn Fn(&str)) -> Result<(), AccountError> {
        let id = profiles::canonical_account_id(id).map_err(AccountError::invalid_input)?;
        if self.active.account_id() == Some(id.as_str()) {
            return Err(AccountError::local("Esta conta está aberta; os dados dela são apagados depois do reinício."));
        }
        let reg = self.registry_snapshot();
        match reg.accounts.get(&id) {
            Some(a) if a.deleted_at.is_some() => {}
            _ => return Err(AccountError::local("Só os dados de uma conta já excluída podem ser apagados aqui.")),
        }
        profiles::erase_account_dir(&self.root, &id).map_err(AccountError::local)?;
        erase_keys(&id);
        self.update_registry(|r| {
            r.forget_account(&id);
            Ok(())
        })
    }

    pub async fn check_connection(&self) -> Result<(), AccountError> {
        let client = self.client()?;
        client.health().await
    }

    pub fn finish_welcome(&self) -> Result<(), AccountError> {
        self.update_registry(|r| {
            r.welcome_done = true;
            Ok(())
        })
    }

    fn any_signed_in(&self) -> bool {
        self.registry_snapshot().accounts.values().any(|a| a.signed_in)
    }

    /// Atlas Test: grava a configuração do projeto de desenvolvimento.
    pub fn save_config(&self, url: &str, key: &str) -> Result<(), AccountError> {
        if !self.test_channel {
            return Err(AccountError::local("Esta instalação usa a configuração de produção embutida."));
        }
        if config::embedded().is_some() {
            return Err(AccountError::local("Esta build já tem uma configuração embutida."));
        }
        if self.any_signed_in() {
            return Err(AccountError::local("Saia da conta antes de trocar o projeto Supabase."));
        }
        let cfg = config::validate(url, key, ConfigSource::File).map_err(AccountError::invalid_input)?;
        config::write_file(&self.root, &cfg).map_err(AccountError::local)?;
        *lock(&self.client) = Some(Arc::new(AuthClient::new(cfg)?));
        *lock(&self.config_error) = None;
        Ok(())
    }

    pub fn clear_config(&self) -> Result<(), AccountError> {
        if !self.test_channel {
            return Err(AccountError::local("Esta instalação usa a configuração de produção embutida."));
        }
        if self.any_signed_in() {
            return Err(AccountError::local("Saia da conta antes de remover a configuração."));
        }
        config::remove_file(&self.root).map_err(AccountError::local)?;
        if config::embedded().is_none() {
            *lock(&self.client) = None;
        }
        *lock(&self.config_error) = None;
        Ok(())
    }

    pub fn record_migration(&self, record: profiles::MigrationRecord) -> Result<(), AccountError> {
        self.update_registry(|r| {
            r.migrations.push(record);
            Ok(())
        })
    }

    #[cfg(test)]
    pub(crate) fn live_user(&self) -> Option<AuthUser> {
        lock(&self.live).as_ref().map(|s| s.user.clone())
    }
}
