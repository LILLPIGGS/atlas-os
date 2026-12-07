import { useCallback, useEffect, useState } from "react";
import { FlaskConical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { devApi, type DataBatch, type RemoveOutcome } from "../devApi";
import { DevCard, Pill, errorText, fmtMs, fmtWhen } from "../ui";

const VOLUMES = [
  { id: "pequeno", label: "Pequeno", hint: "1 curso · 18 conteúdos · 77 registros" },
  { id: "medio", label: "Médio", hint: "2 cursos · 200 conteúdos · 853 registros" },
  { id: "grande", label: "Grande", hint: "4 cursos · 1 920 conteúdos · 7 432 registros" },
] as const;

const TABLE_LABEL: Record<string, string> = {
  courses: "cursos",
  semesters: "semestres",
  subjects: "disciplinas",
  units: "unidades",
  contents: "conteúdos (com anotações)",
  exercises: "exercícios",
  flashcard_decks: "baralhos",
  flashcards: "flashcards",
  simulado_runs: "simulados",
  mind_maps: "mapas mentais",
  study_doubts: "dúvidas",
  library_items: "materiais de biblioteca",
  assessments: "avaliações",
  grade_entries: "notas",
  tasks: "tarefas",
};

function countsText(c: Record<string, number>): string {
  return Object.entries(c)
    .map(([k, v]) => `${v} ${TABLE_LABEL[k] ?? k}`)
    .join(" · ");
}

export function TestDataPage() {
  const toast = useToast();
  const [batches, setBatches] = useState<DataBatch[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<RemoveOutcome | null>(null);

  const load = useCallback(async () => {
    try {
      setBatches(await devApi.testdataBatches());
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const generate = async (volume: (typeof VOLUMES)[number]["id"]) => {
    setBusy(volume);
    try {
      const b = await devApi.testdataGenerate(volume);
      const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
      toast.push(`${total} registros fictícios criados em ${fmtMs(b.durationMs)}.`);
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (batchId: string | null) => {
    const what = batchId ? "este lote de dados fictícios" : "TODOS os dados fictícios";
    if (!window.confirm(`Remover ${what}? Registros criados manualmente não são afetados.`)) return;
    setBusy(batchId ?? "all");
    try {
      const out = await devApi.testdataRemove(batchId);
      if (Object.keys(out.blockedBy).length > 0) {
        setBlocked(out);
      } else {
        setBlocked(null);
        const total = Object.values(out.removed).reduce((a, n) => a + n, 0);
        toast.push(`${total} registros fictícios removidos.`);
      }
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <DevCard title="Gerar dados acadêmicos fictícios" icon={<FlaskConical size={16} />}>
        <p className="mb-3 text-xs text-[var(--color-text-muted)]">
          Cria cursos, semestres, disciplinas, unidades, conteúdos com anotações, exercícios, flashcards, simulados, mapas
          mentais, dúvidas e materiais de biblioteca (links) no banco do Atlas Test. Todo título começa com{" "}
          <code>[TESTE]</code> e cada registro fica rastreado para remoção segura.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {VOLUMES.map((v) => (
            <div key={v.id} className="rounded-lg border border-[var(--color-border-subtle)] p-3">
              <div className="text-sm font-medium">{v.label}</div>
              <div className="mb-2 text-xs text-[var(--color-text-muted)]">{v.hint}</div>
              <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void generate(v.id)}>
                {busy === v.id ? "Gerando…" : "Gerar"}
              </Button>
            </div>
          ))}
        </div>
      </DevCard>

      {blocked && (
        <div className="rounded-md border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 p-3 text-sm">
          <strong>Remoção recusada — nada foi apagado.</strong> Há registros criados manualmente que dependem de dados
          fictícios: {countsText(blocked.blockedBy)}. Mova-os ou exclua-os manualmente e tente de novo.
        </div>
      )}

      <DevCard
        title="Lotes gerados"
        actions={
          batches.length > 0 && (
            <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => void remove(null)}>
              <Trash2 size={14} /> Remover todos
            </Button>
          )
        }
      >
        {batches.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhum dado fictício no Atlas Test.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border-subtle)]">
            {batches.map((b) => (
              <li key={b.id} className="flex items-start gap-3 py-2 text-sm">
                <Pill tone="info">{b.volume}</Pill>
                <div className="flex-1">
                  <div className="text-xs text-[var(--color-text-faint)]">{fmtWhen(b.createdAt)}</div>
                  <div className="text-xs">{countsText(b.counts)}</div>
                </div>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void remove(b.id)}>
                  <Trash2 size={14} /> Remover
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DevCard>
    </div>
  );
}
