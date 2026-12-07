/** Peças visuais do Developer Center, no mesmo estilo do restante do Atlas. */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function DevCard({
  title,
  icon,
  actions,
  children,
  className,
}: {
  title?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4",
        className,
      )}
    >
      {(title || actions) && (
        <header className="mb-3 flex items-center gap-2">
          {icon && <span className="text-[var(--color-accent)]">{icon}</span>}
          {title && <h2 className="text-sm font-semibold text-[var(--color-text)]">{title}</h2>}
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </header>
      )}
      {children}
    </section>
  );
}

const TONES = {
  ok: "bg-[var(--color-success)]/15 text-[var(--color-success)]",
  warn: "bg-[var(--color-warning)]/15 text-[var(--color-warning)]",
  bad: "bg-[var(--color-danger)]/15 text-[var(--color-danger)]",
  info: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
  muted: "bg-[var(--color-bg-soft)] text-[var(--color-text-muted)]",
} as const;

export type Tone = keyof typeof TONES;

export function Pill({ tone = "muted", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", TONES[tone])}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg)] p-3">
      <div className="text-[11px] uppercase tracking-wide text-[var(--color-text-faint)]">{label}</div>
      <div
        className={cn(
          "mt-1 text-lg font-semibold",
          tone === "bad" && "text-[var(--color-danger)]",
          tone === "warn" && "text-[var(--color-warning)]",
          tone === "ok" && "text-[var(--color-success)]",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-xs text-[var(--color-text-muted)]">{hint}</div>}
    </div>
  );
}

export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });
}

export function levelTone(level: string): Tone {
  return level === "ERROR" ? "bad" : level === "WARNING" ? "warn" : "info";
}

export function runTone(status: string | undefined): Tone {
  switch (status) {
    case "passed":
      return "ok";
    case "failed":
    case "error":
      return "bad";
    case "running":
      return "info";
    case "interrupted":
      return "warn";
    default:
      return "muted";
  }
}

export const RUN_LABEL: Record<string, string> = {
  passed: "aprovado",
  failed: "falhou",
  error: "erro",
  running: "em andamento",
  interrupted: "interrompido",
};

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Salva texto num arquivo escolhido pelo usuário (diálogo do sistema). */
export async function saveTextWithDialog(defaultName: string, contents: string, ext: "md" | "json"): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { api } = await import("@/services/api");
  const path = await save({
    defaultPath: defaultName,
    filters: [{ name: ext === "md" ? "Markdown" : "JSON", extensions: [ext] }],
  });
  if (!path) return null;
  await api.saveTextFile(path, contents);
  return path;
}
