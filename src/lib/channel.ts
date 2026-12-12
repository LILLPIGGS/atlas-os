/**
 * Canal de compilação do Atlas (0.5.3 — Developer Edition).
 *
 * `IS_TEST_CHANNEL` é uma constante de compilação: na build oficial ela vale `false` e todo
 * código protegido por `if (IS_TEST_CHANNEL)` (Developer Center, telemetria, atualizador
 * local) é removido do pacote. Nunca transforme isto em configuração de usuário.
 */
export type AtlasChannel = "stable" | "test";

export const ATLAS_CHANNEL: AtlasChannel = __ATLAS_CHANNEL__;
export const IS_TEST_CHANNEL = __ATLAS_CHANNEL__ === "test";

export const BUILD_INFO = __ATLAS_BUILD__;

/** Nome público da edição experimental. */
export const TEST_EDITION_LABEL = "0.5.5 — Developer Edition";

/** "build 12 · a1b2c3d" (ou "build não informada"), para selos e relatórios. */
export function buildLabel(info: { number: number | null; commit: string | null } = BUILD_INFO): string {
  const num = info.number != null ? `build ${info.number}` : "build não informada";
  return info.commit ? `${num} · ${info.commit}` : num;
}
