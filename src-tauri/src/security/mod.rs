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

/// Tamanho mínimo do corpo de um token para ser tratado como credencial.
/// Evita "redigir" palavras comuns ("risk-free", "the bearer of").
const MIN_SECRET_BODY: usize = 12;

fn is_key_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'-' || b == b'_'
}

fn is_bearer_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~' | b'+' | b'/' | b'=')
}

/// Remove credenciais (`sk-…`, `sk-ant-…`, `Bearer …`) de mensagens de erro/log.
///
/// ATL-001: opera sobre bytes, mas só compara/fatia em posições de padrões ASCII,
/// que são sempre fronteiras de caractere em UTF-8 (bytes ASCII nunca aparecem
/// dentro de um caractere multibyte). O texto restante é copiado intacto —
/// acentos, emoji e textos longos são preservados sem truncamento.
pub fn redact_secrets(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut copied = 0usize; // início do trecho ainda não copiado
    let mut i = 0usize;
    while i < bytes.len() {
        let at_word_start = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
        if at_word_start {
            // Bearer <token>
            if bytes.len() - i > 7 && bytes[i..i + 7].eq_ignore_ascii_case(b"bearer ") {
                let start = i + 7;
                let mut end = start;
                while end < bytes.len() && is_bearer_char(bytes[end]) {
                    end += 1;
                }
                if end - start >= MIN_SECRET_BODY {
                    out.push_str(&input[copied..start]);
                    out.push_str("[REDACTED]");
                    copied = end;
                    i = end;
                    continue;
                }
            }
            // sk-ant-<key> ou sk-<key>
            if bytes.len() - i > 3 && bytes[i..i + 3].eq_ignore_ascii_case(b"sk-") {
                let prefix = if bytes.len() - i > 7 && bytes[i..i + 7].eq_ignore_ascii_case(b"sk-ant-")
                {
                    7
                } else {
                    3
                };
                let start = i + prefix;
                let mut end = start;
                while end < bytes.len() && is_key_char(bytes[end]) {
                    end += 1;
                }
                if end - start >= MIN_SECRET_BODY {
                    out.push_str(&input[copied..start]);
                    out.push_str("[REDACTED]");
                    copied = end;
                    i = end;
                    continue;
                }
            }
        }
        i += 1;
    }
    out.push_str(&input[copied..]);
    out
}

/// Versão para logs/erros: redige e limita por **caracteres** (nunca por bytes).
pub fn redact_for_log(input: &str, max_chars: usize) -> String {
    let red = redact_secrets(input);
    if red.chars().count() <= max_chars {
        return red;
    }
    let mut s: String = red.chars().take(max_chars).collect();
    s.push('…');
    s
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

// ATL-027: sem uso desde a remoção de `restore_backup`; mantido (com testes) para a restauração futura com o Atlas fechado.
#[allow(dead_code)]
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

    // ---- ATL-001 / ATL-003: regressão UTF-8 ----

    #[test]
    fn atl001_portuguese_text_is_preserved_without_panic() {
        let txt = "Ligação química é polar — ângulo de 104,5° na molécula de água; ação, reação, coração.";
        assert_eq!(redact_secrets(txt), txt);
    }

    #[test]
    fn atl001_emoji_and_unicode_are_preserved() {
        let txt = "Água 💧 H₂O → 水; café com e\u{0301} combinante; 𝔸𝕥𝕝𝕒𝕤 ✓ 👩‍🔬";
        assert_eq!(redact_secrets(txt), txt);
    }

    #[test]
    fn atl001_long_academic_text_is_not_truncated() {
        let para = "A termodinâmica estuda a conservação de energia e a entropia. ";
        let txt = para.repeat(1_000); // ~63 mil caracteres
        let out = redact_secrets(&txt);
        assert_eq!(out.chars().count(), txt.chars().count());
        assert_eq!(out, txt);
    }

    #[test]
    fn atl001_every_char_boundary_prefix_is_safe() {
        let base = "ção 💧 sk-ant-abcdefghijklmnopq é Bearer xyzxyzxyzxyzxyzxyz ü";
        for (i, _) in base.char_indices() {
            let _ = redact_secrets(&base[i..]);
            let _ = redact_secrets(&base[..i]);
        }
    }

    #[test]
    fn atl003_error_message_with_accents_is_redacted_safely() {
        let msg = "GPT requer chave da API OpenAI. Assinatura ChatGPT web não inclui créditos: sk-ant-abcdefghijklmnopqrstu inválida";
        let out = redact_secrets(msg);
        assert!(out.contains("não inclui créditos"));
        assert!(out.contains("inválida"));
        assert!(!out.contains("abcdefghijklmnopqrstu"));
    }

    #[test]
    fn atl001_bearer_header_is_redacted() {
        let out = redact_secrets("Authorization: Bearer abcDEF123456789xyz.qq — falhou");
        assert!(!out.contains("abcDEF123456789xyz"));
        assert!(out.contains("— falhou"));
    }

    #[test]
    fn atl003_log_truncation_counts_chars_not_bytes() {
        let txt = "ç".repeat(900);
        let out = redact_for_log(&txt, 800);
        assert_eq!(out.chars().count(), 801); // 800 + reticências
        assert!(out.starts_with("ççç"));
        assert_eq!(redact_for_log("curto é ok", 800), "curto é ok");
    }

    #[test]
    fn atl001_random_unicode_never_panics() {
        // Fuzz determinístico simples: combinações de fragmentos multibyte e ASCII
        let parts = ["sk-", "ant-", "ç", "💧", "Bearer ", "é", "a", "-", "_", " ", "水", "\u{0301}", "x".repeat(13).leak()];
        let mut seed: u64 = 0x9E37_79B9_7F4A_7C15;
        for _ in 0..5_000 {
            let mut s = String::new();
            for _ in 0..12 {
                seed ^= seed << 13;
                seed ^= seed >> 7;
                seed ^= seed << 17;
                s.push_str(parts[(seed % parts.len() as u64) as usize]);
            }
            let out = redact_secrets(&s);
            // Nada além de credenciais pode sumir: todo caractere não-ASCII é preservado
            let non_ascii_in: usize = s.chars().filter(|c| !c.is_ascii()).count();
            let non_ascii_out: usize = out.chars().filter(|c| !c.is_ascii()).count();
            assert_eq!(non_ascii_in, non_ascii_out, "entrada: {s:?} saída: {out:?}");
        }
    }

    #[test]
    fn atl001_ordinary_words_are_not_mangled() {
        let txt = "risk-free, task-based, desk-top e o portador (bearer) da notícia";
        assert_eq!(redact_secrets(txt), txt);
    }
}
