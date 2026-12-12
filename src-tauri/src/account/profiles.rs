//! Perfis de dados no mesmo computador (0.6.0).
//!
//! - **Perfil local** (sem conta) = a pasta de dados do canal, exatamente como antes da 0.6.0
//!   (`atlas.db`, `library/`, `backups/`). Atualizar o Atlas não move nem renomeia nada.
//! - **Perfil de conta** = `profiles/<uuid-da-conta>/`, com banco, biblioteca e backups próprios.
//!
//! O perfil é escolhido na partida e só muda reiniciando o aplicativo: a conexão SQLite, os
//! processos de PDF em segundo plano, os caches da interface, a memória da IATLAS e o escopo
//! `asset://` nunca carregam dados de dois perfis ao mesmo tempo.
//!
//! O perfil é uma camada **dentro** do canal (Stable/Test): `%APPDATA%\com.atlas.pls.test\profiles\…`
//! nunca se mistura com `%APPDATA%\com.atlas.pls\profiles\…`.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const PROFILES_DIR: &str = "profiles";
pub const REGISTRY_FILE: &str = "registry.json";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProfileId {
    Local,
    Account(String),
}

impl ProfileId {
    pub fn account_id(&self) -> Option<&str> {
        match self {
            ProfileId::Local => None,
            ProfileId::Account(id) => Some(id),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AccountEntry {
    pub email: String,
    pub display_name: Option<String>,
    pub email_confirmed: bool,
    /// Acesso local autorizado: só o logout (ou entrar com outra conta) tira.
    pub signed_in: bool,
    pub created_at: Option<String>,
    pub last_sign_in_at: Option<String>,
    pub last_verified_at: Option<String>,
    pub first_seen_at: Option<String>,
    pub deleted_at: Option<String>,
    /// ATL-065: conta excluída cujos dados deste PC serão apagados na próxima partida.
    pub erase_pending: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MigrationRecord {
    pub id: String,
    pub from: String,
    pub to: String,
    pub at: String,
    pub backup_path: String,
    pub total: i64,
    pub counts: BTreeMap<String, i64>,
    pub library_files: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Registry {
    pub schema: u32,
    pub welcome_done: bool,
    /// `None` = perfil local.
    pub active: Option<String>,
    pub accounts: BTreeMap<String, AccountEntry>,
    pub migrations: Vec<MigrationRecord>,
}

impl Default for Registry {
    fn default() -> Self {
        Self { schema: 1, welcome_done: false, active: None, accounts: BTreeMap::new(), migrations: Vec::new() }
    }
}

/// Só UUID canônico vira nome de pasta (nada de `..`, separadores ou nomes reservados).
pub fn canonical_account_id(id: &str) -> Result<String, String> {
    uuid::Uuid::parse_str(id.trim())
        .map(|u| u.hyphenated().to_string())
        .map_err(|_| "Identificador de conta inválido.".to_string())
}

pub fn profiles_root(root: &Path) -> PathBuf {
    root.join(PROFILES_DIR)
}

pub fn account_dir(root: &Path, id: &str) -> Result<PathBuf, String> {
    Ok(profiles_root(root).join(canonical_account_id(id)?))
}

pub fn profile_dir(root: &Path, p: &ProfileId) -> Result<PathBuf, String> {
    match p {
        ProfileId::Local => Ok(root.to_path_buf()),
        ProfileId::Account(id) => account_dir(root, id),
    }
}

fn registry_path(root: &Path) -> PathBuf {
    profiles_root(root).join(REGISTRY_FILE)
}

impl Registry {
    /// Lê o registro. Arquivo corrompido é guardado ao lado e o Atlas abre no perfil local
    /// (que é sempre a pasta original, então nenhum dado some).
    pub fn load(root: &Path) -> (Registry, Option<String>) {
        let path = registry_path(root);
        let raw = match std::fs::read_to_string(&path) {
            Ok(r) => r,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (Registry::default(), None),
            Err(e) => return (Registry::default(), Some(format!("Registro de perfis ilegível ({e}); abrindo o perfil local."))),
        };
        match serde_json::from_str::<Registry>(&raw) {
            Ok(mut r) => {
                r.accounts.retain(|id, _| canonical_account_id(id).as_deref() == Ok(id.as_str()));
                if let Some(a) = &r.active {
                    if canonical_account_id(a).as_deref() != Ok(a.as_str()) {
                        r.active = None;
                    }
                }
                (r, None)
            }
            Err(_) => {
                let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
                let aside = profiles_root(root).join(format!("registry.corrompido-{stamp}.json"));
                let _ = std::fs::rename(&path, &aside);
                (
                    Registry::default(),
                    Some("O registro de perfis estava corrompido; uma cópia foi guardada e o Atlas abriu no perfil local.".into()),
                )
            }
        }
    }

    /// Gravação atômica (arquivo temporário + rename).
    pub fn save(&self, root: &Path) -> Result<(), String> {
        let dir = profiles_root(root);
        std::fs::create_dir_all(&dir).map_err(|e| format!("Não foi possível criar a pasta de perfis: {e}"))?;
        let body = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = dir.join(format!("{REGISTRY_FILE}.tmp"));
        std::fs::write(&tmp, body).map_err(|e| format!("Não foi possível gravar o registro de perfis: {e}"))?;
        std::fs::rename(&tmp, registry_path(root)).map_err(|e| format!("Não foi possível gravar o registro de perfis: {e}"))
    }

    /// Perfil que abre na partida: a conta ativa só se ela continuar autorizada neste PC.
    pub fn startup_profile(&self) -> ProfileId {
        match &self.active {
            Some(id) => match self.accounts.get(id) {
                Some(a) if a.signed_in && a.deleted_at.is_none() => ProfileId::Account(id.clone()),
                _ => ProfileId::Local,
            },
            None => ProfileId::Local,
        }
    }

    /// Conecta uma conta. Só uma conta fica conectada por canal: as outras perdem o acesso local
    /// (os dados delas continuam no disco, à espera de um novo login).
    pub fn sign_in(&mut self, user_id: &str, email: &str, name: Option<&str>, confirmed: bool, created_at: Option<&str>, last_sign_in_at: Option<&str>) -> Result<(), String> {
        let id = canonical_account_id(user_id)?;
        for (other, entry) in self.accounts.iter_mut() {
            if *other != id {
                entry.signed_in = false;
            }
        }
        let now = chrono::Utc::now().to_rfc3339();
        let entry = self.accounts.entry(id.clone()).or_default();
        entry.email = email.to_string();
        if let Some(n) = name.filter(|n| !n.trim().is_empty()) {
            entry.display_name = Some(n.to_string());
        }
        entry.email_confirmed = confirmed;
        entry.signed_in = true;
        entry.deleted_at = None;
        entry.created_at = created_at.map(String::from).or(entry.created_at.take());
        entry.last_sign_in_at = last_sign_in_at.map(String::from).or(entry.last_sign_in_at.take());
        entry.last_verified_at = Some(now.clone());
        if entry.first_seen_at.is_none() {
            entry.first_seen_at = Some(now);
        }
        self.active = Some(id);
        self.welcome_done = true;
        Ok(())
    }

    pub fn sign_out(&mut self, user_id: &str) {
        if let Some(e) = self.accounts.get_mut(user_id) {
            e.signed_in = false;
        }
        if self.active.as_deref() == Some(user_id) {
            self.active = None;
        }
    }

    /// Remove todo vestígio local de uma conta (e-mail, nome, histórico de cópias).
    pub fn forget_account(&mut self, user_id: &str) {
        self.accounts.remove(user_id);
        self.migrations.retain(|m| m.to != user_id);
        if self.active.as_deref() == Some(user_id) {
            self.active = None;
        }
    }

    /// Contas excluídas com dados marcados para apagar.
    pub fn pending_erasures(&self) -> Vec<String> {
        self.accounts
            .iter()
            .filter(|(id, a)| a.deleted_at.is_some() && a.erase_pending && self.active.as_deref() != Some(id.as_str()))
            .map(|(id, _)| id.clone())
            .collect()
    }

    pub fn mark_deleted(&mut self, user_id: &str) {
        self.sign_out(user_id);
        if let Some(e) = self.accounts.get_mut(user_id) {
            e.deleted_at = Some(chrono::Utc::now().to_rfc3339());
        }
    }
}

/// Perfil ativo deste processo (gerenciado pelo Tauri desde o `setup`).
pub struct ProfileState {
    pub active: ProfileId,
    pub dir: PathBuf,
}

/// Pasta de dados do perfil ativo. Antes do `setup` (ou em ferramentas sem perfil) é a pasta do canal.
pub fn active_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(state) = app.try_state::<ProfileState>() {
        return Ok(state.dir.clone());
    }
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Não foi possível resolver o diretório de dados: {e}"))
}

/// Serviço do cofre das chaves de IA para o perfil. O perfil local mantém o nome histórico
/// (`com.atlas.pls.ai`): as chaves já salvas continuam valendo sem migração.
pub fn secrets_service_for(base: &str, active: &ProfileId) -> String {
    match active {
        ProfileId::Local => base.to_string(),
        ProfileId::Account(id) => format!("{base}.{id}"),
    }
}

/// Pastas de outros perfis (para negar o acesso via `asset://` neste processo).
pub fn other_profile_dirs(root: &Path, active: &ProfileId) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if !matches!(active, ProfileId::Local) {
        out.push(root.join("library"));
        out.push(root.join("backups"));
    }
    if let Ok(entries) = std::fs::read_dir(profiles_root(root)) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if canonical_account_id(&name).as_deref() == Ok(name.as_str()) && Some(name.as_str()) != active.account_id() {
                out.push(e.path());
            }
        }
    }
    out
}

/// ATL-065: apaga a pasta de dados de uma conta (banco, biblioteca, backups, cofre de reserva).
/// Só aceita UUID canônico, nunca segue links e confere que o alvo está dentro de `profiles/`.
/// Exclusão comum do sistema de arquivos: não há sobrescrita (em SSD ela não é garantida); a
/// proteção do disco é a criptografia do Windows (BitLocker/Criptografia de dispositivo).
pub fn erase_account_dir(root: &Path, id: &str) -> Result<(), String> {
    let dir = account_dir(root, id)?;
    let meta = match std::fs::symlink_metadata(&dir) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("Não foi possível acessar os dados da conta: {e}")),
    };
    if !meta.is_dir() || meta.file_type().is_symlink() {
        return Err("A pasta da conta não é uma pasta comum; nada foi apagado.".into());
    }
    let canon_root = profiles_root(root).canonicalize().map_err(|e| e.to_string())?;
    let canon = dir.canonicalize().map_err(|e| e.to_string())?;
    if canon.parent() != Some(canon_root.as_path()) {
        return Err("A pasta da conta está fora do lugar esperado; nada foi apagado.".into());
    }
    std::fs::remove_dir_all(&canon).map_err(|e| format!("Não foi possível apagar os dados da conta: {e}"))
}

