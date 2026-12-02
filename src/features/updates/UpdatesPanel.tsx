import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, RotateCcw } from "lucide-react";
import { api } from "@/services/api";
import { t } from "@/i18n/pt-BR";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { formatDate, isTauri } from "@/lib/utils";
import { toPublicVersion } from "@/lib/versionLabel";
import type { UpdateHistoryItem } from "@/types/v2";

type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "upToDate" }
  | { kind: "available"; version: string; notes: string; date?: string }
  | { kind: "downloading"; progress: number }
  | { kind: "ready"; version: string }
  | { kind: "error"; message: string }
  | { kind: "setupNeeded" };

export function UpdatesPanel() {
  const copy = t().updates;
  const toast = useToast();
  const [installed, setInstalled] = useState("…");
  const [autoCheck, setAutoCheck] = useState(false);
  const [lastCheck, setLastCheck] = useState<string | null>(null);
  const [history, setHistory] = useState<UpdateHistoryItem[]>([]);
  const [state, setState] = useState<UpdateState>({ kind: "idle" });

  const refreshMeta = useCallback(async () => {
    // Sempre rótulo público (0.5.2.2) — nunca o semver interno do instalador (0.5.7).
    setInstalled(toPublicVersion(await api.getAppVersion()));
    const auto = await api.getSetting("auto_check_updates");
    setAutoCheck(auto === "true");
    setLastCheck(await api.getSetting("last_update_check"));
    setHistory(await api.listUpdateHistory());
  }, []);

  const check = useCallback(async () => {
    setState({ kind: "checking" });
    const now = new Date().toISOString();
    await api.setSetting("last_update_check", now);
    setLastCheck(now);

    if (!isTauri()) {
      setState({ kind: "setupNeeded" });
      await api.logUpdateCheck({
        fromVersion: installed,
        status: "browser_preview",
        notes: "Verificação indisponível no modo navegador",
      });
      await refreshMeta();
      return;
    }

    try {
      const { check: checkUpdate } = await import("@tauri-apps/plugin-updater");
      const update = await checkUpdate();
      if (!update) {
        setState({ kind: "upToDate" });
        await api.logUpdateCheck({
          fromVersion: installed,
          toVersion: installed,
          status: "up_to_date",
        });
        toast.push(copy.upToDate);
      } else {
        const publicVer = toPublicVersion(update.version, update.body);
        setState({
          kind: "available",
          version: publicVer,
          notes: update.body ?? "",
          date: update.date,
        });
        await api.logUpdateCheck({
          fromVersion: installed,
          toVersion: publicVer,
          notes: update.body ?? undefined,
          status: "available",
        });
        toast.push(`${copy.available}: ${publicVer}`, "info");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Missing release manifest / network — expected until first published release
      if (
        message.includes("404") ||
        message.includes("Could not fetch") ||
        message.includes("error sending request") ||
        message.includes("latest.json")
      ) {
        setState({ kind: "setupNeeded" });
        await api.logUpdateCheck({
          fromVersion: installed,
          status: "setup_needed",
          notes: message,
        });
      } else {
        setState({ kind: "error", message });
        await api.logUpdateCheck({
          fromVersion: installed,
          status: "error",
          notes: message,
        });
      }
    }
    await refreshMeta();
  }, [copy.available, copy.upToDate, installed, refreshMeta, toast]);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (autoCheck && isTauri()) {
      const tmr = setTimeout(() => void check(), 800);
      return () => clearTimeout(tmr);
    }
  }, [autoCheck]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadAndInstall = async () => {
    if (!isTauri() || state.kind !== "available") return;
    setState({ kind: "downloading", progress: 0 });
    try {
      const { check: checkUpdate } = await import("@tauri-apps/plugin-updater");
      const update = await checkUpdate();
      if (!update) {
        setState({ kind: "upToDate" });
        return;
      }
      let downloaded = 0;
      let total = 0;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await update.downloadAndInstall((event: any) => {
        if (event?.event === "Started") {
          total = event.data?.contentLength ?? 0;
        } else if (event?.event === "Progress") {
          downloaded += event.data?.chunkLength ?? 0;
          const pct = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
          setState({ kind: "downloading", progress: pct });
        } else if (event?.event === "Finished") {
          setState({ kind: "downloading", progress: 100 });
        }
      });
      const publicVer = toPublicVersion(update.version, update.body);
      setState({ kind: "ready", version: publicVer });
      await api.logUpdateCheck({
        fromVersion: installed,
        toVersion: publicVer,
        status: "installed",
        notes: "Aguardando reinício",
      });
      toast.push(`Atualização ${publicVer} instalada. Reinicie o Atlas.`, "info");
      await refreshMeta();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setState({ kind: "error", message });
      await api.logUpdateCheck({
        fromVersion: installed,
        status: "error",
        notes: message,
      });
      toast.push(message, "error");
    }
  };

  const restart = async () => {
    if (!isTauri()) return;
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  };

  const latestLabel =
    state.kind === "available"
      ? state.version
      : state.kind === "ready"
        ? state.version
        : state.kind === "upToDate"
          ? installed
          : "—";

  return (
    <section className="space-y-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
      <div>
        <h2 className="text-sm font-semibold">{copy.title}</h2>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          Atualize o Atlas sem abrir o terminal. Os dados acadêmicos permanecem intactos.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-[var(--color-bg-soft)] px-3 py-2">
          <div className="text-[11px] text-[var(--color-text-faint)]">{copy.current}</div>
          <div className="font-mono text-sm">{installed}</div>
        </div>
        <div className="rounded-lg bg-[var(--color-bg-soft)] px-3 py-2">
          <div className="text-[11px] text-[var(--color-text-faint)]">{copy.latest}</div>
          <div className="font-mono text-sm">{latestLabel}</div>
        </div>
      </div>

      <div className="text-xs text-[var(--color-text-muted)]">
        {copy.lastCheck}: {lastCheck ? formatDate(lastCheck, "dd/MM/yyyy HH:mm") : "Nunca"}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={autoCheck}
          onChange={async (e) => {
            setAutoCheck(e.target.checked);
            await api.setSetting("auto_check_updates", e.target.checked ? "true" : "false");
          }}
        />
        {copy.auto}
      </label>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={state.kind === "checking" || state.kind === "downloading"}
          onClick={() => void check()}
        >
          <RefreshCw size={14} /> {copy.check}
        </Button>
        <Button
          disabled={state.kind !== "available"}
          onClick={() => void downloadAndInstall()}
        >
          <Download size={14} /> {copy.download}
        </Button>
        {(state.kind === "ready" || state.kind === "available") && (
          <Button onClick={() => void restart()}>
            <RotateCcw size={14} /> {copy.restart}
          </Button>
        )}
      </div>

      {state.kind === "checking" && (
        <p className="text-sm text-[var(--color-text-muted)]">Verificando…</p>
      )}
      {state.kind === "upToDate" && (
        <Badge tone="success">{copy.upToDate}</Badge>
      )}
      {state.kind === "available" && (
        <div className="space-y-2 rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] p-3">
          <div className="text-sm font-medium">
            {copy.available}: <span className="font-mono">{state.version}</span>
          </div>
          {state.notes && (
            <div>
              <div className="mb-1 text-xs font-medium">{copy.notes}</div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-xs">{state.notes}</pre>
            </div>
          )}
        </div>
      )}
      {state.kind === "downloading" && (
        <div>
          <div className="mb-1 text-xs">{copy.progress}: {state.progress}%</div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
            <div
              className="h-full bg-[var(--color-accent)] transition-all"
              style={{ width: `${state.progress}%` }}
            />
          </div>
        </div>
      )}
      {state.kind === "ready" && (
        <Badge tone="success">Instalação concluída — reinicie para aplicar {state.version}</Badge>
      )}
      {state.kind === "error" && (
        <p className="text-sm text-[var(--color-danger)]">{state.message}</p>
      )}
      {state.kind === "setupNeeded" && (
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-xs text-[var(--color-text-muted)]">
          <p className="mb-2 font-medium text-[var(--color-text)]">{copy.setupNeeded}</p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              Gere uma chave de assinatura uma vez:{" "}
              <code className="font-mono">npx tauri signer generate -w ~/.tauri/atlas.key</code>
            </li>
            <li>
              Guarde a chave privada fora do repositório e configure{" "}
              <code className="font-mono">TAURI_SIGNING_PRIVATE_KEY</code> ao publicar.
            </li>
            <li>
              Publique um GitHub Release em{" "}
              <code className="font-mono">LILLPIGGS/atlas-os</code> com o instalador e{" "}
              <code className="font-mono">latest.json</code> gerados pelo{" "}
              <code className="font-mono">tauri build</code>.
            </li>
            <li>
              Detalhes em <code className="font-mono">docs/UPDATES.md</code>.
            </li>
          </ol>
        </div>
      )}

      <div>
        <div className="mb-2 text-sm font-medium">{copy.history}</div>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--color-text-muted)]">Nenhuma verificação registrada.</p>
        ) : (
          <ul className="max-h-40 space-y-1 overflow-auto text-xs">
            {history.map((h) => (
              <li
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--color-bg-soft)] px-2 py-1.5"
              >
                <span>
                  {h.fromVersion ?? "?"} → {h.toVersion ?? "—"} · {h.status}
                </span>
                <span className="text-[var(--color-text-faint)]">
                  {formatDate(h.checkedAt, "dd/MM HH:mm")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Discreet banner when an update was previously detected. */
export function UpdateBanner({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    api.getSetting("update_available_version").then((v) => setShow(!!v));
  }, []);
  if (!show) return null;
  return (
    <button
      onClick={onOpen}
      className="w-full border-b border-[var(--color-border-subtle)] bg-[var(--color-accent-soft)] px-4 py-1.5 text-left text-xs text-[var(--color-accent)]"
    >
      Nova versão disponível — abra Configurações → Atualizações
    </button>
  );
}
