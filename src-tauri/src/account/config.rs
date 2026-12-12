//! Configuração do Supabase (0.6.0).
//!
//! Só dois valores são necessários: a URL do projeto e a chave **pública** (anon / publishable).
//! Origens, na ordem:
//! 1. embutida na compilação (`ATLAS_SUPABASE_URL` e `ATLAS_SUPABASE_PUBLISHABLE_KEY`) — produção;
//! 2. somente no Atlas Test: `auth/supabase.json` na pasta de dados do canal, salvo pela tela de
//!    Minha conta (projeto de desenvolvimento).
//!
//! Sem configuração válida o Atlas funciona normalmente no modo local. Chaves administrativas
//! (`service_role`, `sb_secret_…`) são recusadas: nunca podem existir num aplicativo cliente.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConfigSource {
    Embedded,
    File,
}

#[derive(Clone, PartialEq, Eq)]
pub struct SupabaseConfig {
    /// URL base sem barra final (ex.: `https://abcd.supabase.co`).
    pub url: String,
    pub anon_key: String,
    pub source: ConfigSource,
}

impl std::fmt::Debug for SupabaseConfig {
    // Nunca imprimir a chave, nem em logs de depuração.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SupabaseConfig")
            .field("url", &self.url)
            .field("anon_key", &"<oculta>")
            .field("source", &self.source)
            .finish()
    }
}

impl SupabaseConfig {
    pub fn auth_url(&self, path: &str) -> String {
        format!("{}/auth/v1/{}", self.url, path.trim_start_matches('/'))
    }
    pub fn rest_url(&self, path: &str) -> String {
        format!("{}/rest/v1/{}", self.url, path.trim_start_matches('/'))
    }
    /// Host do projeto, usado para conferir links colados pelo usuário.
    pub fn host(&self) -> String {
        reqwest::Url::parse(&self.url)
            .ok()
            .and_then(|u| u.host_str().map(str::to_ascii_lowercase))
            .unwrap_or_default()
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigFile {
    url: String,
    anon_key: String,
}

fn is_loopback(host: &str) -> bool {
    matches!(host, "127.0.0.1" | "localhost" | "[::1]" | "::1")
}

/// Valida e normaliza a URL do projeto. HTTPS é obrigatório; HTTP só para o Supabase local
/// (`supabase start`, em 127.0.0.1/localhost).
pub fn normalize_url(raw: &str) -> Result<String, String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err("Informe a URL do projeto Supabase.".into());
    }
    if raw.len() > 200 {
        return Err("URL do projeto longa demais.".into());
    }
    let url = reqwest::Url::parse(raw).map_err(|_| "URL do projeto inválida.".to_string())?;
    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    if host.is_empty() {
        return Err("URL do projeto sem endereço.".into());
    }
    match url.scheme() {
        "https" => {}
        "http" if is_loopback(&host) => {}
        _ => return Err("A URL do projeto precisa usar https://.".into()),
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("A URL do projeto não pode conter usuário ou senha.".into());
    }
    if url.query().is_some() || url.fragment().is_some() || !matches!(url.path(), "" | "/") {
        return Err("Use só o endereço do projeto, sem caminho (ex.: https://abcd.supabase.co).".into());
    }
    let mut out = format!("{}://{}", url.scheme(), host);
    if let Some(port) = url.port() {
        out.push_str(&format!(":{port}"));
    }
    Ok(out)
}

/// Decodificação base64url sem dependência extra (só para ler o papel de uma chave JWT).
pub(crate) fn base64url_decode(input: &str) -> Option<Vec<u8>> {
    let mut buf = 0u32;
    let mut bits = 0u32;
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    for c in input.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' => continue,
            _ => return None,
        } as u32;
        buf = (buf << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Some(out)
}

/// Aceita só chaves públicas: `sb_publishable_…` ou JWT legado com `role = anon`.
pub fn validate_public_key(raw: &str) -> Result<String, String> {
    let key = raw.trim();
    if key.is_empty() {
        return Err("Informe a chave pública (anon ou publishable) do projeto.".into());
    }
    if key.len() > 2048 || key.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Chave pública inválida.".into());
    }
    if key.starts_with("sb_secret_") {
        return Err("Esta é uma chave secreta (sb_secret_). Use a chave publishable: chaves secretas nunca podem ficar no aplicativo.".into());
    }
    if key.starts_with("sb_publishable_") {
        return Ok(key.to_string());
    }
    let parts: Vec<&str> = key.split('.').collect();
    if parts.len() != 3 {
        return Err("Chave pública inválida: use a chave anon (JWT) ou publishable (sb_publishable_…).".into());
    }
    let payload = base64url_decode(parts[1])
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        .ok_or_else(|| "Chave pública inválida (conteúdo ilegível).".to_string())?;
    match payload.get("role").and_then(|r| r.as_str()) {
        Some("anon") => Ok(key.to_string()),
        Some("service_role") => Err(
            "Esta é a chave service_role (administrativa). Ela nunca pode ser usada no aplicativo: use a chave anon."
                .into(),
        ),
        _ => Err("A chave informada não é a chave anon do projeto.".into()),
    }
}

pub fn validate(url: &str, key: &str, source: ConfigSource) -> Result<SupabaseConfig, String> {
    Ok(SupabaseConfig {
        url: normalize_url(url)?,
        anon_key: validate_public_key(key)?,
        source,
    })
}

