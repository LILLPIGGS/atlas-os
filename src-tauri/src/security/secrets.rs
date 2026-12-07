//! Armazenamento seguro de chaves de API.
//! Preferência: keyring do SO (Credential Manager / Keychain / Secret Service).
//! Fallback: arquivo AES-256-GCM em app_data/secure/ (per-instalação).

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use keyring::Entry;
use rand::RngCore;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

pub const OPENAI_ACCOUNT: &str = "openai.api_key";
pub const ANTHROPIC_ACCOUNT: &str = "anthropic.api_key";

fn secure_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("secure");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn master_key_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(secure_dir(app)?.join("master.key"))
}

fn vault_path(app: &AppHandle, account: &str) -> Result<PathBuf, String> {
    let safe = account.replace('.', "_");
    Ok(secure_dir(app)?.join(format!("{safe}.bin")))
}

fn load_or_create_master(app: &AppHandle) -> Result<[u8; 32], String> {
    let path = master_key_path(app)?;
    if path.exists() {
        let bytes = fs::read(&path).map_err(|e| e.to_string())?;
        if bytes.len() != 32 {
            return Err("Arquivo de chave mestra corrompido.".into());
        }
        let mut out = [0u8; 32];
        out.copy_from_slice(&bytes);
        return Ok(out);
    }
    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    fs::write(&path, key).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(key)
}

fn file_set(app: &AppHandle, account: &str, value: &str) -> Result<(), String> {
    if value.is_empty() {
        let p = vault_path(app, account)?;
        let _ = fs::remove_file(p);
        return Ok(());
    }
    let master = load_or_create_master(app)?;
    let key = Key::<Aes256Gcm>::from_slice(&master);
    let cipher = Aes256Gcm::new(key);
    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, value.as_bytes())
        .map_err(|_| "Falha ao cifrar credencial.".to_string())?;
    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    let path = vault_path(app, account)?;
    fs::write(&path, out).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

fn file_get(app: &AppHandle, account: &str) -> Result<Option<String>, String> {
    let path = vault_path(app, account)?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.len() < 13 {
        return Ok(None);
    }
    let master = load_or_create_master(app)?;
    let key = Key::<Aes256Gcm>::from_slice(&master);
    let cipher = Aes256Gcm::new(key);
    let nonce = Nonce::from_slice(&bytes[..12]);
    let plain = cipher
        .decrypt(nonce, &bytes[12..])
        .map_err(|_| "Falha ao decifrar credencial (cofre local).".to_string())?;
    String::from_utf8(plain)
        .map(Some)
        .map_err(|_| "Credencial corrompida.".into())
}

/// Serviço do cofre do SO para esta instalação (0.5.3). Derivado do identificador do app,
/// para que o Atlas Test (`com.atlas.pls.test`) nunca leia nem sobrescreva as chaves do
/// Atlas Stable. Para o Stable o valor é exatamente o histórico `com.atlas.pls.ai`.
fn service(app: &AppHandle) -> String {
    crate::channel::secrets_service(&app.config().identifier)
}

pub fn set_secret(app: &AppHandle, account: &str, value: &str) -> Result<(), String> {
    // Sempre limpar fallback ao gravar no keyring com sucesso
    let entry = Entry::new(&service(app), account).map_err(|e| e.to_string())?;
    if value.is_empty() {
        let _ = entry.delete_credential();
        let _ = file_set(app, account, "");
        return Ok(());
    }
    match entry.set_password(value) {
        Ok(()) => {
            let _ = file_set(app, account, ""); // remove plaintext/fallback antigo
            Ok(())
        }
        Err(_) => {
            // Fallback cifrado por instalação
            file_set(app, account, value)
        }
    }
}

pub fn get_secret(app: &AppHandle, account: &str) -> Result<Option<String>, String> {
    if let Ok(entry) = Entry::new(&service(app), account) {
        match entry.get_password() {
            Ok(v) if !v.is_empty() => return Ok(Some(v)),
            Ok(_) => {}
            Err(_) => {}
        }
    }
    file_get(app, account)
}

pub fn has_secret(app: &AppHandle, account: &str) -> bool {
    matches!(get_secret(app, account), Ok(Some(v)) if !v.is_empty())
}

/// Migra chaves em texto puro da tabela settings para o cofre e apaga o valor do SQLite.
pub fn migrate_plaintext_from_db(app: &AppHandle, conn: &rusqlite::Connection) -> Result<(), String> {
    let pairs = [
        ("ai.openai.api_key", OPENAI_ACCOUNT),
        ("ai.anthropic.api_key", ANTHROPIC_ACCOUNT),
    ];
    for (setting_key, account) in pairs {
        let existing: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                rusqlite::params![setting_key],
                |r| r.get(0),
            )
            .ok();
        if let Some(val) = existing {
            if !val.is_empty() && val != "••••••••" {
                // Só migra se o cofre ainda não tiver valor
                if !has_secret(app, account) {
                    set_secret(app, account, &val)?;
                }
            }
            conn.execute(
                "DELETE FROM settings WHERE key = ?1",
                rusqlite::params![setting_key],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

