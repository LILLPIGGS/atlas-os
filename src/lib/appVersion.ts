export const APP_VERSION = "0.5.2.6";
export const APP_VERSION_NAME = "Study Flow & Stability";
export const APP_FULL_LABEL = `ATLAS ${APP_VERSION} — ${APP_VERSION_NAME}`;
/**
 * Semver interno do instalador/updater (Tauri/Cargo — só 3 números).
 * Nunca mostrar isto na UI: a versão pública é sempre APP_VERSION (0.5.2.6).
 * 0.5.9 > 0.5.8 (instalador da 0.5.2.5).
 */
export const APP_SEMVER = "0.5.9";
