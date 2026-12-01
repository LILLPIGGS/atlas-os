//! Controles de segurança locais (credenciais, redação, validação de caminhos).

pub mod secrets;

use std::path::{Component, Path, PathBuf};

pub fn is_secret_setting_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.contains("api_key")
        || k.contains("apikey")
        || k.contains("secret")
        || k.contains("token")
}

/// Remove padrões típicos de credenciais de mensagens de erro/log.
pub fn redact_secrets(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let lower = input.to_ascii_lowercase();
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        // Bearer tokens
        if lower[i..].starts_with("bearer ") {
            out.push_str(&input[i..i + 7]);
            i += 7;
            while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            out.push_str("[REDACTED]");
            continue;
        }
        // sk-ant-... or sk-...
        if lower[i..].starts_with("sk-ant-") || lower[i..].starts_with("sk-") {
            let prefix_len = if lower[i..].starts_with("sk-ant-") {
                7
            } else {
                3
            };
            out.push_str(&input[i..i + prefix_len]);
            out.push_str("[REDACTED]");
            i += prefix_len;
            while i < bytes.len() {
                let c = bytes[i] as char;
                if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                    i += 1;
                } else {
                    break;
                }
            }
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }
    out.chars().take(800).collect()
}

pub fn ensure_under_dir(base: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let base_c = base
        .canonicalize()
        .map_err(|e| format!("Diretório base inválido: {e}"))?;
    if candidate.exists() {
        let cand_c = candidate
            .canonicalize()
            .map_err(|e| format!("Caminho inválido: {e}"))?;
        if !cand_c.starts_with(&base_c) {
            return Err("Acesso a caminho fora do diretório autorizado foi bloqueado.".into());
        }
        return Ok(cand_c);
    }
    let mut acc = PathBuf::new();
    for c in candidate.components() {
        match c {
            Component::ParentDir => {
                if !acc.pop() {
                    return Err("Path traversal detectado".into());
                }
            }
            Component::CurDir => {}
            other => acc.push(other.as_os_str()),
        }
    }
    if !acc.starts_with(&base_c) && !acc.starts_with(base) {
        return Err("Acesso a caminho fora do diretório autorizado foi bloqueado.".into());
    }
    Ok(acc)
}

pub fn looks_like_sqlite_file(path: &Path) -> Result<(), String> {
    let meta = std::fs::metadata(path).map_err(|e| format!("Arquivo inacessível: {e}"))?;
    if !meta.is_file() {
        return Err("O caminho de backup não é um arquivo.".into());
    }
    if meta.len() > 512 * 1024 * 1024 {
        return Err("Arquivo de backup excede o tamanho máximo permitido (512 MiB).".into());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "db" && ext != "sqlite" && ext != "sqlite3" {
        return Err("Backup deve ser um arquivo SQLite (.db / .sqlite).".into());
    }
    let mut header = [0u8; 16];
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    use std::io::Read;
    f.read_exact(&mut header)
        .map_err(|_| "Arquivo de backup inválido ou truncado.".to_string())?;
    if &header[..15] != b"SQLite format 3" {
        return Err("Cabeçalho SQLite inválido — restauração bloqueada.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_api_keys() {
        let s = redact_secrets("fail Bearer sk-abc1234567890xyz and sk-ant-abcdefghijklmnop");
        assert!(!s.contains("abc1234567890xyz"));
        assert!(!s.contains("abcdefghijklmnop"));
        assert!(s.contains("[REDACTED]"));
    }
}