/// Arquivos internos que nunca podem ser servidos à WebView (ATL-063), em qualquer perfil.
pub fn sensitive_files(root: &Path) -> Vec<PathBuf> {
    let mut out = vec![
        root.join("atlas.db"),
        root.join("atlas.db-wal"),
        root.join("atlas.db-shm"),
        profiles_root(root).join("registry.json"),
    ];
    if let Ok(entries) = std::fs::read_dir(profiles_root(root)) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if canonical_account_id(&name).as_deref() == Ok(name.as_str()) {
                for f in ["atlas.db", "atlas.db-wal", "atlas.db-shm"] {
                    out.push(e.path().join(f));
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-prof-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    const A: &str = "11111111-1111-4111-8111-111111111111";
    const B: &str = "22222222-2222-4222-8222-222222222222";

    #[test]
    fn ai_keys_are_per_profile_and_local_keeps_the_historical_service() {
        assert_eq!(secrets_service_for("com.atlas.pls.ai", &ProfileId::Local), "com.atlas.pls.ai");
        let a = secrets_service_for("com.atlas.pls.ai", &ProfileId::Account(A.into()));
        let b = secrets_service_for("com.atlas.pls.ai", &ProfileId::Account(B.into()));
        assert_ne!(a, b);
        assert_ne!(a, "com.atlas.pls.ai");
    }

    #[test]
    fn local_profile_is_the_original_folder() {
        let root = tmp();
        assert_eq!(profile_dir(&root, &ProfileId::Local).unwrap(), root);
        assert_eq!(profile_dir(&root, &ProfileId::Account(A.into())).unwrap(), root.join("profiles").join(A));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn account_dir_refuses_path_tricks() {
        let root = tmp();
        for bad in ["..", "../x", "a/b", "C:\\x", "", "con", "11111111-1111-4111-8111-111111111111/.."] {
            assert!(account_dir(&root, bad).is_err(), "{bad}");
        }
        // Maiúsculas são normalizadas (uma pasta por conta).
        assert_eq!(account_dir(&root, &A.to_uppercase()).unwrap(), account_dir(&root, A).unwrap());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn switching_users_revokes_local_access_of_the_previous_one() {
        let mut r = Registry::default();
        r.sign_in(A, "a@x.com", Some("Ana"), true, None, None).unwrap();
        assert_eq!(r.startup_profile(), ProfileId::Account(A.into()));
        r.sign_in(B, "b@x.com", None, true, None, None).unwrap();
        assert_eq!(r.startup_profile(), ProfileId::Account(B.into()));
        assert!(!r.accounts[A].signed_in, "A continuaria acessível sem senha");
        r.sign_out(B);
        assert_eq!(r.startup_profile(), ProfileId::Local);
        // Os registros (e os dados) continuam lá.
        assert!(r.accounts.contains_key(A) && r.accounts.contains_key(B));
    }

    #[test]
    fn deleted_or_signed_out_accounts_never_open_at_startup() {
        let mut r = Registry::default();
        r.sign_in(A, "a@x.com", None, true, None, None).unwrap();
        r.mark_deleted(A);
        assert_eq!(r.startup_profile(), ProfileId::Local);
        let r = Registry { active: Some(A.into()), ..Registry::default() }; // ativo sem autorização
        assert_eq!(r.startup_profile(), ProfileId::Local);
    }

    #[test]
    fn registry_roundtrip_and_corruption_falls_back_to_local() {
        let root = tmp();
        let mut r = Registry::default();
        r.sign_in(A, "a@x.com", Some("Ana"), true, None, None).unwrap();
        r.save(&root).unwrap();
        let (back, warn) = Registry::load(&root);
        assert!(warn.is_none());
        assert_eq!(back, r);
        std::fs::write(root.join("profiles").join(REGISTRY_FILE), "{quebrado").unwrap();
        let (back, warn) = Registry::load(&root);
        assert!(warn.is_some());
        assert_eq!(back.startup_profile(), ProfileId::Local);
        let aside = std::fs::read_dir(root.join("profiles")).unwrap().flatten()
            .any(|e| e.file_name().to_string_lossy().starts_with("registry.corrompido-"));
        assert!(aside, "o arquivo corrompido precisa ser preservado");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn tampered_registry_ids_are_dropped() {
        let root = tmp();
        std::fs::create_dir_all(root.join("profiles")).unwrap();
        std::fs::write(
            root.join("profiles").join(REGISTRY_FILE),
            r#"{"schema":1,"active":"../..","accounts":{"../..":{"email":"x","signedIn":true}}}"#,
        )
        .unwrap();
        let (r, _) = Registry::load(&root);
        assert!(r.accounts.is_empty());
        assert_eq!(r.startup_profile(), ProfileId::Local);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn other_profile_dirs_hide_everything_but_the_active_one() {
        let root = tmp();
        std::fs::create_dir_all(root.join("profiles").join(A)).unwrap();
        std::fs::create_dir_all(root.join("profiles").join(B)).unwrap();
        let others = other_profile_dirs(&root, &ProfileId::Account(A.into()));
        assert!(others.contains(&root.join("profiles").join(B)));
        assert!(others.contains(&root.join("library")));
        assert!(!others.contains(&root.join("profiles").join(A)));
        let local = other_profile_dirs(&root, &ProfileId::Local);
        assert!(local.contains(&root.join("profiles").join(A)) && local.contains(&root.join("profiles").join(B)));
        let _ = std::fs::remove_dir_all(root);
    }

    /// ATL-063: a WebView não recebe o plugin fs e o `asset://` não começa com `$APPDATA/**`
    /// (o perfil ativo libera só a própria biblioteca na partida).
    #[test]
    fn atl063_webview_has_no_fs_permission_and_no_static_asset_scope() {
        let caps: serde_json::Value = serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap();
        let perms: Vec<String> = caps["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p.as_str().map(String::from).unwrap_or_else(|| p["identifier"].as_str().unwrap_or("").to_string()))
            .collect();
        assert!(perms.iter().all(|p| !p.starts_with("fs:")), "{perms:?}");
        let conf: serde_json::Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let scope = &conf["app"]["security"]["assetProtocol"]["scope"];
        assert_eq!(scope.as_array().map(|a| a.len()), Some(0), "{scope}");
    }

    #[test]
    fn atl063_sensitive_files_cover_every_profile_database_and_the_registry() {
        let root = tmp();
        std::fs::create_dir_all(root.join("profiles").join(A)).unwrap();
        let files = sensitive_files(&root);
        assert!(files.contains(&root.join("atlas.db")));
        assert!(files.contains(&root.join("profiles").join("registry.json")));
        assert!(files.contains(&root.join("profiles").join(A).join("atlas.db")));
        let _ = std::fs::remove_dir_all(root);
    }
}
