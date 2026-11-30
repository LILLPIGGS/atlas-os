import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronRight, Copy, GitCompare, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Subject } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { Markdown } from "@/components/Markdown";
import { VisualEditor } from "@/components/VisualEditor";
import { ContentVersionCompare } from "@/components/ContentVersionCompare";
import { MasteryBadge } from "@/components/MasteryBadge";
import { useToast } from "@/components/ui/Toast";
import { htmlToMd } from "@/lib/mdBridge";

type Tab = "notes" | "summary" | "formulas" | "examples";

const TAB_LABELS: Record<Tab, string> = {
  notes: "Anotações",
  summary: "Resumo",
  formulas: "Fórmulas",
  examples: "Exemplos resolvidos",
};

export function ContentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [content, setContent] = useState<Content | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [tab, setTab] = useState<Tab>("notes");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = async () => {
    if (!id) return;
    try {
      const c = await api.getContent(id);
      if (!c) {
        navigate("/study");
        return;
      }
      setContent(c);
      setSubject(await api.getSubject(c.subjectId));
      setErrorDetail(null);
    } catch (e) {
      setErrorDetail(e instanceof Error ? e.message : String(e));
    }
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
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setErrorDetail(msg);
        toast.push("Falha ao salvar", "error");
      } finally {
        setSaving(false);
      }
    }, 700);
  };

  if (!content) {
    return (
      <div className="space-y-3 text-sm text-[var(--color-text-muted)]">
        Carregando…
        {errorDetail && (
          <div className="rounded-lg border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 p-3 text-[var(--color-danger)]">
            <div className="mb-2">{errorDetail}</div>
            <Button
              size="sm"
              onClick={() => void navigator.clipboard.writeText(errorDetail)}
            >
              <Copy size={12} /> Copiar detalhes
            </Button>
          </div>
        )}
      </div>
    );
  }

  const fieldMap: Record<Tab, keyof Content> = {
    notes: "notesMd",
    summary: "summaryMd",
    formulas: "formulasMd",
    examples: "examplesMd",
  };

  const aiFieldMap: Record<Tab, string> = {
    notes: content.notesAiMd ?? "",
    summary: content.summaryAiMd ?? "",
    formulas: content.formulasAiMd ?? "",
    examples: content.examplesAiMd ?? "",
  };

  const editorValue = (content[fieldMap[tab]] as string) ?? "";

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs text-[var(--color-text-muted)]">
            <button className="inline-flex items-center gap-1 hover:text-[var(--color-accent)]" onClick={() => navigate("/academic")}>
              Acadêmico
            </button>
            <span>/</span>
            {subject && (
              <>
                <Link to={`/academic/subjects/${subject.id}`} className="hover:text-[var(--color-accent)]">
                  {subject.name}
                </Link>
                <span>/</span>
              </>
            )}
            {content.unitId && (
              <>
                <Link to={`/units/${content.unitId}`} className="hover:text-[var(--color-accent)]">
                  Unidade
                </Link>
                <span>/</span>
              </>
            )}
            <button className="inline-flex items-center gap-1" onClick={() => navigate("/study")}>
              <ArrowLeft size={12} /> Estudos
            </button>
          </nav>
          <h1 className="font-serif text-2xl font-semibold">{content.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
            <MasteryBadge mastery={content.mastery} />
            <span className="text-xs">
              {saving ? "Salvando…" : savedAt ? `Salvo às ${savedAt}` : "Salvamento automático"}
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Mover este conteúdo para a lixeira?")) return;
              await api.deleteContent(content.id);
              toast.push("Conteúdo enviado para a lixeira");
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
        <Field label="Estado de aprendizado">
          <Select
            value={content.mastery}
            onChange={async (e) => {
              const updated = await api.updateContentMastery(content.id, e.target.value);
              setContent(updated);
              toast.push("Estado atualizado");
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
        {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
          <button
            key={key}
            className={`rounded-md px-3 py-1.5 text-sm ${
              tab === key
                ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]"
            }`}
            onClick={() => setTab(key)}
          >
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{TAB_LABELS[tab]}</h2>
          {String(aiFieldMap[tab] || "").trim() && (
            <Button size="sm" variant="ghost" onClick={() => setCompareOpen(true)}>
              <GitCompare size={14} /> Comparar com a IA
            </Button>
          )}
        </div>
        <VisualEditor
          key={`${content.id}-${tab}`}
          value={editorValue}
          placeholder={`Escreva em ${TAB_LABELS[tab].toLowerCase()}…`}
          onChange={(html) =>
            autosave({
              ...content,
              [fieldMap[tab]]: html,
            })
          }
        />
      </section>

      <details
        className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
        open={aiOpen}
        onToggle={(e) => setAiOpen((e.target as HTMLDetailsElement).open)}
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
          {aiOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          Comentário da IA
          <span className="ml-auto text-xs font-normal text-[var(--color-text-faint)]">
            material original importado (recolhido por padrão)
          </span>
        </summary>
        <div className="space-y-3 border-t border-[var(--color-border-subtle)] p-4">
          <p className="text-xs text-[var(--color-text-muted)]">
            Versão técnica recebida da IA. Suas edições no editor acima não são sobrescritas
            automaticamente por novas importações.
          </p>
          <div className="rounded-lg bg-[var(--color-bg-soft)] p-3">
            <Markdown content={htmlToMd(String(aiFieldMap[tab] || "")) || "_Sem comentário da IA nesta área._"} />
          </div>
          {String(aiFieldMap[tab] || "").trim() && (
            <Button size="sm" onClick={() => setCompareOpen(true)}>
              <GitCompare size={14} /> Comparar versões
            </Button>
          )}
        </div>
      </details>

      <ContentVersionCompare
        open={compareOpen}
        title={`Comparar — ${TAB_LABELS[tab]}`}
        aiRaw={String(aiFieldMap[tab] || "")}
        currentRaw={editorValue}
        onClose={() => setCompareOpen(false)}
        onApply={(_mode, nextHtml) => {
          autosave({ ...content, [fieldMap[tab]]: nextHtml });
          setCompareOpen(false);
          toast.push("Material atualizado a partir da comparação");
        }}
      />

      {errorDetail && (
        <div className="rounded-lg border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 p-3 text-sm text-[var(--color-danger)]">
          <div className="mb-2">{errorDetail}</div>
          <Button size="sm" onClick={() => void navigator.clipboard.writeText(errorDetail)}>
            <Copy size={12} /> Copiar detalhes técnicos
          </Button>
        </div>
      )}
    </div>
  );
}
