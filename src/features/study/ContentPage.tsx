import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  BookCopy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerLeftUp,
  Dumbbell,
  Eye,
  EyeOff,
  GitCompare,
  HelpCircle,
  Network,
  Trash2,
} from "lucide-react";
import { api } from "@/services/api";
import type { Content, Subject, Unit } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Markdown } from "@/components/Markdown";
import { VisualEditor, type DoubtMarkController } from "@/components/VisualEditor";
import { DoubtMarkMenu, type DoubtMenuAction } from "./DoubtMarkMenu";
import { doubtDetailPath, iatlasDraftState } from "@/domain/doubtActions";
import { sortByAcademicOrder } from "@/domain/academicOrder";
import type { RelatedMaterials } from "@/types/study";
import { isTauri } from "@/lib/utils";
import { ContentVersionCompare } from "@/components/ContentVersionCompare";
import { MasteryBadge } from "@/components/MasteryBadge";
import { BackButton } from "@/components/BackButton";
import { useToast } from "@/components/ui/Toast";
import { htmlToMd } from "@/lib/mdBridge";
import {
  localDraftStore,
  pickNoteFields,
  sameNoteFields,
  type NoteSaveQueue,
  type SaveState,
  type StoredDraft,
} from "@/domain/noteSaveQueue";
import { attachContentNotes } from "@/lib/contentNotes";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { NOTE_FIELDS, type NoteFields } from "@/domain/noteSaveQueue";

type Tab = "notes" | "summary" | "formulas" | "examples";

const TAB_LABELS: Record<Tab, string> = {
  notes: "Anotações",
  summary: "Resumo",
  formulas: "Fórmulas",
  examples: "Exemplos resolvidos",
};

