import { useCallback, useEffect, useState } from "react";
import { Bot, CheckCircle2, CircleDashed, Lock, Rocket, User, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { devApi, type Readiness, type ReadinessItem } from "../devApi";
import { DevCard, Pill, errorText, fmtWhen } from "../ui";

function StatusIcon({ status }: { status: ReadinessItem["status"] }) {
  if (status === "ok") return <CheckCircle2 size={16} className="text-[var(--color-success)]" />;
  if (status === "falhou") return <XCircle size={16} className="text-[var(--color-danger)]" />;
  return <CircleDashed size={16} className="text-[var(--color-text-faint)]" />;
}

export function ReleaseReadinessPage() {
  const toast = useToast();
  const [data, setData] = useState<Readiness | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setData(await devApi.readiness());
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const setManual = async (item: ReadinessItem, checked: boolean) => {
    try {
      await devApi.readinessSet(item.key, checked, notes[item.key] ?? item.note ?? undefined);
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  if (!data) return <p className="text-sm text-[var(--color-text-muted)]">Carregando…</p>;
  const auto = data.items.filter((i) => i.kind === "auto");
  const manual = data.items.filter((i) => i.kind === "manual");
  const done = data.items.filter((i) => i.status === "ok").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <Rocket size={20} className="text-[var(--color-accent)]" />
        <div>
          <div className="text-sm font-semibold">
            {done} de {data.items.length} itens aprovados
          </div>
          <div className="text-xs text-[var(--color-text-muted)]">
            {data.ready ? "Tudo aprovado — a promoção ainda depende da aprovação do usuário." : "Ainda não está pronto para virar versão oficial."}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button disabled title={data.publishDisabledReason}>
            <Lock size={14} /> Publicar no GitHub
          </Button>
        </div>
        <p className="w-full text-xs text-[var(--color-warning)]">{data.publishDisabledReason}</p>
      </div>

      <DevCard title="Verificações automáticas" icon={<Bot size={16} />}>
        <p className="mb-2 text-xs text-[var(--color-text-muted)]">
          Calculadas a partir de execuções reais do Test Runner, do Bug Tracker e do banco. Não podem ser marcadas à mão.
        </p>
        <ul className="divide-y divide-[var(--color-border-subtle)]">
          {auto.map((i) => (
            <li key={i.key} className="flex items-start gap-3 py-2">
              <StatusIcon status={i.status} />
              <div className="flex-1">
                <div className="text-sm">{i.label}</div>
                <div className="text-xs text-[var(--color-text-muted)]">{i.detail}</div>
              </div>
              <Pill tone="info">automático</Pill>
            </li>
          ))}
        </ul>
      </DevCard>

      <DevCard title="Verificações manuais" icon={<User size={16} />}>
        <p className="mb-2 text-xs text-[var(--color-text-muted)]">
          Marcadas pelo desenvolvedor depois de feitas. Registre na nota o que foi verificado.
        </p>
        <ul className="divide-y divide-[var(--color-border-subtle)]">
          {manual.map((i) => (
            <li key={i.key} className="flex flex-wrap items-start gap-3 py-2">
              <StatusIcon status={i.status} />
              <div className="min-w-[220px] flex-1">
                <div className="text-sm">{i.label}</div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  {i.detail}
                  {i.updatedAt && ` · ${fmtWhen(i.updatedAt)}`}
                </div>
                <Input
                  className="mt-1 h-8 text-xs"
                  placeholder="Nota (o que foi verificado, onde está a evidência)"
                  value={notes[i.key] ?? i.note ?? ""}
                  onChange={(e) => setNotes({ ...notes, [i.key]: e.target.value })}
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" checked={i.status === "ok"} onChange={(e) => void setManual(i, e.target.checked)} aria-label={i.label} />
                Verificado
              </label>
            </li>
          ))}
        </ul>
      </DevCard>
    </div>
  );
}
