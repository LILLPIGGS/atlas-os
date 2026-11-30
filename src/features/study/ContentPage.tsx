import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Subject } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Markdown } from "@/components/Markdown";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";

type Tab = "notes" | "summary" | "formulas" | "examples" | "preview";

export function ContentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [content, setContent] = useState<Content | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [tab, setTab] = useState<Tab>("notes");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = async () => {
    if (!id) return;
    const c = await api.getContent(id);
    if (!c) {
      navigate("/study");
      return;
    }
    setContent(c);
    setSubject(await api.getSubject(c.subjectId));
  };

  useEffect(() => {
    void load();
  }, [id]);

  const autosave = (next: Content) => {
    setContent(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      setSaving(true);
      try {
        await api.saveContentNotes(next.id, {
          notesMd: next.notesMd,
          summaryMd: next.summaryMd,
          formulasMd: next.formulasMd,
          examplesMd: next.examplesMd,
        });
        setSavedAt(new Date().toLocaleTimeString("pt-BR"));
      } finally {
        setSaving(false);
      }
    }, 700);
  };

  const preview = useMemo(() => {
    if (!content) return "";
    if (tab === "notes") return content.notesMd ?? "";
    if (tab === "summary") return content.summaryMd ?? "";
    if (tab === "formulas") return content.formulasMd ?? "";
    if (tab === "examples") return content.examplesMd ?? "";
    return [
      content.summaryMd && `## Resumo\n\n${content.summaryMd}`,
      content.notesMd && `## Anotações\n\n${content.notesMd}`,
      content.formulasMd && `## Fórmulas\n\n${content.formulasMd}`,
      content.examplesMd && `## Exemplos\n\n${content.examplesMd}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }, [content, tab]);

  if (!content) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando…</div>;
  }

  const fieldMap: Record<Exclude<Tab, "preview">, keyof Content> = {
    notes: "notesMd",
    summary: "summaryMd",
    formulas: "formulasMd",
    examples: "examplesMd",
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            className="mb-2 inline-flex items-center gap-1 text-xs text-[var(--color-text-muted)]"
            onClick={() => navigate("/study")}
          >
            <ArrowLeft size={14} /> Central de estudos
          </button>
          <h1 className="font-serif text-2xl font-semibold">{content.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
            {subject && (
              <Link to={`/academic/subjects/${subject.id}`} className="hover:text-[var(--color-accent)]">
                {subject.name}
              </Link>
            )}
            <Badge>{MASTERY_LABELS[content.mastery] ?? content.mastery}</Badge>
            <span className="text-xs">
              {saving ? "Salvando…" : savedAt ? `Salvo às ${savedAt}` : "Salvamento automático"}
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Excluir este conteúdo?")) return;
              await api.deleteContent(content.id);
              toast.push("Conteúdo excluído");
              navigate("/study");
            }}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>

      {content.description && (
        <p className="text-sm text-[var(--color-text-muted)]">{content.description}</p>
      )}

      <div className="grid gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 md:grid-cols-3">
        <Field label="Estado de domínio">
          <Select
            value={content.mastery}
            onChange={async (e) => {
              const updated = await api.updateContentMastery(content.id, e.target.value);
              setContent(updated);
              toast.push("Domínio atualizado");
            }}
          >
            {Object.entries(MASTERY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Confiança (1-5)">
          <Input
            type="number"
            min={1}
            max={5}
            value={content.confidence ?? ""}
            onChange={async (e) => {
              const confidence = e.target.value ? Number(e.target.value) : undefined;
              const updated = await api.updateContentMastery(
                content.id,
                content.mastery,
                confidence,
              );
              setContent(updated);
            }}
          />
        </Field>
        <Field label="Prioridade">
          <Input
            type="number"
            min={1}
            max={5}
            value={content.priority}
            onChange={async (e) => {
              const updated = await api.updateContent(content.id, {
                subjectId: content.subjectId,
                title: content.title,
                description: content.description ?? undefined,
                unitId: content.unitId ?? undefined,
                difficulty: content.difficulty,
                priority: Number(e.target.value),
                mastery: content.mastery,
                confidence: content.confidence ?? undefined,
                notesMd: content.notesMd ?? undefined,
                summaryMd: content.summaryMd ?? undefined,
                formulasMd: content.formulasMd ?? undefined,
                examplesMd: content.examplesMd ?? undefined,
              });
              setContent(updated);
            }}
          />
        </Field>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2">
        {(
          [
            ["notes", "Anotações"],
            ["summary", "Resumo"],
            ["formulas", "Fórmulas"],
            ["examples", "Exemplos"],
            ["preview", "Prévia"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={`rounded-md px-3 py-1.5 text-sm ${
              tab === key
                ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]"
            }`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "preview" ? (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-5">
          <Markdown content={preview} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--color-text-faint)]">
            <span>Markdown + LaTeX (`$...$` / `$$...$$`)</span>
            <span className="inline-flex items-center gap-1">
              <Save size={12} /> autosave
            </span>
          </div>
          <Textarea
            className="min-h-[360px] font-mono text-[13px] leading-relaxed"
            value={(content[fieldMap[tab]] as string) ?? ""}
            onChange={(e) =>
              autosave({
                ...content,
                [fieldMap[tab]]: e.target.value,
              })
            }
            placeholder="Escreva suas anotações aqui…"
          />
          <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
              Prévia rápida
            </div>
            <Markdown content={(content[fieldMap[tab]] as string) ?? ""} />
          </div>
        </div>
      )}
    </div>
  );
}
