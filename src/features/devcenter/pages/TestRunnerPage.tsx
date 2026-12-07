import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { devApi, type SuiteInfo, type TestRun } from "../devApi";
import { DevCard, Pill, RUN_LABEL, errorText, fmtMs, fmtWhen, runTone } from "../ui";

export function TestRunnerPage() {
  const toast = useToast();
  const [suites, setSuites] = useState<SuiteInfo[]>([]);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [detail, setDetail] = useState<TestRun | null>(null);

  const load = useCallback(async () => {
    try {
      setSuites(await devApi.testSuites());
      setRuns(await devApi.testRuns(40));
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const running = runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), 1500);
    return () => clearInterval(t);
  }, [running, load]);

  const start = async (suite: string) => {
    try {
      await devApi.testRun(suite);
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const showDetail = async (id: string) => {
    try {
      setDetail(await devApi.testRunGet(id));
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const latest = (suite: string) => runs.find((r) => r.suite === suite);

  return (
    <div className="space-y-4">
      <DevCard
        title="Suítes predefinidas"
        actions={
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            <RefreshCw size={14} /> Atualizar
          </Button>
        }
      >
        <p className="mb-3 text-xs text-[var(--color-text-muted)]">
          Só comandos fixos e controlados — não há terminal livre. Suítes externas usam o repositório e as ferramentas
          (Node, Rust) desta máquina; as internas rodam dentro do Atlas Test. Uma execução por vez.
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          {suites.map((s) => {
            const last = latest(s.id);
            return (
              <div key={s.id} className="flex items-start gap-3 rounded-lg border border-[var(--color-border-subtle)] p-3">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{s.label}</span>
                    <Pill tone={s.kind === "internal" ? "info" : "muted"}>{s.kind === "internal" ? "interna" : "externa"}</Pill>
                    {last && <Pill tone={runTone(last.status)}>{RUN_LABEL[last.status] ?? last.status}</Pill>}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">{s.description}</p>
                  {!s.available && <p className="mt-1 text-xs text-[var(--color-warning)]">{s.unavailableReason}</p>}
                  {last?.summary && (
                    <p className="mt-1 text-xs">
                      {last.summary} <span className="text-[var(--color-text-faint)]">· {fmtMs(last.durationMs)} · {fmtWhen(last.finishedAt ?? last.startedAt)}</span>
                    </p>
                  )}
                </div>
                <Button size="sm" variant="primary" disabled={!s.available || running} onClick={() => void start(s.id)}>
                  <Play size={14} /> Executar
                </Button>
              </div>
            );
          })}
        </div>
      </DevCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <DevCard title="Histórico de execuções">
          {runs.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhuma execução ainda.</p>
          ) : (
            <ul className="max-h-[50vh] divide-y divide-[var(--color-border-subtle)] overflow-auto">
              {runs.map((r) => (
                <li key={r.id}>
                  <button type="button" className="flex w-full items-center gap-2 px-1 py-1.5 text-left text-xs hover:bg-[var(--color-bg-soft)]" onClick={() => void showDetail(r.id)}>
                    <Pill tone={runTone(r.status)}>{RUN_LABEL[r.status] ?? r.status}</Pill>
                    <span className="font-medium">{r.suite}</span>
                    <span className="truncate text-[var(--color-text-muted)]">{r.summary}</span>
                    <span className="ml-auto shrink-0 text-[var(--color-text-faint)]">{fmtWhen(r.startedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DevCard>
        <DevCard title={detail ? `Saída — ${detail.suite}` : "Saída"}>
          {!detail ? (
            <p className="text-sm text-[var(--color-text-muted)]">Escolha uma execução para ver o resultado completo.</p>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap gap-2">
                <Pill tone={runTone(detail.status)}>{RUN_LABEL[detail.status] ?? detail.status}</Pill>
                <span>duração {fmtMs(detail.durationMs)}</span>
                <span>código {detail.exitCode ?? "—"}</span>
                <span>commit {detail.repoCommit ?? "—"}</span>
                <span>build {detail.buildNumber ?? "—"}</span>
              </div>
              <div>{detail.summary}</div>
              <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap rounded bg-[var(--color-bg)] p-2 font-mono text-[11px]">
                {detail.output || "(sem saída)"}
              </pre>
            </div>
          )}
        </DevCard>
      </div>
    </div>
  );
}
