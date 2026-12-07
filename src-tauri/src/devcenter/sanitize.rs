//! Sanitização de tudo o que entra nos logs e relatórios do Developer Center.
//! Regra: nunca registrar tokens, senhas, chaves privadas, e-mails ou o nome do usuário
//! (caminhos `C:\Users\<nome>`). Aplicada no Rust, que é a fonte de verdade — a interface
//! também sanitiza antes de enviar, mas não dependemos disso.

use regex::Regex;
use std::sync::OnceLock;

pub const MAX_MESSAGE_CHARS: usize = 2000;

struct Rules {
    list: Vec<(Regex, &'static str)>,
}

fn rules() -> &'static Rules {
    static RULES: OnceLock<Rules> = OnceLock::new();
    RULES.get_or_init(|| {
        let r = |p: &str| Regex::new(p).expect("regex de sanitização válida");
        Rules {
            list: vec![
                // Blocos de chave privada (PEM / minisign).
                (
                    r(r"(?s)-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|$)"),
                    "[chave privada omitida]",
                ),
                (r(r"(?i)untrusted comment:[^\n]*secret key[^\n]*\n?\S*"), "[chave privada omitida]"),
                // Chaves de API conhecidas (OpenAI, Anthropic, GitHub).
                (r(r"\bsk-[A-Za-z0-9_\-]{8,}"), "sk-•••"),
                (r(r"\bgh[pousr]_[A-Za-z0-9]{16,}"), "gh•••"),
                (r(r"\bgithub_pat_[A-Za-z0-9_]{16,}"), "github_pat_•••"),
                // Cabeçalhos de autorização.
                (r(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=\-]{8,}"), "$1 •••"),
                // pares chave=valor sensíveis (api_key=..., "token": "...", senha: ...).
                (
                    r(r#"(?i)\b(api[_-]?key|x-api-key|access[_-]?token|refresh[_-]?token|token|password|passwd|senha|secret|private[_-]?key|signature)("?\s*[:=]\s*"?)[^\s",;}]+"#),
                    "$1$2•••",
                ),
                // E-mails.
                (r(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"), "[e-mail]"),
                // Pasta do usuário do Windows (com \ ou /).
                // Primeiro com barra final (o nome pode ter espaços), depois o caso solto.
                (r(r#"(?i)\b[A-Z]:[\\/]+Users[\\/]+[^\\/\n"']+[\\/]"#), r"%USERPROFILE%\"),
                (r(r#"(?i)\b[A-Z]:[\\/]+Users[\\/]+[^\\/\s"']+"#), "%USERPROFILE%"),
                // Sequências longas em base64/hex (assinaturas, chaves sem rótulo).
                (r(r"[A-Za-z0-9+/_\-]{48,}={0,2}"), "[valor longo omitido]"),
            ],
        }
    })
}

/// Remove dados sensíveis e limita o tamanho.
pub fn sanitize(input: &str) -> String {
    let mut out = input.to_string();
    for (re, rep) in &rules().list {
        out = re.replace_all(&out, *rep).into_owned();
    }
    if out.chars().count() > MAX_MESSAGE_CHARS {
        let cut: String = out.chars().take(MAX_MESSAGE_CHARS).collect();
        out = format!("{cut}… [truncado]");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::sanitize;

    #[test]
    fn removes_api_keys_and_tokens() {
        let s = sanitize("falha com sk-proj-ABCDEFGHijklmnop1234 e Bearer abcdefghijklmnopqrstu");
        assert!(!s.contains("ABCDEFGH"), "{s}");
        assert!(!s.contains("abcdefghijklmnop"), "{s}");
        assert!(s.contains("sk-•••"));
        let s = sanitize(r#"{"api_key": "segredo123", "token":"zzz999"} senha=hunter2"#);
        assert!(!s.contains("segredo123") && !s.contains("zzz999") && !s.contains("hunter2"), "{s}");
    }

    #[test]
    fn removes_private_keys_emails_and_user_paths() {
        let s = sanitize("-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY----- ok");
        assert!(!s.contains("MIIabc"), "{s}");
        let s = sanitize("untrusted comment: rsign encrypted secret key\nRWRTY0IyAAAAAA");
        assert!(!s.contains("RWRTY0Iy"), "{s}");
        let s = sanitize(r"abriu C:\Users\Maria Silva\AppData\x.db e mandou para maria@exemplo.com");
        assert!(!s.contains("Maria") && !s.contains("Silva") && !s.contains("maria@"), "{s}");
        assert!(s.contains("%USERPROFILE%"));
    }

    #[test]
    fn keeps_ordinary_messages_and_truncates_long_ones() {
        assert_eq!(sanitize("Conteúdo salvo em 12 ms"), "Conteúdo salvo em 12 ms");
        let long = "a ".repeat(3000);
        let s = sanitize(&long);
        assert!(s.ends_with("[truncado]"));
        assert!(s.chars().count() < 2100);
    }
}
