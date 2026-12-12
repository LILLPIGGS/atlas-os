//! Erros de conta com código estável (a interface traduz pelo código) e mensagem em pt-BR.
//! Nenhuma mensagem carrega token, senha ou chave.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountError {
    pub code: &'static str,
    pub message: String,
}

impl AccountError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }
    pub fn not_configured() -> Self {
        Self::new(
            "not_configured",
            "As contas não estão configuradas nesta instalação. O Atlas continua funcionando no modo local.",
        )
    }
    pub fn network() -> Self {
        Self::new("network", "Sem conexão com o servidor de contas. Verifique a internet e tente de novo.")
    }
    pub fn unavailable() -> Self {
        Self::new("server_unavailable", "O servidor de contas está indisponível no momento. Tente de novo em alguns minutos.")
    }
    pub fn invalid_credentials() -> Self {
        Self::new("invalid_credentials", "E-mail ou senha incorretos.")
    }
    pub fn email_not_confirmed() -> Self {
        Self::new("email_not_confirmed", "Confirme o seu e-mail antes de entrar. Procure a mensagem do Atlas na sua caixa de entrada.")
    }
    pub fn already_exists() -> Self {
        Self::new("user_already_exists", "Já existe uma conta com este e-mail. Entre ou recupere a senha.")
    }
    pub fn session_expired() -> Self {
        Self::new("session_expired", "A sua sessão expirou. Entre de novo para continuar conectado.")
    }
    pub fn busy() -> Self {
        Self::new("busy", "Já existe uma solicitação igual em andamento. Aguarde a resposta.")
    }
    pub fn invalid_input(msg: impl Into<String>) -> Self {
        Self::new("invalid_input", msg)
    }
    pub fn not_signed_in() -> Self {
        Self::new("not_signed_in", "Nenhuma conta conectada neste computador.")
    }
    pub fn local(msg: impl Into<String>) -> Self {
        Self::new("local_error", msg)
    }
}

impl From<String> for AccountError {
    fn from(value: String) -> Self {
        AccountError::local(value)
    }
}

impl std::fmt::Display for AccountError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

/// Contexto da chamada: o mesmo código HTTP significa coisas diferentes no login e na renovação.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ctx {
    SignIn,
    SignUp,
    Refresh,
    Authenticated,
    Verify,
    Public,
}

