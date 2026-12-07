import { useCallback, useEffect, useMemo, useState } from "react";
import { Cpu, Database, Gauge, Hourglass, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ipcInFlight, type IpcEvent } from "@/lib/ipcTelemetry";
import { devApi, type PerfSnapshot } from "../devApi";
import { DOCUMENT_COMMANDS, IATLAS_COMMANDS, ipcStats, routeStats, type RouteTiming } from "../telemetry";
import { DevCard, Stat, errorText, fmtBytes, fmtMs } from "../ui";

type Agg = { cmd: string; count: number; errors: number; avg: number; p95: number; max: number };

export function aggregate(events: IpcEvent[]): Agg[] {
  const by = new Map<string, IpcEvent[]>();
  for (const e of events) by.set(e.cmd, [...(by.get(e.cmd) ?? []), e]);
  return [...by.entries()]
    .map(([cmd, list]) => {
      const ms = list.map((e) => e.ms).sort((a, b) => a - b);
      return {
        cmd,
        count: list.length,
        errors: list.filter((e) => !e.ok).length,
        avg: ms.reduce((a, n) => a + n, 0) / ms.length,
        p95: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))],
        max: ms[ms.length - 1],
      };
    })
    .sort((a, b) => b.p95 - a.p95);
}

/**
 * A atualização automática (a cada 2 s) não mede o banco: mantém a última medição real em vez
 * de apagar a tabela de latência (validação da build 1: a tabela sumia 2 s depois de abrir).
 */
export function mergeSnapshot(prev: PerfSnapshot | null, next: PerfSnapshot, probedDb: boolean): PerfSnapshot {
  return probedDb || !prev ? next : { ...next, dbProbes: prev.dbProbes };
}

