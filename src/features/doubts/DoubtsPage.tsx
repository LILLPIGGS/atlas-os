import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Copy, CornerDownLeft, HelpCircle, Sparkles } from "lucide-react";
import { iatlasDraftState, safeReturnPath } from "@/domain/doubtActions";
import { api } from "@/services/api";
import type { StudyDoubt } from "@/domain/studyDoubts";
import {
  DOUBT_STATUS_LABELS,
  buildDoubtClarifyPrompt,
  buildDoubtMaterialPrompt,
} from "@/domain/studyDoubts";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import type { Content, Course, Subject, Unit } from "@/types/models";
import { MathText } from "@/components/SafeMarkdown";

export function DoubtsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Dúvida específica aberta a partir da marcação na anotação (0.5.2.6).
  const focusId = params.get("doubt");
  const returnTo = safeReturnPath(params.get("from"));
  const [loaded, setLoaded] = useState(false);
  const [rows, setRows] = useState<StudyDoubt[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [contents, setContents] = useState<Content[]>([]);
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [subjectId, setSubjectId] = useState(params.get("subjectId") ?? "");
  const [q, setQ] = useState("");
  const [explainId, setExplainId] = useState<string | null>(null);
  const [explanation, setExplanation] = useState("");

  const reload = async () => {
    setRows(
      await api.listDoubts({
        status: status || undefined,
        subjectId: subjectId || undefined,
        contentId: params.get("contentId") || undefined,
      }),
    );
    setLoaded(true);
  };

  useEffect(() => {
    void (async () => {
      setCourses(await api.listCourses());
      const subs: Subject[] = [];
      for (const c of await api.listCourses()) {
        subs.push(...(await api.listSubjects(c.id)));
      }
      setSubjects(subs);
      await reload();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, subjectId]);

  useEffect(() => {
    void (async () => {
      if (!subjectId) {
        setUnits([]);
        setContents([]);
        return;
      }
      setUnits(await api.listUnits(subjectId));
      setContents(await api.listContents(subjectId));
    })();
  }, [subjectId]);

  const filtered = useMemo(() => {
    if (focusId) return rows.filter((d) => d.id === focusId);
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (d) =>
        d.selectedText.toLowerCase().includes(needle) ||
        (d.question ?? "").toLowerCase().includes(needle),
    );
  }, [rows, q, focusId]);

  const showAll = () => {
    const next = new URLSearchParams(params);
    next.delete("doubt");
    next.delete("from");
    setParams(next, { replace: true });
  };

  const askIatlas = async (d: StudyDoubt) => {
    const sub = subjects.find((s) => s.id === d.subjectId);
    const content =
      contents.find((c) => c.id === d.contentId) ??
      (d.contentId ? await api.getContent(d.contentId).catch(() => null) : null);
    navigate("/ai", {
      state: iatlasDraftState(
        {
          selectedText: d.selectedText,
          question: d.question,
          courseId: d.courseId ?? sub?.courseId,
          subjectId: d.subjectId,
          unitId: d.unitId,
          contentId: d.contentId,
          subjectName: sub?.name,
          contentTitle: content?.title,
        },
        d.id,
      ),
    });
  };

  const labelSubject = (id?: string | null) =>
    subjects.find((s) => s.id === id)?.name ?? "—";
  const labelContent = (id?: string | null) =>
    contents.find((c) => c.id === id)?.title ??
    (id ? id.slice(0, 8) : "—");

  const copyPrompt = async (d: StudyDoubt, kind: "clarify" | "material") => {
    const sub = subjects.find((s) => s.id === d.subjectId);
    const course = courses.find((c) => c.id === (d.courseId ?? sub?.courseId));
    const unit = units.find((u) => u.id === d.unitId);
    const content = contents.find((c) => c.id === d.contentId) ??
      (d.contentId ? await api.getContent(d.contentId) : null);
    const ctx = {
      courseName: course?.name,
      subjectName: sub?.name,
      unitName: unit?.name,
      contentTitle: content?.title,
      contentId: d.contentId ?? undefined,
      subjectId: d.subjectId ?? undefined,
    };
    const text =
      kind === "clarify" ? buildDoubtClarifyPrompt(d, ctx) : buildDoubtMaterialPrompt(d, ctx);
    await navigator.clipboard.writeText(text);
    toast.push(
      kind === "clarify"
        ? "Prompt de esclarecimento copiado"
        : "Prompt de material atlas-ai-v1 copiado",
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <BackButton fallbackTo="/" />
          <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
            <HelpCircle size={22} /> Caderno de Dúvidas
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Dificuldades específicas durante o estudo — separado da Central de Ajuda do app.
          </p>
        </div>
        <Button onClick={() => navigate("/study")}>Ir para estudos</Button>
      </div>

      {focusId && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <span>
            {!loaded
              ? "Carregando a dúvida…"
              : filtered.length
                ? "Mostrando a dúvida marcada na anotação."
                : "Esta dúvida não existe mais (pode ter sido excluída)."}
          </span>
          <div className="flex flex-wrap gap-2">
            {returnTo && (
              <Button size="sm" variant="primary" onClick={() => navigate(returnTo)}>
                <CornerDownLeft size={14} /> Voltar à anotação
              </Button>
            )}
            <Button size="sm" onClick={showAll}>
              Mostrar todas as dúvidas
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 md:grid-cols-4">
        <Field label="Busca">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Trecho ou pergunta…" />
        </Field>
        <Field label="Estado">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="pending">Pendentes</option>
            <option value="reviewing">Em revisão</option>
            <option value="resolved">Resolvidas</option>
          </Select>
        </Field>
        <Field label="Disciplina">
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Todas</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex items-end">
          <Badge tone="accent">{filtered.length} dúvida(s)</Badge>
        </div>
      </div>

      {focusId && filtered.length === 0 ? null : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center text-sm text-[var(--color-text-muted)]">
          Nenhuma dúvida ainda. Na Central de Estudos, selecione um trecho e use “Adicionar dúvida”.
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((d) => (
            <li
              key={d.id}
              className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
            >
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
                <Badge>{DOUBT_STATUS_LABELS[d.status] ?? d.status}</Badge>
                <span>{labelSubject(d.subjectId)}</span>
                <span>·</span>
                <span>{labelContent(d.contentId)}</span>
                <span>·</span>
                <span>{d.section}</span>
                <span>·</span>
                <span>{new Date(d.createdAt).toLocaleString("pt-BR")}</span>
              </div>
              <blockquote className="border-l-2 border-amber-500/60 pl-3 text-sm italic">
                {d.selectedText}
              </blockquote>
              {d.question && (
                <p className="mt-2 text-sm">
                  <strong>Dúvida:</strong> <MathText text={d.question} />
                </p>
              )}
              {d.explanation && (
                <p className="mt-2 text-sm text-[var(--color-text-muted)]">
                  <strong>O que entendi:</strong> <MathText text={d.explanation} />
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {d.contentId && (
                  <Button
                    size="sm"
                    onClick={() =>
                      navigate(
                        `/study/${d.contentId}?section=${encodeURIComponent(d.section)}&doubt=${d.id}`,
                      )
                    }
                  >
                    Ir para o trecho
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => void askIatlas(d)}>
                  <Sparkles size={14} /> Perguntar ao IATLAS
                </Button>
                {d.status !== "resolved" ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setExplainId(d.id);
                      setExplanation(d.explanation ?? "");
                    }}
                  >
                    Agora entendi
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await api.updateDoubt(d.id, {
                        status: "pending",
                        resolvedAt: null,
                      });
                      toast.push("Dúvida reaberta");
                      await reload();
                    }}
                  >
                    Reabrir
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => void copyPrompt(d, "clarify")}>
                  <Copy size={12} /> Prompt esclarecer
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void copyPrompt(d, "material")}>
                  <Sparkles size={12} /> Prompt material
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    if (!confirm("Excluir esta dúvida?")) return;
                    await api.deleteDoubt(d.id);
                    await reload();
                  }}
                >
                  Excluir
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {explainId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4">
            <h3 className="font-semibold">Marcar como resolvida</h3>
            <Field label="O que você compreendeu? (opcional)">
              <Textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setExplainId(null)}>Cancelar</Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await api.updateDoubt(explainId, {
                    status: "resolved",
                    explanation: explanation || null,
                    resolvedAt: new Date().toISOString(),
                  });
                  setExplainId(null);
                  toast.push("Dúvida resolvida");
                  await reload();
                }}
              >
                Confirmar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
