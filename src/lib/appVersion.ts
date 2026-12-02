export const APP_VERSION = "0.5.2.2";
export const APP_VERSION_NAME = "Stability & AI Response Refinement";
export const APP_FULL_LABEL = `ATLAS ${APP_VERSION} — ${APP_VERSION_NAME}`;
/**
 * Semver interno do instalador/updater (Tauri/Cargo — só 3 números).
 * Nunca mostrar isto na UI: a versão pública é sempre APP_VERSION (0.5.2.2).
 * 0.5.7 > artefato já publicado Atlas_0.5.6 (tag v0.5.2.2 antiga).
 */
export const APP_SEMVER = "0.5.7";
