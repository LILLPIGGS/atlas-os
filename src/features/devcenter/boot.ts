/**
 * Partida do canal Test: telemetria (Debug Console / Performance Monitor) e sincronização
 * das feature flags com o devcenter.db. Importado dinamicamente por `main.tsx` só quando
 * `__ATLAS_CHANNEL__ === "test"`; na build Stable o import é removido em tempo de compilação.
 */
import { isTauri } from "@/lib/utils";
import { devApi } from "./devApi";
import { applyOverrides } from "./flags";
import { devLog, installTelemetry } from "./telemetry";

export async function bootTestChannel(): Promise<void> {
  if (!isTauri()) return;
  installTelemetry();
  try {
    applyOverrides(await devApi.flagsGet());
  } catch (e) {
    devLog("WARNING", "flags", "boot", "Não foi possível ler as feature flags; usando a cópia local.", e);
  }
}
