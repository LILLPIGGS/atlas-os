/**
 * Peças visuais das telas de conta, sobre os componentes de `src/components/ui`.
 * Tudo por variáveis de tema (claro/escuro) e com rótulos e mensagens acessíveis.
 */
import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Info, Loader2, Wifi, WifiOff } from "lucide-react";
import { Input, Label } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { initials, passwordStrength } from "@/domain/accountValidation";
import type { AccountStatus } from "./accountApi";

export function Spinner({ size = 14, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn("atlas-spin shrink-0", className)} aria-hidden />;
}

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string | null;
  hint?: string;
};

export function FormField({ label, error, hint, id, className, ...props }: FieldProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  const describedBy = [error ? `${fieldId}-err` : null, hint ? `${fieldId}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId}>{label}</Label>
      <Input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(error && "border-[var(--color-danger)]", className)}
        {...props}
      />
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="text-[11px] text-[var(--color-text-faint)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-err`} role="alert" className="text-[11px] text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

export function PasswordField(props: FieldProps & { showStrength?: boolean }) {
  const { showStrength, label, error, hint, id, value, ...rest } = props;
  const [visible, setVisible] = useState(false);
  const auto = useId();
  const fieldId = id ?? auto;
  const strength = showStrength ? passwordStrength(String(value ?? "")) : 0;
  const describedBy = [error ? `${fieldId}-err` : null, hint ? `${fieldId}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId}>{label}</Label>
      <div className="relative">
        <Input
          id={fieldId}
          type={visible ? "text" : "password"}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn("pr-9", error && "border-[var(--color-danger)]")}
          spellCheck={false}
          autoCapitalize="off"
          {...rest}
        />
        <button
          type="button"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--color-text-faint)] hover:text-[var(--color-text)]"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
      {showStrength && String(value ?? "") && (
        <div className="flex items-center gap-2" aria-hidden>
          <div className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={cn(
                  "h-1 flex-1 rounded-full bg-[var(--color-border)] transition-colors",
                  strength >= i && (strength <= 1 ? "bg-[var(--color-danger)]" : strength === 2 ? "bg-[var(--color-warning)]" : "bg-[var(--color-success)]"),
                )}
              />
            ))}
          </div>
          <span className="text-[10px] text-[var(--color-text-faint)]">
            {["", "fraca", "razoável", "boa", "forte"][strength]}
          </span>
        </div>
      )}
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="text-[11px] text-[var(--color-text-faint)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-err`} role="alert" className="text-[11px] text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  const color =
    tone === "success"
      ? "var(--color-success)"
      : tone === "warning"
        ? "var(--color-warning)"
        : tone === "error"
          ? "var(--color-danger)"
          : "var(--color-accent)";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed text-[var(--color-text)] animate-fade-in",
        className,
      )}
      style={{ borderColor: `color-mix(in srgb, ${color} 35%, transparent)`, background: `color-mix(in srgb, ${color} 8%, transparent)` }}
    >
      <Icon size={14} className="mt-0.5 shrink-0" style={{ color }} aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Avatar({ name, email, size = 40 }: { name?: string | null; email?: string | null; size?: number }) {
  return (
    <div
      className="flex shrink-0 select-none items-center justify-center rounded-full bg-[var(--color-accent-soft)] font-semibold text-[var(--color-accent)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(name, email)}
    </div>
  );
}

export type ConnectivityView = { label: string; tone: "online" | "offline" | "expired" | "local" | "checking"; detail: string };

/** Texto do estado de conexão/sessão (sem indicador fictício: só o que o host verificou). */
export function connectivityView(status: AccountStatus, browserOnline: boolean): ConnectivityView {
  if (status.mode === "local") {
    return browserOnline
      ? { label: "Modo local", tone: "local", detail: "Sem conta. Seus dados ficam só neste computador." }
      : { label: "Modo local · sem internet", tone: "local", detail: "Sem conta. O Atlas funciona normalmente offline." }
  }
  switch (status.session) {
    case "online":
      return { label: "Conectado", tone: "online", detail: "Sessão confirmada pelo servidor de contas." };
    case "offline":
      return {
        label: "Offline",
        tone: "offline",
        detail: "Servidor de contas não alcançado. Seus dados locais continuam disponíveis; a sessão será confirmada quando a conexão voltar.",
      };
    case "expired":
      return { label: "Sessão expirada", tone: "expired", detail: "Entre de novo para confirmar a sessão. Seus dados locais continuam disponíveis." };
    default:
      return { label: "Verificando…", tone: "checking", detail: "Confirmando a sessão com o servidor de contas." };
  }
}

export function ConnectivityBadge({ status, browserOnline, compact }: { status: AccountStatus; browserOnline: boolean; compact?: boolean }) {
  const v = connectivityView(status, browserOnline);
  const color =
    v.tone === "online"
      ? "var(--color-success)"
      : v.tone === "offline"
        ? "var(--color-warning)"
        : v.tone === "expired"
          ? "var(--color-danger)"
          : "var(--color-text-faint)";
  const Icon = v.tone === "offline" || (!browserOnline && v.tone !== "expired") ? WifiOff : Wifi;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] text-[var(--color-text-muted)]"
      title={v.detail}
      role="status"
      aria-label={`${v.label}. ${v.detail}`}
    >
      {v.tone === "checking" ? <Spinner size={11} /> : <Icon size={11} style={{ color }} aria-hidden />}
      {!compact && v.label}
    </span>
  );
}