fn text(v: &serde_json::Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

/// Traduz uma resposta de erro do Supabase Auth (GoTrue) ou do PostgREST.
pub fn map_http_error(status: u16, body: &str, ctx: Ctx) -> AccountError {
    let v: serde_json::Value = serde_json::from_str(body).unwrap_or(serde_json::Value::Null);
    let error_code = text(&v, "error_code");
    let pg_code = v.get("code").and_then(|c| c.as_str()).unwrap_or("").to_string();
    let error = text(&v, "error");
    let desc = format!("{} {} {}", text(&v, "msg"), text(&v, "error_description"), text(&v, "message"))
        .to_lowercase();

    let code = if !error_code.is_empty() { error_code.as_str() } else { error.as_str() };
    match code {
        "invalid_credentials" => return AccountError::invalid_credentials(),
        "email_not_confirmed" => return AccountError::email_not_confirmed(),
        "user_already_exists" | "email_exists" => return AccountError::already_exists(),
        "weak_password" => {
            return AccountError::new("weak_password", "Senha fraca para o servidor. Use pelo menos 8 caracteres com letras e números.")
        }
        "over_email_send_rate_limit" | "over_request_rate_limit" | "over_sms_send_rate_limit" => {
            return AccountError::new("rate_limited", "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.")
        }
        "refresh_token_not_found" | "refresh_token_already_used" | "session_not_found" | "session_expired"
        | "bad_jwt" | "no_authorization" => return AccountError::session_expired(),
        "otp_expired" => {
            return AccountError::new("link_invalid", "O código ou link expirou ou já foi usado. Peça um novo e-mail.")
        }
        "same_password" => {
            return AccountError::new("same_password", "A nova senha precisa ser diferente da atual.")
        }
        "reauthentication_needed" | "reauthentication_not_valid" => {
            return AccountError::new("reauth_required", "Confirme a sua senha atual para continuar.")
        }
        "email_address_invalid" => return AccountError::invalid_input("Endereço de e-mail inválido."),
        "email_address_not_authorized" => {
            return AccountError::new(
                "email_not_authorized",
                "O Atlas não conseguiu enviar o e-mail para este endereço agora. O cadastro por e-mail ainda está sendo liberado; tente mais tarde ou use o Atlas sem conta.",
            )
        }
        "signup_disabled" | "email_provider_disabled" => {
            return AccountError::new("signup_disabled", "A criação de contas está desativada no servidor.")
        }
        "user_banned" => return AccountError::new("user_banned", "Esta conta está bloqueada no servidor."),
        "user_not_found" if ctx != Ctx::SignIn => return AccountError::session_expired(),
        "invalid_grant" => {
            if desc.contains("not confirmed") {
                return AccountError::email_not_confirmed();
            }
            if ctx == Ctx::Refresh || desc.contains("refresh token") {
                return AccountError::session_expired();
            }
            return AccountError::invalid_credentials();
        }
        _ => {}
    }
    if desc.contains("user already registered") {
        return AccountError::already_exists();
    }
    if desc.contains("email not confirmed") {
        return AccountError::email_not_confirmed();
    }
    if status == 429 {
        return AccountError::new("rate_limited", "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.");
    }
    if status >= 500 {
        return AccountError::unavailable();
    }
    // PostgREST: função ou tabela inexistente (migração SQL não aplicada no projeto).
    if pg_code == "PGRST202" || pg_code == "PGRST205" || pg_code == "42P01" || pg_code == "42883" {
        return AccountError::new(
            "server_not_ready",
            "O projeto Supabase ainda não tem as tabelas e funções do Atlas. Aplique a migração de supabase/migrations.",
        );
    }
    if pg_code == "42501" {
        return AccountError::new("reauth_required", "O servidor pediu uma confirmação recente da senha. Digite a senha e tente de novo.");
    }
    match (status, ctx) {
        (401 | 403, Ctx::Refresh | Ctx::Authenticated) => AccountError::session_expired(),
        (403, Ctx::Verify) | (401, Ctx::Verify) => {
            AccountError::new("link_invalid", "O código ou link expirou ou já foi usado. Peça um novo e-mail.")
        }
        (400 | 401, Ctx::SignIn) => AccountError::invalid_credentials(),
        (422, Ctx::SignUp) => AccountError::invalid_input("Dados de cadastro recusados pelo servidor."),
        _ => {
            let mut msg = desc.trim().to_string();
            if msg.chars().count() > 160 {
                msg = msg.chars().take(160).collect();
            }
            AccountError::new(
                "server_error",
                if msg.is_empty() {
                    format!("O servidor de contas recusou a operação (HTTP {status}).")
                } else {
                    format!("O servidor de contas recusou a operação (HTTP {status}): {msg}")
                },
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_new_and_legacy_gotrue_errors() {
        let e = map_http_error(400, r#"{"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}"#, Ctx::SignIn);
        assert_eq!(e.code, "invalid_credentials");
        let e = map_http_error(400, r#"{"error":"invalid_grant","error_description":"Invalid login credentials"}"#, Ctx::SignIn);
        assert_eq!(e.code, "invalid_credentials");
        let e = map_http_error(400, r#"{"error":"invalid_grant","error_description":"Email not confirmed"}"#, Ctx::SignIn);
        assert_eq!(e.code, "email_not_confirmed");
        let e = map_http_error(400, r#"{"error":"invalid_grant","error_description":"Invalid Refresh Token: Refresh Token Not Found"}"#, Ctx::Refresh);
        assert_eq!(e.code, "session_expired");
        let e = map_http_error(422, r#"{"code":422,"error_code":"user_already_exists","msg":"User already registered"}"#, Ctx::SignUp);
        assert_eq!(e.code, "user_already_exists");
        let e = map_http_error(429, r#"{"error_code":"over_email_send_rate_limit"}"#, Ctx::Public);
        assert_eq!(e.code, "rate_limited");
        assert_eq!(map_http_error(503, "", Ctx::SignIn).code, "server_unavailable");
        assert_eq!(map_http_error(502, "<html>", Ctx::Refresh).code, "server_unavailable");
        assert_eq!(map_http_error(401, "{}", Ctx::Authenticated).code, "session_expired");
        assert_eq!(map_http_error(404, r#"{"code":"PGRST202"}"#, Ctx::Authenticated).code, "server_not_ready");
        assert_eq!(map_http_error(403, r#"{"error_code":"otp_expired"}"#, Ctx::Verify).code, "link_invalid");
        assert_eq!(map_http_error(400, r#"{"code":"42501","message":"x"}"#, Ctx::Authenticated).code, "reauth_required");
    }

    #[test]
    fn unknown_errors_are_bounded_and_have_no_raw_body_dump() {
        let long = format!(r#"{{"msg":"{}"}}"#, "x".repeat(1000));
        let e = map_http_error(418, &long, Ctx::Public);
        assert_eq!(e.code, "server_error");
        assert!(e.message.len() < 300);
    }
}
