export const APP_VERSION = "0.5.4.1";
export const APP_VERSION_NAME = "Math & Formulas";
export const APP_FULL_LABEL = `ATLAS ${APP_VERSION} — ${APP_VERSION_NAME}`;
/**
 * Semver interno do instalador/updater (Tauri/Cargo — só 3 números).
 * Nunca mostrar isto na UI: a versão pública é sempre APP_VERSION (0.5.4.1).
 * 0.5.11 > 0.5.10 (instalador da 0.5.4). A tag v0.5.3 já existia no GitHub (aponta para a 0.5.2.1) e não é reusada.
 */
export const APP_SEMVER = "0.5.11";
