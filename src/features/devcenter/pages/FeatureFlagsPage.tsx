import { useCallback, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { devApi, type FlagChange } from "../devApi";
import { FLAG_CATALOG, applyOverrides, isFlagEnabled, subscribeFlags } from "../flags";
import { DevCard, Pill, errorText, fmtWhen, type Tone } from "../ui";

const STAGE_TONE: Record<string, Tone> = { experimental: "warn", "em desenvolvimento": "info", "estável no Test": "ok" };

export function FeatureFlagsPage() {
  const toast = useToast();
  const [, setTick] = useState(0);
  const [changes, setChanges] = useState<FlagChange[]>([]);
  const [restartNeeded, setRestartNeeded] = useState<string[]>([]);

  const sync = useCallback(async () => {
    try {
      applyOverrides(await devApi.flagsGet());
      setChanges(await devApi.flagChanges());
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void sync();
    return subscribeFlags(() => setTick((t) => t + 1));
  }, [sync]);

  const toggle = async (key: string, enabled: boolean, requiresRestart: boolean) => {
    try {
      await devApi.flagSet(key, enabled);
      await sync();
      if (requiresRestart) setRestartNeeded((r) => [...new Set([...r, key])]);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const reset = async () => {
    if (!window.confirm("Restaurar todas as flags para o padrão?")) return;
    try {
      await devApi.flagsReset();
      await sync();
      setRestartNeeded(FLAG_CATALOG.filter((f) => f.requiresRestart).map((f) => f.key));
      toast.push("Flags restauradas para o padrão.");
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <DevCard
        title="Funcionalidades experimentais"
        actions={
          <Button size="sm" variant="ghost" onClick={() => void reset()}>
            <RotateCcw size={14} /> Restaurar padrões
          </Button>
        }
      >
        <p className="mb-3 text-xs text-[var(--color-text-muted)]">
          Valem somente no Atlas Test. Na compilação oficial todas ficam desligadas e o Developer Center não existe.
        </p>
        {restartNeeded.length > 0 && (
          <div className="mb-3 rounded-md border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 p-2 text-xs text-[var(--color-warning)]">
            Reinicie o Atlas Test para aplicar: {restartNeeded.join(", ")}.
          </div>
        )}
        <ul className="divide-y divide-[var(--color-border-subtle)]">
          {FLAG_CATALOG.map((f) => {
            const on = isFlagEnabled(f.key);
            return (
              <li key={f.key} className="flex items-start gap-3 py-3">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{f.label}</span>
                    <Pill tone={STAGE_TONE[f.stage]}>{f.stage}</Pill>
                    {f.requiresRestart && <Pill tone="warn">exige reinício</Pill>}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">{f.description}</p>
                  <code className="text-[11px] text-[var(--color-text-faint)]">
                    {f.key} · padrão {f.defaultOn ? "ligado" : "desligado"}
                  </code>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={on}
                    onChange={(e) => void toggle(f.key, e.target.checked, f.requiresRestart)}
                    aria-label={f.label}
                  />
                  {on ? "Ligado" : "Desligado"}
                </label>
              </li>
            );
          })}
        </ul>
      </DevCard>
      <DevCard title="Histórico de alterações">
        {changes.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma alteração registrada.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {changes.map((c) => (
              <li key={c.id} className="flex gap-2">
                <span className="text-[var(--color-text-faint)]">{fmtWhen(c.ts)}</span>
                <span>{c.action === "reset" ? "Todas restauradas ao padrão" : `${c.key} → ${c.enabled ? "ligada" : "desligada"}`}</span>
              </li>
            ))}
          </ul>
        )}
      </DevCard>
    </div>
  );
}
