//! Canais de compilação do Atlas (0.5.3 — Developer Edition).
//!
//! Uma única base de código gera dois aplicativos:
//! - **Stable** (`com.atlas.pls`): o Atlas oficial de estudos. Compilado sem a feature
//!   `devcenter`, não contém nenhum comando do Developer Center.
//! - **Test** (`com.atlas.pls.test`): o Atlas Test, exclusivo do desenvolvedor. Compilado com
//!   `--features devcenter` e com `tauri.test.conf.json` (nome, identificador, ícone e
//!   executável próprios). Banco, logs, cache, WebView e cofre de chaves ficam separados porque
//!   tudo deriva do identificador.
//!
//! A identificação da build (número, commit, data) chega por variáveis de ambiente lidas na
//! compilação pelo script `scripts/build-test-channel.ps1`; numa build sem elas os campos ficam
//! vazios e a interface mostra "não informado", nunca um valor inventado.

use serde::Serialize;

pub const STABLE_IDENTIFIER: &str = "com.atlas.pls";
pub const TEST_IDENTIFIER: &str = "com.atlas.pls.test";
/// Serviço histórico do cofre de chaves do Stable (não pode mudar: as chaves salvas
/// pelos usuários estão nele).
pub const STABLE_SECRETS_SERVICE: &str = "com.atlas.pls.ai";

pub const CHANNEL: &str = if cfg!(feature = "devcenter") { "test" } else { "stable" };

pub fn is_test_channel() -> bool {
    cfg!(feature = "devcenter")
}

/// Nome do serviço no cofre do SO para um identificador. Stable mantém o nome histórico;
/// qualquer outro identificador (Test, perfis de validação) ganha um serviço próprio.
pub fn secrets_service(identifier: &str) -> String {
    if identifier == STABLE_IDENTIFIER {
        STABLE_SECRETS_SERVICE.to_string()
    } else {
        format!("{identifier}.ai")
    }
}

/// Garante que o binário e a configuração combinam. Uma build com o Developer Center nunca
/// pode rodar com o identificador do Stable (usaria o banco e as chaves oficiais), e uma build
/// oficial não pode assumir o identificador do Atlas Test.
pub fn validate_identity(identifier: &str, test_channel: bool) -> Result<(), String> {
    let is_test_id =
        identifier == TEST_IDENTIFIER || identifier.starts_with(&format!("{TEST_IDENTIFIER}."));
    if test_channel && !is_test_id {
        return Err(format!(
            "Build do Atlas Test com identificador \"{identifier}\". O canal Test só roda como \
             {TEST_IDENTIFIER}, para nunca usar os dados do Atlas Stable."
        ));
    }
    if !test_channel && is_test_id {
        return Err(format!(
            "Build oficial com o identificador do Atlas Test (\"{identifier}\")."
        ));
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    pub channel: &'static str,
    pub identifier: String,
    pub version: String,
    pub build_number: Option<u32>,
    pub commit: Option<String>,
    pub built_at: Option<String>,
    pub dev_center: bool,
}

pub fn build_number() -> Option<u32> {
    option_env!("ATLAS_BUILD_NUMBER").and_then(|v| v.trim().parse().ok())
}

pub fn build_commit() -> Option<String> {
    option_env!("ATLAS_BUILD_COMMIT")
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(String::from)
}

pub fn built_at() -> Option<String> {
    option_env!("ATLAS_BUILD_TIME")
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(String::from)
}

pub fn build_info(identifier: &str, version: &str) -> BuildInfo {
    BuildInfo {
        channel: CHANNEL,
        identifier: identifier.to_string(),
        version: version.to_string(),
        build_number: build_number(),
        commit: build_commit(),
        built_at: built_at(),
        dev_center: is_test_channel(),
    }
}

#[tauri::command]
pub fn get_channel_info(app: tauri::AppHandle) -> BuildInfo {
    build_info(&app.config().identifier, &app.package_info().version.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stable_keeps_the_historical_keyring_service() {
        assert_eq!(secrets_service("com.atlas.pls"), "com.atlas.pls.ai");
    }

    #[test]
    fn test_channel_gets_its_own_keyring_service() {
        assert_eq!(secrets_service(TEST_IDENTIFIER), "com.atlas.pls.test.ai");
        assert_ne!(secrets_service(TEST_IDENTIFIER), STABLE_SECRETS_SERVICE);
        // Perfis de validação também ficam fora do cofre oficial.
        assert_ne!(secrets_service("com.atlas.pls.val0526r2"), STABLE_SECRETS_SERVICE);
    }

    #[test]
    fn devcenter_build_refuses_the_stable_identifier() {
        assert!(validate_identity(STABLE_IDENTIFIER, true).is_err());
        assert!(validate_identity("com.atlas.pls.val0526r2", true).is_err());
        assert!(validate_identity(TEST_IDENTIFIER, true).is_ok());
        assert!(validate_identity("com.atlas.pls.test.sandbox", true).is_ok());
    }

    #[test]
    fn stable_build_refuses_the_test_identifier() {
        assert!(validate_identity(TEST_IDENTIFIER, false).is_err());
        assert!(validate_identity(STABLE_IDENTIFIER, false).is_ok());
        assert!(validate_identity("com.atlas.pls.val0526r2", false).is_ok());
        // "com.atlas.pls.testing" não é o canal Test.
        assert!(validate_identity("com.atlas.pls.testing", false).is_ok());
    }

    #[test]
    fn channel_constant_matches_the_feature() {
        assert_eq!(CHANNEL == "test", cfg!(feature = "devcenter"));
    }
}