/// Configuração embutida na compilação (produção / build com variáveis definidas).
pub fn embedded() -> Option<Result<SupabaseConfig, String>> {
    let url = option_env!("ATLAS_SUPABASE_URL").map(str::trim).filter(|v| !v.is_empty())?;
    let key = option_env!("ATLAS_SUPABASE_PUBLISHABLE_KEY")
        .or(option_env!("ATLAS_SUPABASE_ANON_KEY"))
        .map(str::trim)
        .filter(|v| !v.is_empty())?;
    Some(validate(url, key, ConfigSource::Embedded))
}

pub fn file_path(channel_root: &Path) -> PathBuf {
    channel_root.join("auth").join("supabase.json")
}

pub fn read_file(channel_root: &Path) -> Option<Result<SupabaseConfig, String>> {
    let raw = std::fs::read_to_string(file_path(channel_root)).ok()?;
    let parsed: ConfigFile = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return Some(Err("Arquivo de configuração do Supabase ilegível.".into())),
    };
    Some(validate(&parsed.url, &parsed.anon_key, ConfigSource::File))
}

pub fn write_file(channel_root: &Path, cfg: &SupabaseConfig) -> Result<(), String> {
    let path = file_path(channel_root);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string_pretty(&ConfigFile {
        url: cfg.url.clone(),
        anon_key: cfg.anon_key.clone(),
    })
    .map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, body).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

pub fn remove_file(channel_root: &Path) -> Result<(), String> {
    match std::fs::remove_file(file_path(channel_root)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Resolve a configuração ativa. O arquivo só vale no Atlas Test (`allow_file`); o Stable usa
/// apenas a configuração embutida (projeto de produção), nunca uma URL gravada em disco.
pub fn resolve(channel_root: &Path, allow_file: bool) -> (Option<SupabaseConfig>, Option<String>) {
    if let Some(r) = embedded() {
        return match r {
            Ok(c) => (Some(c), None),
            Err(e) => (None, Some(format!("Configuração embutida inválida: {e}"))),
        };
    }
    if allow_file {
        if let Some(r) = read_file(channel_root) {
            return match r {
                Ok(c) => (Some(c), None),
                Err(e) => (None, Some(e)),
            };
        }
    }
    (None, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jwt(payload: &str) -> String {
        fn enc(b: &[u8]) -> String {
            const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
            let mut out = String::new();
            for chunk in b.chunks(3) {
                let n = chunk.iter().fold(0u32, |acc, &x| (acc << 8) | x as u32) << (8 * (3 - chunk.len()));
                for i in 0..(chunk.len() + 1) {
                    out.push(T[((n >> (18 - 6 * i)) & 63) as usize] as char);
                }
            }
            out
        }
        format!("{}.{}.assinatura", enc(br#"{"alg":"HS256","typ":"JWT"}"#), enc(payload.as_bytes()))
    }

    #[test]
    fn accepts_anon_and_publishable_keys() {
        assert!(validate_public_key(&jwt(r#"{"iss":"supabase","role":"anon"}"#)).is_ok());
        assert!(validate_public_key("sb_publishable_abc123").is_ok());
    }

    #[test]
    fn refuses_administrative_keys() {
        let e = validate_public_key(&jwt(r#"{"iss":"supabase","role":"service_role"}"#)).unwrap_err();
        assert!(e.contains("service_role"), "{e}");
        assert!(validate_public_key("sb_secret_xyz").unwrap_err().contains("secreta"));
        assert!(validate_public_key(&jwt(r#"{"role":"authenticated"}"#)).is_err());
        assert!(validate_public_key("abc").is_err());
        assert!(validate_public_key("").is_err());
        assert!(validate_public_key("sb_publishable_a b").is_err());
    }

    #[test]
    fn url_requires_https_except_local_supabase() {
        assert_eq!(normalize_url("https://abcd.supabase.co/").unwrap(), "https://abcd.supabase.co");
        assert_eq!(normalize_url(" https://ABCD.supabase.co ").unwrap(), "https://abcd.supabase.co");
        assert_eq!(normalize_url("http://127.0.0.1:54321").unwrap(), "http://127.0.0.1:54321");
        assert!(normalize_url("http://abcd.supabase.co").is_err());
        assert!(normalize_url("ftp://abcd.supabase.co").is_err());
        assert!(normalize_url("https://abcd.supabase.co/rest/v1").is_err());
        assert!(normalize_url("https://u:p@abcd.supabase.co").is_err());
        assert!(normalize_url("https://abcd.supabase.co?x=1").is_err());
        assert!(normalize_url("").is_err());
    }

    #[test]
    fn debug_output_never_contains_the_key() {
        let cfg = validate("https://a.supabase.co", "sb_publishable_segredo", ConfigSource::File).unwrap();
        assert!(!format!("{cfg:?}").contains("segredo"));
    }

    #[test]
    fn file_config_roundtrip_and_absence() {
        let dir = std::env::temp_dir().join(format!("atlas-cfg-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        // Sem arquivo e sem configuração embutida: modo local.
        if embedded().is_none() {
            assert_eq!(resolve(&dir, true).0, None);
        }
        let cfg = validate("https://a.supabase.co", "sb_publishable_k", ConfigSource::File).unwrap();
        write_file(&dir, &cfg).unwrap();
        if embedded().is_none() {
            assert_eq!(resolve(&dir, true).0, Some(cfg.clone()));
            // O Stable ignora o arquivo.
            assert_eq!(resolve(&dir, false).0, None);
        }
        std::fs::write(file_path(&dir), "{ruim").unwrap();
        if embedded().is_none() {
            let (c, err) = resolve(&dir, true);
            assert!(c.is_none() && err.is_some());
        }
        remove_file(&dir).unwrap();
        remove_file(&dir).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