export function PerformancePage() {
  const [snap, setSnap] = useState<PerfSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<IpcEvent[]>([]);
  const [routes, setRoutes] = useState<RouteTiming[]>([]);
  const [inFlight, setInFlight] = useState(ipcInFlight());

  const refresh = useCallback(async (probeDb: boolean) => {
    try {
      const next = await devApi.perfSnapshot(probeDb);
      setSnap((prev) => mergeSnapshot(prev, next, probeDb));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
    setEvents(ipcStats());
    setRoutes(routeStats());
  }, []);

  useEffect(() => {
    void refresh(true);
    const t = setInterval(() => {
      void refresh(false);
      setInFlight(ipcInFlight());
    }, 2000);
    return () => clearInterval(t);
  }, [refresh]);

  const agg = useMemo(() => aggregate(events), [events]);
  const docs = agg.filter((a) => DOCUMENT_COMMANDS.has(a.cmd));
  const iatlas = agg.filter((a) => IATLAS_COMMANDS.has(a.cmd));
  const bottlenecks = agg.filter((a) => a.p95 >= 300 && !IATLAS_COMMANDS.has(a.cmd)).slice(0, 5);
  const routeAgg = useMemo(() => {
    const by = new Map<string, RouteTiming[]>();
    for (const r of routes) by.set(r.route, [...(by.get(r.route) ?? []), r]);
    return [...by.entries()].map(([route, list]) => {
      const ready = list.map((r) => r.readyMs).filter((v): v is number => v != null);
      return {
        route,
        count: list.length,
        paint: list.reduce((a, r) => a + r.paintMs, 0) / list.length,
        ready: ready.length ? ready.reduce((a, n) => a + n, 0) / ready.length : null,
      };
    });
  }, [routes]);

  const m = snap?.memory;

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Memória (Atlas + WebView2)"
          value={m?.supported ? fmtBytes(m.totalWorkingSetBytes) : "indisponível"}
          hint={m?.supported ? `privada ${fmtBytes(m.totalPrivateBytes)} · ${m.processes.length} processo(s)` : undefined}
        />
        <Stat label="Inicialização" value={fmtMs(snap?.startupMs)} hint="do início do processo até a primeira tela" />
        <Stat label="Em execução há" value={fmtMs(snap?.uptimeMs)} />
        <Stat label="Operações em andamento" value={inFlight.length} hint={inFlight.map((o) => o.cmd).join(", ") || "nenhuma"} tone={inFlight.length > 3 ? "warn" : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DevCard
          title="Latência do banco (medida agora)"
          icon={<Database size={16} />}
          actions={
            <Button size="sm" variant="ghost" onClick={() => void refresh(true)}>
              <RefreshCw size={14} /> Medir de novo
            </Button>
          }
        >
          <table className="w-full text-xs">
            <tbody>
              {snap?.dbProbes.map((p) => (
                <tr key={p.label} className="border-b border-[var(--color-border-subtle)] last:border-0">
                  <td className="py-1">{p.label}</td>
                  <td className="py-1 text-right text-[var(--color-text-muted)]">{p.rows} linhas</td>
                  <td className={`py-1 text-right font-mono ${p.ms > 100 ? "text-[var(--color-warning)]" : ""}`}>{fmtMs(p.ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DevCard>

        <DevCard title="Processos (memória)" icon={<Cpu size={16} />}>
          <table className="w-full text-xs">
            <tbody>
              {m?.processes.map((p) => (
                <tr key={p.pid} className="border-b border-[var(--color-border-subtle)] last:border-0">
                  <td className="py-1">{p.name}</td>
                  <td className="py-1 text-[var(--color-text-faint)]">pid {p.pid}</td>
                  <td className="py-1 text-right font-mono">{fmtBytes(p.workingSetBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DevCard>

        <DevCard title="Tempo de carregamento das telas" icon={<Hourglass size={16} />}>
          {routeAgg.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Navegue pelo Atlas Test para medir.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--color-text-faint)]">
                  <th className="py-1 font-normal">Tela</th>
                  <th className="py-1 text-right font-normal">Visitas</th>
                  <th className="py-1 text-right font-normal">1ª pintura</th>
                  <th className="py-1 text-right font-normal">Dados carregados</th>
                </tr>
              </thead>
              <tbody>
                {routeAgg.map((r) => (
                  <tr key={r.route} className="border-t border-[var(--color-border-subtle)]">
                    <td className="py-1 font-mono">{r.route}</td>
                    <td className="py-1 text-right">{r.count}</td>
                    <td className="py-1 text-right font-mono">{fmtMs(r.paint)}</td>
                    <td className="py-1 text-right font-mono">{fmtMs(r.ready)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[11px] text-[var(--color-text-faint)]">
            "Dados carregados" = da navegação até não haver chamadas ao banco em andamento por 100 ms.
          </p>
        </DevCard>

        <DevCard title="Gargalos, documentos e IATLAS" icon={<Gauge size={16} />}>
          <div className="space-y-3 text-xs">
            <Section title="Possíveis gargalos (p95 ≥ 300 ms)" rows={bottlenecks} empty="Nenhum comando lento até agora." />
            <Section title="Processamento de documentos" rows={docs} empty="Nenhum PDF processado nesta sessão." />
            <Section title="Tempo de resposta da IATLAS" rows={iatlas} empty="Nenhuma resposta da IATLAS nesta sessão." />
          </div>
        </DevCard>
      </div>

      <DevCard title={`Chamadas IPC nesta sessão (${events.length})`}>
        <div className="max-h-[40vh] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[var(--color-bg-elevated)] text-left text-[var(--color-text-faint)]">
              <tr>
                <th className="py-1 font-normal">Comando</th>
                <th className="py-1 text-right font-normal">Chamadas</th>
                <th className="py-1 text-right font-normal">Falhas</th>
                <th className="py-1 text-right font-normal">Média</th>
                <th className="py-1 text-right font-normal">p95</th>
                <th className="py-1 text-right font-normal">Máx.</th>
              </tr>
            </thead>
            <tbody>
              {agg.map((a) => (
                <tr key={a.cmd} className="border-t border-[var(--color-border-subtle)]">
                  <td className="py-1 font-mono">{a.cmd}</td>
                  <td className="py-1 text-right">{a.count}</td>
                  <td className={`py-1 text-right ${a.errors ? "text-[var(--color-danger)]" : ""}`}>{a.errors}</td>
                  <td className="py-1 text-right font-mono">{fmtMs(a.avg)}</td>
                  <td className="py-1 text-right font-mono">{fmtMs(a.p95)}</td>
                  <td className="py-1 text-right font-mono">{fmtMs(a.max)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DevCard>
    </div>
  );
}

function Section({ title, rows, empty }: { title: string; rows: Agg[]; empty: string }) {
  return (
    <div>
      <div className="mb-1 font-medium">{title}</div>
      {rows.length === 0 ? (
        <div className="text-[var(--color-text-muted)]">{empty}</div>
      ) : (
        rows.map((r) => (
          <div key={r.cmd} className="flex justify-between font-mono">
            <span>{r.cmd}</span>
            <span>
              {r.count}× · média {fmtMs(r.avg)} · p95 {fmtMs(r.p95)}
            </span>
          </div>
        ))
      )}
    </div>
  );
}