export function ContentPage() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [content, setContent] = useState<Content | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [unit, setUnit] = useState<Unit | null>(null);
  const [siblings, setSiblings] = useState<Content[]>([]);
  const [tab, setTab] = useState<Tab>((search.get("section") as Tab) || "notes");
  const [saveState, setSaveState] = useState<SaveState | null>(null);
  const [recoverDraft, setRecoverDraft] = useState<StoredDraft | null>(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [hideDoubts, setHideDoubts] = useState(false);
  const [autoStudyInfo, setAutoStudyInfo] = useState<string | null>(null);
  const [doubtDraft, setDoubtDraft] = useState<{
    text: string;
    applyMark: (id: string) => void;
  } | null>(null);
  const [doubtQuestion, setDoubtQuestion] = useState("");
  const [pendingDoubts, setPendingDoubts] = useState(0);
  const [finishOpen, setFinishOpen] = useState(false);
  const [related, setRelated] = useState<RelatedMaterials | null>(null);
  const [doubtMenu, setDoubtMenu] = useState<{
    doubtId: string;
    anchor: { top: number; left: number; bottom: number };
  } | null>(null);
  const [removeDoubtId, setRemoveDoubtId] = useState<string | null>(null);
  const doubtCtl = useRef<DoubtMarkController | null>(null);
  const queueRef = useRef<NoteSaveQueue | null>(null);
  const detachQueue = useRef<(() => void) | null>(null);
  const routeId = useRef(id);
  routeId.current = id;
  const startedOnce = useRef<string | null>(null);

  /**
   * ATL-050: respostas do host (domínio, prioridade…) trazem as anotações gravadas, que podem ser mais
   * antigas que a edição em curso. As anotações exibidas vêm sempre da fila de gravação do conteúdo.
   */
  const withLocalNotes = (server: Content): Content => {
    const q = queueRef.current;
    return q && q.contentId === server.id ? { ...server, ...q.current() } : server;
  };

  /** Fila de gravação do conteúdo aberto (uma por conteúdo; grava sempre no conteúdo de origem). */
  const openQueue = (c: Content) => {
    if (queueRef.current?.contentId === c.id) return;
    const drafts = localDraftStore();
    // Mesma fila para o Atlas principal e o Mini Atlas (uma por conteúdo no processo).
    const { queue: q, reused, release } = attachContentNotes(c);
    queueRef.current = q;
    setSaveState(q.state());
    const unsubscribe = q.subscribe(setSaveState);
    // Mini Atlas: o mesmo conteúdo aberto nas duas interfaces usa esta mesma fila; a edição de uma
    // aparece na outra na hora (o editor sem foco recebe o texto novo).
    const unsubscribeFields = q.subscribeFields((f) =>
      setContent((prev) => (prev && prev.id === q.contentId ? { ...prev, ...f } : prev)),
    );
    detachQueue.current = () => {
      unsubscribe();
      unsubscribeFields();
      release();
    };
    if (reused) {
      setRecoverDraft(null);
      return;
    }
    const draft = drafts.read(c.id);
    if (draft && !sameNoteFields(draft.fields, pickNoteFields(c))) setRecoverDraft(draft);
    else {
      setRecoverDraft(null);
      if (draft) {
        try {
          drafts.clear(c.id);
        } catch {
          // A cópia já é idêntica ao texto gravado.
        }
      }
    }
  };

  const load = async (isCurrent: () => boolean) => {
    if (!id) return;
    try {
      const c = await api.getContent(id);
      if (!isCurrent()) return;
      if (!c) {
        navigate("/study");
        return;
      }
      openQueue(c);
      const q = queueRef.current;
      // Gravado por fora (importação, restauração…): sem edição pendente o texto é atualizado; com
      // edição pendente a fila guarda a outra versão e o aviso aparece em todos os editores.
      if (q && q.contentId === c.id) q.rebase(pickNoteFields(c));
      setContent(withLocalNotes(c));
      const [sub, nextUnit, all, doubts] = await Promise.all([
        api.getSubject(c.subjectId),
        c.unitId ? api.getUnit(c.unitId) : Promise.resolve(null),
        api.listContents(c.subjectId),
        api.listDoubts({ contentId: c.id, status: "pending" }),
      ]);
      if (!isCurrent()) return;
      setSubject(sub);
      setUnit(nextUnit);
      // Ordem acadêmica cadastrada (posição → criação → id), a mesma do host.
      const sib = sortByAcademicOrder(
        all.filter((x) => (c.unitId ? x.unitId === c.unitId : !x.unitId)),
      );
      setSiblings(sib);
      api
        .listRelatedMaterials(c.id)
        .then((materials) => { if (isCurrent()) setRelated(materials); })
        .catch(() => { if (isCurrent()) setRelated(null); });
      setPendingDoubts(doubts.length);
      setErrorDetail(null);

      if (startedOnce.current !== c.id && c.mastery === "not_started") {
        startedOnce.current = c.id;
        const res = await api.markContentStarted(c.id);
        if (!isCurrent()) return;
        if (res.content) {
          setContent((prev) =>
            prev
              ? withLocalNotes({
                  ...prev,
                  ...(res.content as Partial<Content>),
                  mastery: (res.content as Content).mastery ?? prev.mastery,
                  startedAt: res.startedAt ?? prev.startedAt,
                } as Content)
              : withLocalNotes(res.content as Content),
          );
          setAutoStudyInfo(
            `Estado alterado automaticamente para Em estudo${res.startedAt ? ` (${new Date(res.startedAt).toLocaleString("pt-BR")})` : ""}.`,
          );
        }
      }
    } catch (e) {
      if (isCurrent()) setErrorDetail(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    let active = true;
    void load(() => active && routeId.current === id);
    return () => {
      active = false;
      // Saiu do conteúdo (outro conteúdo, unidade, menu…): grava já o que estiver pendente.
      const q = queueRef.current;
      if (!q || q.contentId !== id) return;
      queueRef.current = null;
      detachQueue.current?.();
      detachQueue.current = null;
      q.dispose();
      if (q.isDirty()) {
        q.flush().catch((e) =>
          toast.push(
            `Não foi possível salvar as anotações (${e instanceof Error ? e.message : String(e)}). ` +
              (q.state().hasRecovery
                ? "O rascunho ficou guardado neste computador."
                : "Sem rascunho local. Volte à anotação e tente salvar antes de fechar."),
            "error",
          ),
        );
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // 0.6.0 (Mini Atlas): título, domínio, unidade… alterados na outra interface recarregam esta.
  useDataChanged(DATA.contentMeta, () => {
    void load(() => routeId.current === id);
  });

  // "Ir para o trecho" (Caderno de Dúvidas / volta da dúvida): rola até a marcação.
  const focusDoubtParam = search.get("doubt");
  useEffect(() => {
    if (!content || !focusDoubtParam) return;
    const t = window.setTimeout(() => {
      if (doubtCtl.current && !doubtCtl.current.focusDoubt(focusDoubtParam)) {
        toast.push("A marcação desta dúvida não está nesta seção da anotação.", "info");
      }
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content?.id, focusDoubtParam, tab]);

  const index = useMemo(
    () => (content ? siblings.findIndex((s) => s.id === content.id) : -1),
    [siblings, content],
  );
  const prev = index > 0 ? siblings[index - 1] : null;
  const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null;

  /** Grava agora as anotações pendentes. Rejeita se o host não confirmar. */
  const saveNow = async () => {
    const q = queueRef.current;
    if (!q) return;
    try {
      await q.flush();
    } catch (e) {
      setErrorDetail(e instanceof Error ? e.message : String(e));
      toast.push("Não foi possível salvar as anotações", "error");
      throw e;
    }
  };

  /** 0.6.0: versão gravada por outro caminho enquanto havia edição pendente (nada é descartado). */
  const conflict: NoteFields | null =
    saveState?.conflict && queueRef.current?.contentId === content?.id ? queueRef.current?.conflict() ?? null : null;
  const resolveConflict = (apply?: (q: NoteSaveQueue, other: NoteFields) => void) => {
    const q = queueRef.current;
    if (!q || !conflict) return;
    apply?.(q, conflict);
    q.resolveConflict();
  };

  const editNotes = (field: keyof Content, html: string) => {
    if (!content || recoverDraft) return;
    const q = queueRef.current;
    if (!q || q.contentId !== content.id) return;
    q.update({ [field]: html });
    setContent((prev) => (prev && prev.id === q.contentId ? { ...prev, ...q.current() } : prev));
  };

  const goTo = async (target: Content | null) => {
    if (!content || !target) return;
    try {
      await saveNow();
    } catch {
      return;
    }
    navigate(`/study/${target.id}`);
  };

  /** Salva as anotações antes de sair da página. false = falhou (fica na página). */
  const saveBeforeLeaving = async (): Promise<boolean> => {
    if (!content) return false;
    try {
      await saveNow();
      return true;
    } catch {
      return false;
    }
  };

  const onDoubtAction = async (action: DoubtMenuAction) => {
    const menu = doubtMenu;
    setDoubtMenu(null);
    if (!menu || !content) return;
    if (action === "remove") {
      setRemoveDoubtId(menu.doubtId);
      return;
    }
    if (!(await saveBeforeLeaving())) return;
    if (action === "open") {
      navigate(
        doubtDetailPath(menu.doubtId, `/study/${content.id}?section=${tab}&doubt=${menu.doubtId}`),
      );
      return;
    }
    // Perguntar ao IATLAS: mensagem editável + contexto interno; nada é enviado sozinho.
    let selectedText = "";
    let question: string | null = null;
    try {
      const doubts = await api.listDoubts({ contentId: content.id });
      const d = doubts.find((x) => x.id === menu.doubtId);
      selectedText = d?.selectedText ?? "";
      question = d?.question ?? null;
    } catch {
      /* usa o texto da marcação */
    }
    if (!selectedText) {
      selectedText =
        document.querySelector(`mark[data-doubt-id="${CSS.escape(menu.doubtId)}"]`)
          ?.textContent ?? "";
    }
    navigate("/ai", {
      state: iatlasDraftState(
        {
          selectedText,
          question,
          courseId: subject?.courseId,
          subjectId: content.subjectId,
          unitId: content.unitId,
          contentId: content.id,
          subjectName: subject?.name,
          unitName: unit?.name,
          contentTitle: content.title,
        },
        menu.doubtId,
      ),
    });
  };

  const removeDoubtMark = async (alsoDelete: boolean) => {
    const doubtId = removeDoubtId;
    setRemoveDoubtId(null);
    if (!doubtId) return;
    const removed = doubtCtl.current?.removeDoubtMark(doubtId) ?? false;
    if (!removed) {
      toast.push("Não encontrei a marcação nesta seção.", "error");
      return;
    }
    if (!alsoDelete) {
      toast.push("Marcação removida. A dúvida continua no Caderno de Dúvidas.");
      return;
    }
    try {
      await api.deleteDoubt(doubtId);
      setPendingDoubts((n) => Math.max(0, n - 1));
      toast.push("Marcação removida e dúvida excluída");
    } catch (e) {
      toast.push(
        `A marcação foi removida, mas a dúvida não pôde ser excluída: ${e instanceof Error ? e.message : String(e)}`,
        "error",
      );
    }
  };

  const startPractice = async (kind: "exercises" | "flashcards") => {
    if (!content || !(await saveBeforeLeaving())) return;
    navigate(`/study/session?kind=${kind}&content=${content.id}`);
  };

  const saveAndAdvance = async () => {
    if (!content) return;
    try {
      await saveNow();
    } catch {
      return;
    }
    if (next) navigate(`/study/${next.id}`);
    else setFinishOpen(true);
  };

  if (!content || content.id !== id) {
    return (
      <div className="space-y-3 text-sm text-[var(--color-text-muted)]">
        Carregando…
        {errorDetail && (
          <div className="rounded-lg border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 p-3 text-[var(--color-danger)]">
            <div className="mb-2">{errorDetail}</div>
            <Button size="sm" onClick={() => void navigator.clipboard.writeText(errorDetail)}>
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
  const progressPct =
    siblings.length > 0
      ? Math.round(
          (siblings.filter((s) =>
            ["understood", "mastered"].includes(String(s.mastery)),
          ).length /
            siblings.length) *
            100,
        )
      : 0;

  const fallbackBack = content.unitId
    ? `/units/${content.unitId}`
    : subject
      ? `/academic/subjects/${subject.id}`
      : "/study";

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <BackButton fallbackTo={fallbackBack} />
            <nav className="flex flex-wrap items-center gap-1 text-xs text-[var(--color-text-muted)]">
              <Link to="/academic" className="hover:text-[var(--color-accent)]">
                Acadêmico
              </Link>
              {subject && (
                <>
                  <span>/</span>
                  <Link
                    to={`/academic/subjects/${subject.id}`}
                    className="hover:text-[var(--color-accent)]"
                  >
                    {subject.name}
                  </Link>
                </>
              )}
              {unit && (
                <>
                  <span>/</span>
                  <Link to={`/units/${unit.id}`} className="hover:text-[var(--color-accent)]">
                    {unit.name}
                  </Link>
                </>
              )}
            </nav>
          </div>
          <h1 className="font-serif text-2xl font-semibold">{content.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
            <MasteryBadge mastery={content.mastery} />
            <Link
              to="/ai"
              className="text-xs text-[var(--color-accent)] hover:underline"
              title="Abrir IATLAS na Central de IA"
            >
              Consultar IATLAS
            </Link>
            {pendingDoubts > 0 && (
              <Link
                to={`/study/doubts?contentId=${content.id}`}
                className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"
              >
                <HelpCircle size={12} /> {pendingDoubts} dúvida(s)
              </Link>
            )}
            <SaveIndicator state={saveState} onRetry={() => void saveNow().catch(() => undefined)} />
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setHideDoubts((v) => !v)}
            title={hideDoubts ? "Mostrar marcações" : "Ocultar marcações"}
          >
            {hideDoubts ? <Eye size={14} /> : <EyeOff size={14} />}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Mover este conteúdo para a lixeira?")) return;
              try {
                await saveNow();
              } catch {
                return;
              }
              await api.deleteContent(content.id);
              toast.push("Conteúdo enviado para a lixeira");
              navigate(fallbackBack);
            }}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>

      {conflict && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <p>
            Esta anotação foi alterada fora deste editor enquanto havia texto não salvo aqui. A sua versão foi mantida; a
            outra não foi descartada.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() =>
                resolveConflict((q, other) => {
                  // Junta: a outra versão vai para o fim de cada seção, depois de um separador.
                  const merged: Partial<NoteFields> = {};
                  for (const k of NOTE_FIELDS) {
                    const theirs = other[k] ?? "";
                    const mine = q.current()[k] ?? "";
                    if (theirs && theirs !== mine) merged[k] = `${mine}<hr><p><em>Versão alterada fora deste editor:</em></p>${theirs}`;
                  }
                  q.update(merged);
                })
              }
            >
              Juntar as duas
            </Button>
            <Button
              size="sm"
              onClick={() => resolveConflict((q, other) => q.update(other))}
            >
              Usar a outra versão
            </Button>
            <Button size="sm" variant="ghost" onClick={() => resolveConflict()}>
              Manter só a minha
            </Button>
          </div>
        </div>
      )}
      {recoverDraft && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <span>
            Há alterações que não foram salvas nesta anotação
            {recoverDraft.editedAt
              ? ` (editadas em ${new Date(recoverDraft.editedAt).toLocaleString("pt-BR")})`
              : ""}
            . O texto abaixo é a versão salva. Escolha o que manter antes de editar.
          </span>
          <span className="flex gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const q = queueRef.current;
                if (!q || q.contentId !== recoverDraft.contentId) return;
                q.update(recoverDraft.fields);
                setContent((prev) => (prev ? { ...prev, ...q.current() } : prev));
                setRecoverDraft(null);
              }}
            >
              Restaurar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (!window.confirm("Descartar as alterações não salvas? Isso não pode ser desfeito.")) return;
                try {
                  localDraftStore().clear(recoverDraft.contentId);
                  setRecoverDraft(null);
                } catch {
                  toast.push("Não foi possível descartar o rascunho local.", "error");
                }
              }}
            >
              Descartar
            </Button>
          </span>
        </div>
      )}

      {autoStudyInfo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-accent-soft)] px-3 py-2 text-sm text-[var(--color-accent)]">
          <span>{autoStudyInfo}</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              const updated = await api.updateContentMastery(content.id, "not_started");
              if (routeId.current !== updated.id) return;
              setContent(withLocalNotes(updated));
              setAutoStudyInfo(null);
              toast.push("Alteração automática desfeita");
            }}
          >
            Desfazer
          </Button>
        </div>
      )}

      {siblings.length > 0 && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-[var(--color-text-muted)]">
              {unit ? `Unidade: ${unit.name}` : "Conteúdos da disciplina"} · Aula{" "}
              {index + 1} de {siblings.length}
            </span>
            <span className="text-xs text-[var(--color-text-faint)]">
              Progresso da unidade: {progressPct}%
            </span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
            <div
              className="h-full rounded-full bg-[var(--color-accent)] transition-all"
              style={{ width: `${((index + 1) / siblings.length) * 100}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={!prev}
              onClick={() => void goTo(prev)}
              title={prev?.title}
            >
              <ChevronLeft size={14} /> Aula anterior
            </Button>
            <Button size="sm" variant="primary" onClick={() => void saveAndAdvance()}>
              {next ? "Salvar e avançar" : "Salvar e concluir unidade"}{" "}
              <ChevronRight size={14} />
            </Button>
            <Button
              size="sm"
              disabled={!next}
              onClick={() => void goTo(next)}
              title={next?.title}
            >
              Próxima aula <ChevronRight size={14} />
            </Button>
            {unit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (await saveBeforeLeaving()) navigate(`/units/${unit.id}`);
                }}
              >
                <CornerLeftUp size={14} /> Voltar à unidade
              </Button>
            )}
          </div>
          <div className="mt-2 grid gap-1 text-xs text-[var(--color-text-muted)] sm:grid-cols-2">
            <div>{prev ? `← ${prev.title}` : "—"}</div>
            <div className="sm:text-right">{next ? `${next.title} →` : "Fim da unidade"}</div>
          </div>
        </div>
      )}

      {content.description && (
        <p className="text-sm text-[var(--color-text-muted)]">{content.description}</p>
      )}

      <div className="grid gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 md:grid-cols-3">
        <Field label="Estado de aprendizado">
          <Select
            value={content.mastery}
            onChange={async (e) => {
              const updated = await api.updateContentMastery(content.id, e.target.value);
              if (routeId.current !== updated.id) return;
              setContent(withLocalNotes(updated));
              setAutoStudyInfo(null);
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
              if (routeId.current !== updated.id) return;
              setContent(withLocalNotes(updated));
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
              const priority = e.target.valueAsNumber;
              if (!Number.isInteger(priority) || priority < 1 || priority > 5) return;
              try {
                const updated = await api.updateContentPriority(content.id, priority);
                if (routeId.current !== updated.id) return;
                setContent((prev) => prev?.id === updated.id ? { ...prev, priority: updated.priority } : prev);
              } catch (error) {
                if (routeId.current === content.id) toast.push(
                  `Não foi possível salvar a prioridade: ${error instanceof Error ? error.message : String(error)}`,
                  "error",
                );
              }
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
        <fieldset disabled={Boolean(recoverDraft)}>
          <VisualEditor
            key={`${content.id}-${tab}`}
            value={editorValue}
            readOnly={Boolean(recoverDraft)}
            hideDoubtMarks={hideDoubts}
            placeholder={`Escreva em ${TAB_LABELS[tab].toLowerCase()}…`}
            onChange={(html) => editNotes(fieldMap[tab], html)}
            onAddDoubt={recoverDraft ? undefined : (text, applyMark) => {
              setDoubtQuestion("");
              setDoubtDraft({ text, applyMark });
            }}
            onDoubtClick={recoverDraft ? undefined : (doubtId, anchor) => setDoubtMenu({ doubtId, anchor })}
            doubtController={doubtCtl}
          />
        </fieldset>
      </section>

      <section
        aria-label="Praticar este conteúdo"
        className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
      >
        <h3 className="mb-1 text-sm font-semibold">Praticar este conteúdo</h3>
        <p className="mb-3 text-xs text-[var(--color-text-muted)]">
          Só aparecem materiais associados a “{content.title}”.
        </p>
        {!related ? (
          <p className="text-xs text-[var(--color-text-faint)]">
            {isTauri() ? "Carregando materiais relacionados…" : "Disponível no aplicativo instalado."}
          </p>
        ) : related.exerciseIds.length + related.flashcardIds.length + related.mindMaps.length ===
          0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Ainda não há exercícios, flashcards ou mapas mentais associados a este conteúdo.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {related.exerciseIds.length > 0 && (
              <Button size="sm" variant="primary" onClick={() => void startPractice("exercises")}>
                <Dumbbell size={14} /> Exercícios relacionados ({related.exerciseIds.length})
              </Button>
            )}
            {related.flashcardIds.length > 0 && (
              <Button size="sm" onClick={() => void startPractice("flashcards")}>
                <BookCopy size={14} /> Revisar flashcards ({related.flashcardIds.length})
              </Button>
            )}
            {related.mindMaps.map((m) => (
              <Button
                key={m.id}
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (await saveBeforeLeaving()) navigate(`/tools/mindmaps?map=${m.id}`);
                }}
              >
                <Network size={14} /> {m.title}
              </Button>
            ))}
          </div>
        )}
      </section>

      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Finalizar esta aula</h3>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["studying", "Em estudo"],
              ["needs_review", "Precisa de revisão"],
              ["understood", "Compreendido"],
              ["mastered", "Dominado"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={content.mastery === value ? "primary" : "ghost"}
              onClick={async () => {
                const updated = await api.updateContentMastery(content.id, value);
                if (routeId.current !== updated.id) return;
                setContent(withLocalNotes(updated));
                setAutoStudyInfo(null);
              }}
            >
              {label}
            </Button>
          ))}
          <Button size="sm" variant="primary" onClick={() => void saveAndAdvance()}>
            Salvar e avançar
          </Button>
        </div>
      </div>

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
          <div className="rounded-lg bg-[var(--color-bg-soft)] p-3">
            <Markdown
              content={htmlToMd(String(aiFieldMap[tab] || "")) || "_Sem comentário da IA nesta área._"}
            />
          </div>
        </div>
      </details>

      <ContentVersionCompare
        open={compareOpen}
        title={`Comparar — ${TAB_LABELS[tab]}`}
        aiRaw={String(aiFieldMap[tab] || "")}
        currentRaw={editorValue}
        onClose={() => setCompareOpen(false)}
        onApply={(_mode, nextHtml) => {
          editNotes(fieldMap[tab], nextHtml);
          setCompareOpen(false);
          toast.push("Material atualizado a partir da comparação");
        }}
      />

      {doubtDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 shadow-xl">
            <h3 className="font-semibold">Adicionar dúvida</h3>
            <div className="rounded-md bg-[var(--color-bg-soft)] p-2 text-sm italic">
              “{doubtDraft.text}”
            </div>
            <Field label="Sua dúvida (opcional)">
              <Textarea
                value={doubtQuestion}
                onChange={(e) => setDoubtQuestion(e.target.value)}
                placeholder="O que ainda não está claro neste trecho?"
              />
            </Field>
            <p className="text-xs text-[var(--color-text-muted)]">
              {subject?.name}
              {unit ? ` · ${unit.name}` : ""} · {content.title} · {TAB_LABELS[tab]}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDoubtDraft(null)}>Cancelar</Button>
              <Button
                variant="primary"
                onClick={async () => {
                  const row = await api.createDoubt({
                    courseId: subject?.courseId,
                    subjectId: content.subjectId,
                    unitId: content.unitId,
                    contentId: content.id,
                    section: tab,
                    selectedText: doubtDraft.text,
                    question: doubtQuestion || null,
                    priority: 3,
                    highlightId: undefined,
                    anchorJson: JSON.stringify({ section: tab, text: doubtDraft.text }),
                  });
                  doubtDraft.applyMark(row.id);
                  setDoubtDraft(null);
                  setPendingDoubts((n) => n + 1);
                  toast.push("Dúvida registrada");
                }}
              >
                Salvar dúvida
              </Button>
            </div>
          </div>
        </div>
      )}

      {doubtMenu && (
        <DoubtMarkMenu
          anchor={doubtMenu.anchor}
          onAction={(a) => void onDoubtAction(a)}
          onClose={() => setDoubtMenu(null)}
        />
      )}

      {removeDoubtId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-doubt-title"
          onKeyDown={(e) => e.key === "Escape" && setRemoveDoubtId(null)}
        >
          <div className="w-full max-w-md space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 shadow-xl">
            <h3 id="remove-doubt-title" className="font-semibold">
              Remover marcação
            </h3>
            <p className="text-sm text-[var(--color-text-muted)]">
              O texto da anotação não muda: só o destaque amarelo sai.
            </p>
            <div className="flex flex-col gap-2">
              <Button variant="primary" autoFocus onClick={() => void removeDoubtMark(false)}>
                Remover só a marcação (manter a dúvida no caderno)
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  if (
                    window.confirm(
                      "Excluir também a dúvida do Caderno de Dúvidas? A pergunta e a explicação registradas deixam de aparecer e não podem ser restauradas pela Lixeira.",
                    )
                  ) {
                    void removeDoubtMark(true);
                  }
                }}
              >
                Remover a marcação e excluir a dúvida
              </Button>
              <Button variant="ghost" onClick={() => setRemoveDoubtId(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {finishOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 shadow-xl">
            <h3 className="font-semibold">Unidade concluída nesta sessão</h3>
            <p className="text-sm text-[var(--color-text-muted)]">
              Progresso: {progressPct}% dos conteúdos compreendidos/dominados.
            </p>
            <ul className="space-y-1 text-sm">
              <li>
                Precisam de revisão:{" "}
                {siblings.filter((s) => s.mastery === "needs_review").length}
              </li>
              <li>Dúvidas pendentes neste conteúdo: {pendingDoubts}</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              {unit && (
                <Button variant="primary" onClick={() => navigate(`/units/${unit.id}`)}>
                  Voltar à unidade
                </Button>
              )}
              <Button onClick={() => navigate("/doubts")}>Caderno de Dúvidas</Button>
              {related && related.exerciseIds.length > 0 ? (
                <Button onClick={() => void startPractice("exercises")}>
                  Exercícios desta aula
                </Button>
              ) : (
                <Button onClick={() => navigate("/exercises")}>Exercícios</Button>
              )}
              {related && related.flashcardIds.length > 0 ? (
                <Button onClick={() => void startPractice("flashcards")}>
                  Flashcards desta aula
                </Button>
              ) : (
                <Button onClick={() => navigate("/flashcards")}>Flashcards</Button>
              )}
              <Button onClick={() => setFinishOpen(false)}>Fechar</Button>
            </div>
          </div>
        </div>
      )}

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

/** ATL-050: estado discreto do salvamento. "Salvo" só depois da confirmação do host. */
function SaveIndicator({ state, onRetry }: { state: SaveState | null; onRetry: () => void }) {
  if (state?.status === "error") {
    return (
      <span role="alert" className="inline-flex items-center gap-2 text-xs text-[var(--color-danger)]">
        Não foi possível salvar.
        {!state.hasRecovery && " Sem rascunho local."}
        <button type="button" className="underline" onClick={onRetry} title={state.error ?? undefined}>
          Tentar novamente
        </button>
      </span>
    );
  }
  const text =
    state?.status === "saving"
      ? "Salvando…"
      : state?.status === "pending"
        ? "Alterações não salvas"
        : state?.status === "saved" && state.savedAt
          ? `Salvo às ${state.savedAt.toLocaleTimeString("pt-BR")}`
          : "Salvamento automático";
  return (
    <span role="status" aria-live="polite" className="text-xs">
      {text}
      {state?.dirty && !state.hasRecovery && " · Sem rascunho local"}
    </span>
  );
}
