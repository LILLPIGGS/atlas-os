/**
 * Elementos do Atlas Test que aparecem fora do Developer Center (selo da build e HUD de
 * desempenho). Carregado sob demanda e só no canal Test: o Atlas Stable nunca importa este módulo.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { ipcInFlight } from "@/lib/ipcTelemetry";
import { BUILD_INFO, buildLabel } from "@/lib/channel";
import { isFlagEnabled, subscribeFlags } from "./flags";
import { ipcStats } from "./telemetry";
import { fmtMs } from "./ui";

export function useFlag(key: string): boolean {
  return useSyncExternalStore(subscribeFlags, () => isFlagEnabled(key));
}

/** Selo "TEST · build N" na barra superior (flag ui.build-badge). */
export function TestBuildBadge() {
  const on = useFlag("ui.build-badge");
  if (!on) return null;
  return (
    <Link
      to="/dev"
      title="Atlas Test — abrir o Developer Center"
      className="inline-flex items-center gap-1.5 rounded-md bg-[#6a4ce6]/15 px-2 py-1 text-[11px] font-semibold text-[#8b73f0] hover:bg-[#6a4ce6]/25"
    >
      <FlaskConical size={12} />
      TEST · {buildLabel(BUILD_INFO)}
    </Link>
  );
}

/** HUD flutuante com números reais da sessão (flag dev.perf-hud). */
export function PerfHud() {
  const on = useFlag("dev.perf-hud");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
  if (!on) return null;
  void tick;
  const events = ipcStats();
  const last = events.slice(-50);
  const slow = last.filter((e) => e.ms >= 300).length;
  const avg = last.length ? last.reduce((a, e) => a + e.ms, 0) / last.length : null;
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-50 rounded-lg bg-black/75 px-3 py-2 font-mono text-[11px] leading-5 text-white shadow-lg">
      <div>IPC em andamento: {ipcInFlight().length}</div>
      <div>
        últimas {last.length}: média {fmtMs(avg)} · lentas {slow}
      </div>
      {heap != null && <div>heap JS: {(heap / 1048576).toFixed(1)} MB</div>}
    </div>
  );
}
