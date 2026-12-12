//! Validação dos formulários no host (a interface valida antes, mas o host nunca confia nela).
//! Espelhada em `src/domain/accountValidation.ts`.

use super::error::AccountError;

pub const PASSWORD_MIN: usize = 8;
/// bcrypt (usado pelo Supabase Auth) só considera 72 bytes.
pub const PASSWORD_MAX_BYTES: usize = 72;
pub const NAME_MAX: usize = 80;

pub fn email(raw: &str) -> Result<String, AccountError> {
    let e = raw.trim().to_lowercase();
    let bad = || AccountError::invalid_input("Informe um e-mail válido (ex.: nome@exemplo.com).");
    if e.is_empty() || e.len() > 254 || e.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(bad());
    }
    let (local, domain) = e.split_once('@').ok_or_else(bad)?;
    if local.is_empty() || domain.contains('@') || !domain.contains('.') || domain.starts_with('.') || domain.ends_with('.') || domain.contains("..") {
        return Err(bad());
    }
    Ok(e)
}

pub fn new_password(p: &str) -> Result<(), AccountError> {
    if p.chars().count() < PASSWORD_MIN {
        return Err(AccountError::invalid_input(format!("A senha precisa ter pelo menos {PASSWORD_MIN} caracteres.")));
    }
    if p.len() > PASSWORD_MAX_BYTES {
        return Err(AccountError::invalid_input("A senha é longa demais (máximo de 72 bytes)."));
    }
    if !p.chars().any(|c| c.is_alphabetic()) || !p.chars().any(|c| c.is_ascii_digit()) {
        return Err(AccountError::invalid_input("Use letras e números na senha."));
    }
    if p.trim() != p {
        return Err(AccountError::invalid_input("A senha não pode começar nem terminar com espaço."));
    }
    Ok(())
}

pub fn password_present(p: &str) -> Result<(), AccountError> {
    if p.is_empty() || p.len() > 1024 {
        return Err(AccountError::invalid_input("Informe a senha."));
    }
    Ok(())
}

pub fn name(raw: &str) -> Result<String, AccountError> {
    let n = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if n.is_empty() {
        return Err(AccountError::invalid_input("Informe o seu nome."));
    }
    if n.chars().count() > NAME_MAX {
        return Err(AccountError::invalid_input(format!("O nome pode ter até {NAME_MAX} caracteres.")));
    }
    if n.chars().any(|c| c.is_control() || matches!(c, '<' | '>')) {
        return Err(AccountError::invalid_input("O nome tem caracteres não permitidos."));
    }
    Ok(n)
}

pub fn code(raw: &str) -> Result<String, AccountError> {
    let c: String = raw.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    if (6..=10).contains(&c.len()) && c.chars().all(|ch| ch.is_ascii_digit()) {
        Ok(c)
    } else {
        Err(AccountError::invalid_input("O código tem de 6 a 10 dígitos."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emails() {
        assert_eq!(email("  Ana@Exemplo.COM ").unwrap(), "ana@exemplo.com");
        for bad in ["", "ana", "ana@", "@x.com", "ana@x", "a b@x.com", "a@@x.com", "a@x..com", "a@.x.com"] {
            assert!(email(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn passwords() {
        assert!(new_password("abcdefg1").is_ok());
        assert!(new_password("ãbcdefg1").is_ok());
        assert!(new_password("abc1").is_err());
        assert!(new_password("abcdefgh").is_err());
        assert!(new_password("12345678").is_err());
        assert!(new_password(&format!("a1{}", "x".repeat(80))).is_err());
        assert!(new_password(" abcdefg1").is_err());
    }

    #[test]
    fn names_and_codes() {
        assert_eq!(name("  Ana   Maria ").unwrap(), "Ana Maria");
        assert!(name("   ").is_err());
        assert!(name(&"a".repeat(81)).is_err());
        assert!(name("<script>").is_err());
        assert_eq!(code("123 456").unwrap(), "123456");
        assert!(code("12345").is_err());
        assert!(code("abcdef").is_err());
    }
}
