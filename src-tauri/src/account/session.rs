//! Persistência da sessão: só o refresh token e o ID da conta, no cofre do sistema
//! (Gerenciador de Credenciais do Windows), num serviço próprio `<identificador>.auth` —
//! separado do cofre das chaves de IA. O access token fica só na memória do processo.
//! Senhas nunca são gravadas em lugar nenhum.

use serde::{Deserialize, Serialize};
#[cfg(test)]
use std::sync::Mutex;

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    pub user_id: String,
    pub refresh_token: String,
    pub saved_at: String,
}

impl std::fmt::Debug for StoredSession {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("StoredSession")
            .field("user_id", &self.user_id)
            .field("refresh_token", &"<oculto>")
            .field("saved_at", &self.saved_at)
            .finish()
    }
}

pub trait SessionVault: Send + Sync {
    fn load(&self) -> Result<Option<StoredSession>, String>;
    fn save(&self, s: &StoredSession) -> Result<(), String>;
    fn clear(&self) -> Result<(), String>;
    /// ATL-064: sessões encerradas sem internet que ainda precisam ser revogadas no servidor.
    /// Ficam no mesmo cofre do sistema, numa entrada própria, até a revogação dar certo.
    fn load_pending_revocations(&self) -> Result<Vec<StoredSession>, String>;
    fn save_pending_revocations(&self, list: &[StoredSession]) -> Result<(), String>;
}

/// Máximo de revogações pendentes guardadas (as mais antigas saem primeiro).
pub const MAX_PENDING_REVOCATIONS: usize = 8;

/// Serviço do keyring para a sessão. Stable: `com.atlas.pls.auth`; Test: `com.atlas.pls.test.auth`.
pub fn auth_service(identifier: &str) -> String {
    format!("{identifier}.auth")
}

const ACCOUNT: &str = "session";
const PENDING_ACCOUNT: &str = "revogacao-pendente";

pub struct KeyringVault {
    service: String,
}

impl KeyringVault {
    pub fn new(identifier: &str) -> Self {
        Self { service: auth_service(identifier) }
    }
}

impl SessionVault for KeyringVault {
    fn load(&self) -> Result<Option<StoredSession>, String> {
        let entry = keyring::Entry::new(&self.service, ACCOUNT).map_err(|_| "Cofre do sistema indisponível.".to_string())?;
        match entry.get_password() {
            Ok(raw) if !raw.is_empty() => Ok(serde_json::from_str(&raw).ok()),
            Ok(_) => Ok(None),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("Não foi possível ler a sessão no cofre do sistema.".into()),
        }
    }
    fn save(&self, s: &StoredSession) -> Result<(), String> {
        let raw = serde_json::to_string(s).map_err(|e| e.to_string())?;
        // ATL-071: só vale se outra entrada conseguir reler (o cofre de teste do keyring não persistia).
        crate::security::secrets::keyring_store(&self.service, ACCOUNT, &raw)
            .map_err(|_| "Não foi possível guardar a sessão no cofre do sistema.".to_string())
    }
    fn clear(&self) -> Result<(), String> {
        let entry = keyring::Entry::new(&self.service, ACCOUNT).map_err(|_| "Cofre do sistema indisponível.".to_string())?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("Não foi possível remover a sessão do cofre do sistema.".into()),
        }
    }
    fn load_pending_revocations(&self) -> Result<Vec<StoredSession>, String> {
        let entry =
            keyring::Entry::new(&self.service, PENDING_ACCOUNT).map_err(|_| "Cofre do sistema indisponível.".to_string())?;
        match entry.get_password() {
            Ok(raw) if !raw.is_empty() => Ok(serde_json::from_str(&raw).unwrap_or_default()),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(Vec::new()),
            Err(_) => Err("Não foi possível ler o cofre do sistema.".into()),
        }
    }
    fn save_pending_revocations(&self, list: &[StoredSession]) -> Result<(), String> {
        if list.is_empty() {
            crate::security::secrets::keyring_delete(&self.service, PENDING_ACCOUNT);
            return Ok(());
        }
        let raw = serde_json::to_string(list).map_err(|e| e.to_string())?;
        crate::security::secrets::keyring_store(&self.service, PENDING_ACCOUNT, &raw)
            .map_err(|_| "Não foi possível guardar a revogação pendente no cofre do sistema.".to_string())
    }
}

/// Cofre em memória (testes).
#[cfg(test)]
#[derive(Default)]
pub struct MemoryVault {
    inner: Mutex<Option<StoredSession>>,
    pending: Mutex<Vec<StoredSession>>,
    pub fail_save: std::sync::atomic::AtomicBool,
}

#[cfg(test)]
impl SessionVault for MemoryVault {
    fn load(&self) -> Result<Option<StoredSession>, String> {
        Ok(self.inner.lock().map_err(|e| e.to_string())?.clone())
    }
    fn save(&self, s: &StoredSession) -> Result<(), String> {
        if self.fail_save.load(std::sync::atomic::Ordering::SeqCst) {
            return Err("cofre indisponível (simulado)".into());
        }
        *self.inner.lock().map_err(|e| e.to_string())? = Some(s.clone());
        Ok(())
    }
    fn clear(&self) -> Result<(), String> {
        *self.inner.lock().map_err(|e| e.to_string())? = None;
        Ok(())
    }
    fn load_pending_revocations(&self) -> Result<Vec<StoredSession>, String> {
        Ok(self.pending.lock().map_err(|e| e.to_string())?.clone())
    }
    fn save_pending_revocations(&self, list: &[StoredSession]) -> Result<(), String> {
        *self.pending.lock().map_err(|e| e.to_string())? = list.to_vec();
        Ok(())
    }
}

/// Renovar quando faltar menos de 2 minutos para expirar.
pub fn needs_refresh(expires_at: i64, now: i64) -> bool {
    expires_at - now <= 120
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_service_is_separate_from_the_ai_vault() {
        assert_eq!(auth_service("com.atlas.pls"), "com.atlas.pls.auth");
        assert_eq!(auth_service("com.atlas.pls.test"), "com.atlas.pls.test.auth");
        assert_ne!(auth_service("com.atlas.pls"), crate::channel::STABLE_SECRETS_SERVICE);
    }

    #[test]
    fn debug_never_prints_the_refresh_token() {
        let s = StoredSession { user_id: "u".into(), refresh_token: "segredo".into(), saved_at: "t".into() };
        assert!(!format!("{s:?}").contains("segredo"));
    }

    /// ATL-071: a sessão gravada por um `KeyringVault` precisa ser lida por outro (= próxima abertura).
    #[cfg(windows)]
    #[test]
    fn atl071_keyring_vault_persists_between_instances() {
        let id = format!("com.atlas.pls.selftest.{}", uuid::Uuid::new_v4());
        let s = StoredSession { user_id: "u1".into(), refresh_token: "rt".into(), saved_at: "t".into() };
        let saved = KeyringVault::new(&id).save(&s);
        let loaded = KeyringVault::new(&id).load();
        let _ = KeyringVault::new(&id).clear();
        assert!(saved.is_ok(), "{saved:?}");
        assert_eq!(loaded.unwrap(), Some(s));
        assert_eq!(KeyringVault::new(&id).load().unwrap(), None);
    }

    #[test]
    fn refresh_window() {
        assert!(needs_refresh(1000, 1000));
        assert!(needs_refresh(1100, 1000));
        assert!(!needs_refresh(2000, 1000));
    }
}
