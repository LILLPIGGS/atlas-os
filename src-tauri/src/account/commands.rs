//! Comandos IPC de conta (0.6.0). Nenhum comando devolve token, senha ou chave à interface.

use super::error::AccountError;
use super::migration::{self, DataSummary, MigrationReport};
use super::profiles::{self, MigrationRecord, ProfileId, ProfileState, Registry};
use super::session::KeyringVault;
use super::{config, AccountState, AccountStatus, SignUpResult, SwitchResult};
use crate::db::DbState;
use serde::{Deserialize, Serialize};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, State};

/// Escolhe o perfil desta execução e registra os estados. Roda no `setup`, antes de abrir o banco.
pub fn init(app: &AppHandle) -> Result<(), String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Não foi possível resolver o diretório de dados: {e}"))?;
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let (mut registry, mut warning) = Registry::load(&root);
    // ATL-065: dados de contas excluídas (com "apagar deste computador") somem antes de qualquer
    // perfil abrir — inclusive as chaves de IA guardadas para elas no cofre do sistema.
    let secrets_base = crate::channel::secrets_service(&app.config().identifier);
    let erasures = registry.pending_erasures();
    if !erasures.is_empty() {
        for id in erasures {
            match profiles::erase_account_dir(&root, &id) {
                Ok(()) => {
                    erase_profile_keys(&secrets_base, &id);
                    registry.forget_account(&id);
                }
                Err(e) => {
                    warning = Some(format!("Os dados de uma conta excluída não puderam ser apagados agora ({e}); nova tentativa na próxima abertura."));
                }
            }
        }
        if let Err(e) = registry.save(&root) {
            warning = Some(format!("Não foi possível atualizar o registro de perfis: {e}"));
        }
    }
    let test = crate::channel::is_test_channel();
    let (cfg, cfg_err) = config::resolve(&root, test);
    let vault = Box::new(KeyringVault::new(&app.config().identifier));
    let active = registry.startup_profile();
    let dir = profiles::profile_dir(&root, &active)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // CDX-007: cópia local → conta interrompida (queda de energia, processo encerrado) é desfeita
    // pelo diário antes de o banco do perfil ser aberto.
    match migration::recover_interrupted(&dir) {
        Ok(true) => {
            let msg = "Uma cópia dos dados locais para esta conta foi interrompida e desfeita. Os dados locais não \
                       foram alterados; você pode copiar de novo em Configurações › Minha conta.";
            warning = Some(match warning {
                Some(w) => format!("{w} {msg}"),
                None => msg.to_string(),
            });
        }
        Ok(false) => {}
        Err(e) => {
            return Err(format!(
                "Uma cópia de dados interrompida não pôde ser desfeita ({e}). O Atlas não abriu este perfil para não \
                 misturar dados; feche outras janelas do Atlas e tente de novo."
            ))
        }
    }
    let state = AccountState::new(root.clone(), registry, warning, cfg, cfg_err, vault, test);
    // ATL-063: a WebView não tem permissão nenhuma do plugin fs (capabilities/default.json) e o
    // `asset://` começa sem escopo (tauri.conf.json); aqui ele abre só a biblioteca do perfil
    // ativo. Bancos, registro, cofres de reserva e backups ficam atrás de comandos específicos.
    let library = dir.join("library");
    std::fs::create_dir_all(&library).map_err(|e| e.to_string())?;
    let asset = app.asset_protocol_scope();
    asset
        .allow_directory(&library, true)
        .map_err(|e| format!("Não foi possível liberar a biblioteca do perfil: {e}"))?;
    // Defesa em profundidade: as pastas dos outros perfis ficam proibidas mesmo que alguma regra
    // futura amplie o escopo.
    for d in profiles::other_profile_dirs(&root, &active) {
        let _ = asset.forbid_directory(&d, true);
    }
    for f in profiles::sensitive_files(&root) {
        let _ = asset.forbid_file(&f);
    }
    app.manage(ProfileState { active, dir });
    app.manage(state);
    Ok(())
}

