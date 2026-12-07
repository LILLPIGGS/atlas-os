import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Database, Download, ListChecks, RefreshCw, ToggleLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { devApi, type DevDashboard } from "../devApi";
import { FLAG_CATALOG, isFlagEnabled } from "../flags";
import { DevCard, Pill, RUN_LABEL, Stat, errorText, fmtBytes, fmtMs, fmtWhen, runTone } from "../ui";

const UPDATE_LABEL: Record<string, string> = {
  "install-started": "instalação iniciada",
  installed: "instalada",
  "install-failed": "falhou",
  "install-refused": "recusada",
};

export function DevDashboardPage() {
  const [data, setData] = useState<DevDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await devApi.dashboard());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [load]);

  if (error) return <p className="text-sm text-[var(--color-danger)]">Não foi possível ler o painel: {error}</p>;
  if (!data) return <p className="text-sm text-[var(--color-text-muted)]">Carregando…</p>;

  const b = data.build;
  const db = data.database;
  const dbOk = db.quickCheck === "ok" && db.schemaVersion === db.expectedSchemaVersion && !db.error;
  const activeFlags = FLAG_CATALOG.filter((f) => isFlagEnabled(f.key));
  const appState = data.recentCrashes.length > 0 ? "Com crashes registrados" : data.errors24h > 0 ? "Com erros recentes" : "Estável";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Versão" value={b.version} hint={`canal ${b.channel} · ${b.identifier}`} />
        <Stat
          label="Build"
          value={b.buildNumber != null ? `#${b.buildNumber}` : "não informada"}
          hint={b.commit ? `commit ${b.commit}${b.builtAt ? ` · ${fmtWhen(b.builtAt)}` : ""}` : "commit não informado"}
        />
        <Stat
          label="Estado do aplicativo"
          value={appState}
          tone={data.recentCrashes.length ? "bad" : data.errors24h ? "warn" : "ok"}
          hint={`em execução há ${fmtMs(data.uptimeMs)} · inicialização ${fmtMs(data.startupMs)}`}
        />
        <Stat
          label="Erros registrados"
          value={data.errorsTotal}
          tone={data.errors24h ? "warn" : undefined}
          hint={`${data.errors24h} erro(s) e ${data.warnings24h} aviso(s) nas últimas 24 h`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DevCard title="Banco de dados (Atlas Test)" icon={<Database size={16} />} actions={<Link to="/dev/database" className="text-xs text-[var(--color-accent)]">Abrir inspetor</Link>}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Integridade rápida" value={db.error ? "erro" : db.quickCheck} tone={dbOk ? "ok" : "bad"} />
            <Stat label="Esquema" value={`${db.schemaVersion} / ${db.expectedSchemaVersion}`} tone={db.schemaVersion === db.expectedSchemaVersion ? "ok" : "bad"} />
            <Stat label="Tamanho" value={fmtBytes(db.sizeBytes)} hint={`WAL ${fmtBytes(db.walBytes)} · ${db.tableCount} tabelas`} />
            <Stat label="Pasta de dados" value={<span className="text-xs font-normal">{data.dataDir}</span>} />
          </div>
        </DevCard>

        <DevCard title="Últimos testes" icon={<ListChecks size={16} />} actions={<Link to="/dev/tests" className="text-xs text-[var(--color-accent)]">Test Runner</Link>}>
          {data.lastTests.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhum teste executado neste Atlas Test ainda.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {data.lastTests.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <Pill tone={runTone(t.status)}>{RUN_LABEL[t.status] ?? t.status}</Pill>
                  <span className="font-medium">{t.suite}</span>
                  <span className="truncate text-xs text-[var(--color-text-muted)]">{t.summary}</span>
                  <span className="ml-auto shrink-0 text-xs text-[var(--color-text-faint)]">{fmtWhen(t.finishedAt ?? t.startedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </DevCard>

        <DevCard title="Últimos crashes" icon={<AlertTriangle size={16} />} actions={<Link to="/dev/console" className="text-xs text-[var(--color-accent)]">Debug Console</Link>}>
          {data.recentCrashes.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhum crash registrado.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.recentCrashes.map((c) => (
                <li key={c.id} className="rounded-md bg-[var(--color-bg)] p-2">
                  <div className="text-[var(--color-text-faint)]">{fmtWhen(c.ts)} · {c.source}</div>
                  <div className="text-[var(--color-danger)]">{c.message}</div>
                </li>
              ))}
            </ul>
          )}
        </DevCard>

        <DevCard title="Atualização e recursos experimentais" icon={<Download size={16} />}>
          <div className="space-y-3 text-sm">
            <div>
              <div className="text-xs text-[var(--color-text-faint)]">Última atualização local</div>
              {data.lastUpdate ? (
                <div>
                  {UPDATE_LABEL[data.lastUpdate.kind] ?? data.lastUpdate.kind} · build {data.lastUpdate.fromBuild ?? "?"} → {data.lastUpdate.toBuild ?? "?"} ·{" "}
                  {fmtWhen(data.lastUpdate.ts)}
                </div>
              ) : (
                <div className="text-[var(--color-text-muted)]">Nenhuma atualização local registrada.</div>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs text-[var(--color-text-faint)]">
                <ToggleLeft size={12} /> Funcionalidades experimentais ativas
              </div>
              {activeFlags.length === 0 ? (
                <div className="text-[var(--color-text-muted)]">Nenhuma.</div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {activeFlags.map((f) => (
                    <Pill key={f.key} tone="info">
                      {f.label}
                    </Pill>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DevCard>
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          <RefreshCw size={14} /> Atualizar agora
        </Button>
      </div>
    </div>
  );
}
