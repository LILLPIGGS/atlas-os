export const APP_VERSION = "0.5.5";
export const APP_VERSION_NAME = "Mini Atlas";
export const APP_FULL_LABEL = `ATLAS ${APP_VERSION} — ${APP_VERSION_NAME}`;
/**
 * Semver interno do instalador/updater (Tauri/Cargo — só 3 números).
 * Nunca mostrar isto na UI: a versão pública é sempre APP_VERSION.
 * 0.5.12 > 0.5.11 (instalador da 0.5.4.1). A 0.5.5 sai no Stable com o Mini Atlas e sem contas (decisão do
 * usuário, 2026-12-12); as contas ficam para a 0.6.0. O Atlas Test b12 usou 0.6.0 só no canal de testes.
 * A tag v0.5.3 já existia no GitHub (aponta para a 0.5.2.1) e não é reusada.
 */
export const APP_SEMVER = "0.5.12";