/// Chaves de IA guardadas no cofre do sistema para o perfil de uma conta.
fn erase_profile_keys(secrets_base: &str, id: &str) {
    let service = profiles::secrets_service_for(secrets_base, &ProfileId::Account(id.to_string()));
    for account in [crate::security::secrets::OPENAI_ACCOUNT, crate::security::secrets::ANTHROPIC_ACCOUNT] {
        crate::security::secrets::keyring_delete(&service, account);
    }
}

/// ATL-065: apaga os dados deste PC de uma conta já excluída (modo local).
#[tauri::command]
pub fn account_erase_deleted(app: AppHandle, state: State<'_, AccountState>, id: String) -> Result<(), AccountError> {
    let base = crate::channel::secrets_service(&app.config().identifier);
    state.erase_deleted_account(&id, &|uid| erase_profile_keys(&base, uid))
}

#[tauri::command]
pub fn account_status(state: State<'_, AccountState>) -> AccountStatus {
    state.status()
}

#[tauri::command]
pub async fn account_refresh(state: State<'_, AccountState>, force: Option<bool>) -> Result<AccountStatus, AccountError> {
    Ok(state.refresh(force.unwrap_or(false)).await)
}

#[tauri::command]
pub async fn account_check_connection(state: State<'_, AccountState>) -> Result<(), AccountError> {
    state.check_connection().await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignUpInput {
    pub name: String,
    pub email: String,
    pub password: String,
}

#[tauri::command]
pub async fn account_sign_up(state: State<'_, AccountState>, input: SignUpInput) -> Result<SignUpResult, AccountError> {
    state.sign_up(&input.name, &input.email, &input.password).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignInInput {
    pub email: String,
    pub password: String,
}

#[tauri::command]
pub async fn account_sign_in(state: State<'_, AccountState>, input: SignInInput) -> Result<SwitchResult, AccountError> {
    state.sign_in(&input.email, &input.password).await
}

#[tauri::command]
pub async fn account_resend_confirmation(state: State<'_, AccountState>, email: String) -> Result<(), AccountError> {
    state.resend_confirmation(&email).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyArgs {
    pub link: Option<String>,
    pub email: Option<String>,
    pub code: Option<String>,
}

#[tauri::command]
pub async fn account_confirm_email(state: State<'_, AccountState>, input: VerifyArgs) -> Result<SwitchResult, AccountError> {
    state.confirm_email(input.link.as_deref(), input.email.as_deref(), input.code.as_deref()).await
}

#[tauri::command]
pub async fn account_request_password_reset(state: State<'_, AccountState>, email: String) -> Result<(), AccountError> {
    state.request_password_reset(&email).await
}

#[tauri::command]
pub async fn account_verify_recovery(state: State<'_, AccountState>, input: VerifyArgs) -> Result<String, AccountError> {
    state.verify_recovery(input.link.as_deref(), input.email.as_deref(), input.code.as_deref()).await
}

#[tauri::command]
pub async fn account_complete_password_reset(state: State<'_, AccountState>, new_password: String) -> Result<(), AccountError> {
    state.complete_password_reset(&new_password).await
}

#[tauri::command]
pub async fn account_sign_out(state: State<'_, AccountState>) -> Result<SwitchResult, AccountError> {
    state.sign_out().await
}

#[tauri::command]
pub async fn account_update_name(state: State<'_, AccountState>, name: String) -> Result<String, AccountError> {
    state.update_name(&name).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePasswordInput {
    pub current_password: String,
    pub new_password: String,
}

#[tauri::command]
pub async fn account_change_password(state: State<'_, AccountState>, input: ChangePasswordInput) -> Result<(), AccountError> {
    state.change_password(&input.current_password, &input.new_password).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteInput {
    pub password: String,
    pub confirmation: String,
    /// ATL-065: apagar também os dados desta conta neste computador (na próxima partida).
    #[serde(default)]
    pub erase_local: bool,
}

#[tauri::command]
pub async fn account_delete(state: State<'_, AccountState>, input: DeleteInput) -> Result<SwitchResult, AccountError> {
    state.delete_account(&input.password, &input.confirmation, input.erase_local).await
}

#[tauri::command]
pub fn account_finish_welcome(state: State<'_, AccountState>) -> Result<(), AccountError> {
    state.finish_welcome()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigInput {
    pub url: String,
    pub anon_key: String,
}

#[tauri::command]
pub fn account_save_config(state: State<'_, AccountState>, input: ConfigInput) -> Result<(), AccountError> {
    state.save_config(&input.url, &input.anon_key)
}

#[tauri::command]
pub fn account_clear_config(state: State<'_, AccountState>) -> Result<(), AccountError> {
    state.clear_config()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalDataInfo {
    pub local: DataSummary,
    pub local_dir: String,
    /// Dados que a conta ativa já tem neste PC (`None` no modo local).
    pub account_total: Option<i64>,
    pub migrations: Vec<MigrationRecord>,
    pub can_migrate: bool,
    pub reason: Option<String>,
    pub labels: Vec<(String, String)>,
}

#[tauri::command]
pub fn account_local_data(state: State<'_, AccountState>, db: State<'_, DbState>) -> Result<LocalDataInfo, AccountError> {
    let local = migration::summarize(&state.root.join("atlas.db"), &state.root.join("library"));
    let reg = state.registry_snapshot();
    let (account_total, migrations, reason) = match &state.active {
        ProfileId::Local => (None, reg.migrations.clone(), Some("Entre numa conta para copiar os dados locais para ela.".to_string())),
        ProfileId::Account(id) => {
            let n = crate::db::with_db(&db, |c| Ok(migration::total(&migration::count_rows(c)))).map_err(AccountError::local)?;
            let done = reg.migrations.iter().find(|m| &m.to == id);
            let reason = if local.total == 0 {
                Some("Não há dados no modo local para copiar.".to_string())
            } else if let Some(m) = done {
                Some(format!("Os dados locais já foram copiados para esta conta em {}.", m.at))
            } else if n > 0 {
                Some("Esta conta já tem dados neste computador; a cópia só é feita para uma conta vazia, para não duplicar materiais.".to_string())
            } else {
                None
            };
            (Some(n), reg.migrations.iter().filter(|m| &m.to == id).cloned().collect(), reason)
        }
    };
    Ok(LocalDataInfo {
        can_migrate: reason.is_none(),
        local,
        local_dir: state.root.to_string_lossy().into_owned(),
        account_total,
        migrations,
        reason,
        labels: migration::USER_TABLES.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
    })
}

/// Copia os dados do modo local para a conta conectada (só com confirmação explícita).
#[tauri::command]
pub async fn account_migrate_local(app: AppHandle, confirmed: bool) -> Result<MigrationReport, AccountError> {
    if !confirmed {
        return Err(AccountError::invalid_input("Confirme que deseja copiar os dados locais para esta conta."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AccountState>();
        let account_id = state.active.account_id().ok_or_else(AccountError::not_signed_in)?.to_string();
        if state.registry_snapshot().migrations.iter().any(|m| m.to == account_id) {
            return Err(AccountError::local("Os dados locais já foram copiados para esta conta."));
        }
        if state.migrating.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() {
            return Err(AccountError::busy());
        }
        let result = (|| {
            let db = app.state::<DbState>();
            let plan = migration::Plan {
                source_db: state.root.join("atlas.db"),
                source_library: state.root.join("library"),
                source_backups: state.root.join("backups"),
                target_dir: profiles::account_dir(&state.root, &account_id).map_err(AccountError::local)?,
            };
            let report = migration::migrate(&plan, &db.0, &migration::no_hook).map_err(AccountError::local)?;
            state.record_migration(MigrationRecord {
                id: crate::db::new_id(),
                from: "local".into(),
                to: account_id.clone(),
                at: chrono::Utc::now().to_rfc3339(),
                backup_path: report.backup_path.clone(),
                total: report.total,
                counts: report.counts.clone(),
                library_files: report.library_files,
            })?;
            Ok(report)
        })();
        state.migrating.store(false, Ordering::SeqCst);
        result
    })
    .await
    .map_err(|_| AccountError::local("Falha interna isolada durante a cópia. Os dados locais não foram alterados."))?
}
