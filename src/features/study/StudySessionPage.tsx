/**
 * Sessão de estudo 0.5.2.6 — exercícios ou flashcards de um conteúdo (ou revisão de um baralho).
 *
 * URL: /study/session?kind=exercises|flashcards&content=ID   (materiais associados ao conteúdo)
 *      /study/session?kind=flashcards&deck=ID | &due=all      (revisão de vencidos)
 *      …&session=ID  (adicionado ao iniciar: recarregar retoma a mesma sessão)
 *      …&after=exercises|flashcards  (modalidade já feita antes — evita ida-e-volta)
 *
 * Cada resposta é gravada na hora (um erro rebaixa o conteúdo imediatamente, mesmo que a
 * sessão seja encerrada antes do fim). As regras de domínio ficam no host.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, Eye, Flag, X } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Exercise } from "@/types/models";
import type { Flashcard } from "@/types/v2";
import type { SessionSummary, StudySession, StudySessionKind } from "@/types/study";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Input";
import { Markdown } from "@/components/Markdown";
import { MasteryBadge } from "@/components/MasteryBadge";
import { useToast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/errors";
import {
  RATINGS,
  answer as answerState,
  checkChoice,
  choicesOf,
  initialItemStates,
  isChoiceExercise,
  nextUnanswered,
  progressOf,
  ratingOutcome,
  resultActions,
  visit,
  type FlashcardRating,
  type ItemStates,
  type ResultActionId,
} from "@/domain/sessionRunner";
import { defaultSessionBackend, type StudySessionBackend } from "@/services/studySessionBackend";
import { MathText } from "@/components/SafeMarkdown";

type Item =
  | { kind: "exercises"; id: string; exercise: Exercise | null }
  | { kind: "flashcards"; id: string; card: Flashcard | null };

type Phase =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "running" }
  | { name: "results"; summary: SessionSummary };

/** Remonta a sessão quando o pedido muda (ex.: de exercícios para flashcards no resultado). */
export function StudySessionRoute({ backend }: { backend?: StudySessionBackend } = {}) {
  const [params] = useSearchParams();
  const key = ["kind", "content", "deck", "due", "after"].map((k) => params.get(k) ?? "").join("|");
  return <StudySessionPage key={key} backend={backend} />;
}

export function StudySessionPage({ backend: injected }: { backend?: StudySessionBackend } = {}) {
  const backend = useMemo(() => injected ?? defaultSessionBackend(), [injected]);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const kindParam = params.get("kind") as StudySessionKind | null;
  const contentParam = params.get("content");
  const deckParam = params.get("deck");
  const dueParam = params.get("due");
  const afterParam = params.get("after") as StudySessionKind | null;

  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [session, setSession] = useState<StudySession | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [states, setStates] = useState<ItemStates>({});
  const [index, setIndex] = useState(0);
  const [content, setContent] = useState<Content | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const loadedFor = useRef<string | null>(null);
  /** Evita abrir duas sessões (efeito duplo do StrictMode / cliques repetidos). */
  const starting = useRef(false);

  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const current = items[index];
  const progress = progressOf(itemIds, states, current?.id);

  const loadItems = async (kind: StudySessionKind, ids: string[]): Promise<Item[]> => {
    if (kind === "exercises") {
      const rows = await Promise.all(ids.map((id) => api.getExercise(id).catch(() => null)));
      return ids.map((id, i) => ({ kind: "exercises", id, exercise: rows[i] ?? null }));
    }
    const all = await api.listFlashcards();
    const byId = new Map(all.map((c) => [c.id, c]));
    return ids.map((id) => ({ kind: "flashcards", id, card: byId.get(id) ?? null }));
  };

  const open = useCallback(async () => {
    const sessionParam = params.get("session");
    if (sessionParam && loadedFor.current === sessionParam) return;
    if (!sessionParam) {
      if (starting.current) return;
      starting.current = true;
    }
    setPhase({ name: "loading" });
    try {
      let s: StudySession;
      let answers: { itemId: string; outcome: string; rating?: string | null }[] = [];
      if (sessionParam) {
        const d = await backend.detail(sessionParam);
        s = d.session;
        answers = d.answers;
      } else {
        if (kindParam !== "exercises" && kindParam !== "flashcards") {
          throw new Error("Tipo de sessão inválido.");
        }
        let ids: string[] = [];
        if (contentParam) {
          const rel = await api.listRelatedMaterials(contentParam);
          ids = kindParam === "exercises" ? rel.exerciseIds : rel.flashcardIds;
        } else if (kindParam === "flashcards" && (deckParam || dueParam)) {
          ids = (await api.getDueFlashcards(deckParam ?? undefined, 80)).map((c) => c.id);
        } else {
          throw new Error("Escolha um conteúdo para praticar.");
        }
        if (!ids.length) {
          throw new Error(
            kindParam === "exercises"
              ? "Não há exercícios associados a este conteúdo."
              : contentParam
                ? "Não há flashcards associados a este conteúdo."
                : "Nenhum cartão vencido para revisar.",
          );
        }
        s = await backend.start(kindParam, contentParam, ids);
        loadedFor.current = s.id;
        const next = new URLSearchParams(params);
        next.set("session", s.id);
        setParams(next, { replace: true });
      }
      loadedFor.current = s.id;
      setSession(s);
      if (s.contentId) setContent(await api.getContent(s.contentId).catch(() => null));
      const its = await loadItems(s.kind, s.itemIds);
      setItems(its);
      let st = initialItemStates(s.itemIds, answers);
      if (s.status !== "active") {
        setStates(st);
        setPhase({ name: "results", summary: await backend.finish(s.id, s.status === "ended_early") });
        return;
      }
      const first = nextUnanswered(s.itemIds, st, -1);
      const start = first < 0 ? 0 : first;
      st = visit(st, s.itemIds[start]);
      setStates(st);
      setIndex(start);
      setPhase({ name: "running" });
    } catch (e) {
      setPhase({ name: "error", message: errorMessage(e) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, params]);

  useEffect(() => {
    void open();
  }, [open]);

  const goTo = (i: number) => {
    if (i < 0 || i >= items.length) return;
    setIndex(i);
    setStates((st) => visit(st, items[i].id));
    setConfirmEnd(false);
  };

  const finish = async (endedEarly: boolean) => {
    if (!session || busy) return;
    setBusy(true);
    try {
      const summary = await backend.finish(session.id, endedEarly);
      setConfirmEnd(false);
      setPhase({ name: "results", summary });
    } catch (e) {
      toast.push(`Não foi possível encerrar a sessão: ${errorMessage(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const record = async (
    itemId: string,
    input: { rating?: FlashcardRating; isCorrect?: boolean; answerGiven?: string },
  ): Promise<boolean> => {
    if (!session || busy) return false;
    setBusy(true);
    try {
      const r = await backend.answer({ sessionId: session.id, itemId, ...input });
      setStates((st) => answerState(st, itemId, r.outcome, input.rating));
      if (r.outcome === "wrong" && session.contentId && backend.appliesMastery && !r.duplicate) {
        toast.push("Erro registrado: o conteúdo passa a Compreendido.", "info");
      }
      return true;
    } catch (e) {
      toast.push(`A resposta não foi registrada: ${errorMessage(e)}`, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const rateCard = async (rating: FlashcardRating) => {
    if (!current) return;
    const ok = await record(current.id, { rating });
    if (!ok) return;
    // Avança para o próximo cartão sem resposta; terminou tudo → resultado.
    const st = answerState(states, current.id, ratingOutcome(rating), rating);
    const nxt = nextUnanswered(itemIds, st, index);
    if (nxt < 0) await finish(false);
    else goTo(nxt);
  };

  const requestEnd = () => {
    if (progress.remaining === 0) void finish(false);
    else setConfirmEnd(true);
  };

  const onResultAction = async (id: ResultActionId) => {
    const s = phase.name === "results" ? phase.summary : null;
    if (!s) return;
    const c = s.contentId;
    switch (id) {
      case "review_flashcards":
        navigate(`/study/session?kind=flashcards&content=${c}&after=exercises`, { replace: true });
        break;
      case "practice_exercises":
        navigate(`/study/session?kind=exercises&content=${c}&after=flashcards`, { replace: true });
        break;
      case "next_content": {
        const n = c ? await api.getContentNeighbors(c).catch(() => null) : null;
        if (n?.next) navigate(`/study/${n.next.id}`);
        else toast.push("Este é o último conteúdo da unidade.", "info");
        break;
      }
      case "review_mistakes":
      case "back_to_notes":
        navigate(`/study/${c}?section=notes`);
        break;
      case "back_to_list":
        navigate(s.kind === "flashcards" ? "/study/flashcards" : "/study/exercises");
        break;
    }
  };

  if (phase.name === "loading") {
    return <div className="text-sm text-[var(--color-text-muted)]">Preparando a sessão…</div>;
  }
  if (phase.name === "error") {
    return (
      <div className="mx-auto max-w-xl space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-5" role="alert">
        <h1 className="font-serif text-xl font-semibold">Sessão de estudo</h1>
        <p className="text-sm text-[var(--color-text-muted)]">{phase.message}</p>
        <div className="flex flex-wrap gap-2">
          {contentParam && (
            <Button variant="primary" onClick={() => navigate(`/study/${contentParam}`)}>
              Voltar ao conteúdo
            </Button>
          )}
          <Button onClick={() => navigate(-1)}>Voltar</Button>
        </div>
      </div>
    );
  }
  if (phase.name === "results") {
    return (
      <SessionResults
        summary={phase.summary}
        content={content}
        items={items}
        states={states}
        appliesMastery={backend.appliesMastery}
        after={afterParam}
        onAction={(a) => void onResultAction(a)}
      />
    );
  }

  const kind = session?.kind ?? kindParam ?? "exercises";
  const title =
    kind === "exercises" ? "Exercícios" : content ? "Flashcards" : "Revisão de flashcards";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="font-serif text-2xl font-semibold">
              {title}
              {content ? `: ${content.title}` : ""}
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]" aria-live="polite">
              Item {index + 1} de {progress.total} · {progress.answered} respondido(s) ·{" "}
              {progress.skipped} pulado(s) · {progress.visited} visto(s)
            </p>
          </div>
          <Button variant="ghost" onClick={requestEnd} disabled={busy}>
            <Flag size={14} /> Encerrar sessão
          </Button>
        </div>
        <div
          className="flex h-1.5 gap-0.5 overflow-hidden rounded-full"
          role="progressbar"
          aria-label="Progresso da sessão"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.answered}
        >
          {items.map((it, i) => {
            const s = states[it.id];
            const color = s?.outcome === "correct"
              ? "bg-[var(--color-success)]"
              : s?.outcome === "wrong"
                ? "bg-[var(--color-danger)]"
                : i === index
                  ? "bg-[var(--color-accent)]"
                  : s?.visited
                    ? "bg-[var(--color-warning)]/60"
                    : "bg-[var(--color-bg-soft)]";
            return <div key={it.id} className={`h-full flex-1 ${color}`} />;
          })}
        </div>
        {!backend.appliesMastery && (
          <p className="text-xs text-[var(--color-text-faint)]">
            Modo navegador: as respostas ficam registradas, mas o domínio automático só é aplicado no
            aplicativo instalado.
          </p>
        )}
      </header>

      {confirmEnd && (
        <div
          role="alertdialog"
          aria-labelledby="end-title"
          className="space-y-2 rounded-xl border border-[var(--color-warning)]/50 bg-[var(--color-warning)]/10 p-4 text-sm"
        >
          <p id="end-title" className="font-medium">
            Encerrar agora? {progress.remaining} item(ns) ficam sem resposta.
          </p>
          <p className="text-[var(--color-text-muted)]">
            Itens pulados não contam como erro, mas uma sessão incompleta não concede Dominado.
            {progress.wrong > 0 && " Os erros já registrados continuam valendo."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void finish(true)} disabled={busy}>
              Encerrar e ver o resultado
            </Button>
            <Button onClick={() => setConfirmEnd(false)}>Continuar estudando</Button>
          </div>
        </div>
      )}

      {current?.kind === "exercises" && (
        <ExerciseItem
          key={current.id}
          exercise={current.exercise}
          state={states[current.id]}
          busy={busy}
          onAnswer={(isCorrect, given) => void record(current.id, { isCorrect, answerGiven: given })}
        />
      )}
      {current?.kind === "flashcards" && (
        <FlashcardItem
          key={current.id}
          card={current.card}
          state={states[current.id]}
          busy={busy}
          onRate={(r) => void rateCard(r)}
        />
      )}

      <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Navegação da sessão">
        <Button onClick={() => goTo(index - 1)} disabled={index === 0 || busy}>
          <ChevronLeft size={14} /> Anterior
        </Button>
        {progress.remaining === 0 ? (
          <Button variant="primary" onClick={() => void finish(false)} disabled={busy}>
            Concluir sessão e ver o resultado
          </Button>
        ) : (
          <Button
            variant={states[current?.id ?? ""]?.outcome ? "primary" : "secondary"}
            onClick={() => goTo(index + 1)}
            disabled={index >= items.length - 1 || busy}
          >
            {states[current?.id ?? ""]?.outcome ? "Próximo" : "Pular"} <ChevronRight size={14} />
          </Button>
        )}
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ExerciseItem({
  exercise,
  state,
  busy,
  onAnswer,
}: {
  exercise: Exercise | null;
  state?: { outcome?: "correct" | "wrong" };
  busy: boolean;
  onAnswer: (isCorrect: boolean, given?: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [showKey, setShowKey] = useState(false);

  if (!exercise) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--color-border)] p-5 text-sm text-[var(--color-text-muted)]">
        Este exercício foi excluído depois que a sessão começou. Pule para o próximo.
      </p>
    );
  }
  const answered = state?.outcome;
  const choice = isChoiceExercise(exercise);
  const options = choicesOf(exercise);
  const autoCheck = choice && selected ? checkChoice(exercise, selected) : null;
  const needsSelfAssessment = !choice || (selected !== null && autoCheck === null);
  const revealKey = answered || showKey;

  return (
    <section className="space-y-3" aria-label="Exercício">
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-5">
        <h2 className="mb-2 font-semibold"><MathText text={exercise.title} /></h2>
        <Markdown content={exercise.stemMd} />
      </div>

      {choice ? (
        <div className="space-y-2" role="radiogroup" aria-label="Alternativas">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={selected === o.id}
              disabled={Boolean(answered) || busy}
              onClick={() => setSelected(o.id)}
              className={`flex w-full rounded-lg border px-4 py-3 text-left text-sm transition ${
                answered && o.correct
                  ? "border-[var(--color-success)] bg-[var(--color-success)]/10"
                  : selected === o.id
                    ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                    : "border-[var(--color-border)] hover:bg-[var(--color-bg-soft)]"
              }`}
            >
              <MathText text={o.text} />
            </button>
          ))}
        </div>
      ) : (
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Sua resposta (opcional)…"
          disabled={Boolean(answered)}
          aria-label="Sua resposta"
        />
      )}

      {answered ? (
        <Badge tone={answered === "correct" ? "success" : "danger"}>
          {answered === "correct" ? "Acerto registrado" : "Erro registrado"}
        </Badge>
      ) : choice && autoCheck !== null ? (
        <Button
          variant="primary"
          disabled={!selected || busy}
          onClick={() => onAnswer(Boolean(autoCheck), selected ?? undefined)}
        >
          Verificar
        </Button>
      ) : (
        <div className="space-y-2">
          {!showKey && (exercise.answerMd || exercise.solutionMd) && (
            <Button onClick={() => setShowKey(true)} disabled={choice && !selected}>
              <Eye size={14} /> Ver resposta esperada
            </Button>
          )}
          {needsSelfAssessment && (showKey || !(exercise.answerMd || exercise.solutionMd)) && (
            <div className="flex flex-wrap gap-2">
              <span className="self-center text-sm text-[var(--color-text-muted)]">Como foi?</span>
              <Button variant="primary" disabled={busy} onClick={() => onAnswer(true, (choice ? selected : text) || undefined)}>
                <Check size={14} /> Acertei
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => onAnswer(false, (choice ? selected : text) || undefined)}>
                <X size={14} /> Errei
              </Button>
            </div>
          )}
        </div>
      )}

      {revealKey && (exercise.answerMd || exercise.solutionMd) && (
        <div className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          {exercise.answerMd && (
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-[var(--color-text-faint)]">Resposta</div>
              <Markdown content={exercise.answerMd} />
            </div>
          )}
          {exercise.solutionMd && (
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-[var(--color-text-faint)]">Resolução</div>
              <Markdown content={exercise.solutionMd} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function FlashcardItem({
  card,
  state,
  busy,
  onRate,
}: {
  card: Flashcard | null;
  state?: { outcome?: "correct" | "wrong"; rating?: string | null };
  busy: boolean;
  onRate: (r: FlashcardRating) => void;
}) {
  const answered = Boolean(state?.outcome);
  const [revealed, setRevealed] = useState(answered);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!revealed && (e.key === " " || e.key === "Enter") && t?.tagName !== "BUTTON") {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed && !answered && !busy && ["1", "2", "3", "4"].includes(e.key)) {
        onRate(RATINGS[Number(e.key) - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed, answered, busy, onRate]);

  if (!card) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--color-border)] p-5 text-sm text-[var(--color-text-muted)]">
        Este cartão foi excluído depois que a sessão começou. Pule para o próximo.
      </p>
    );
  }
  const ratedLabel = RATINGS.find((r) => r.id === state?.rating)?.label;

  return (
    <section className="space-y-3" aria-label="Flashcard">
      <div className="min-h-[240px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-6">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
          Frente
        </div>
        <Markdown content={card.frontMd} />
        {revealed && (
          <>
            <hr className="my-4 border-[var(--color-border-subtle)]" />
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
              Verso
            </div>
            <Markdown content={card.backMd} />
            {card.extraMd && (
              <div className="mt-3 text-sm text-[var(--color-text-muted)]">
                <Markdown content={card.extraMd} />
              </div>
            )}
          </>
        )}
      </div>
      {answered ? (
        <Badge tone={state?.outcome === "correct" ? "success" : "danger"}>
          Avaliado: {ratedLabel ?? (state?.outcome === "correct" ? "acerto" : "erro")}
        </Badge>
      ) : !revealed ? (
        <Button variant="primary" size="lg" onClick={() => setRevealed(true)}>
          Mostrar resposta
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Como você foi?">
          {RATINGS.map((r, i) => (
            <Button
              key={r.id}
              variant={r.id === "again" ? "danger" : "secondary"}
              disabled={busy}
              onClick={() => onRate(r.id)}
              title={`Tecla ${i + 1}`}
            >
              {r.label}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

function SessionResults({
  summary,
  content,
  items,
  states,
  appliesMastery,
  after,
  onAction,
}: {
  summary: SessionSummary;
  content: Content | null;
  items: Item[];
  states: ItemStates;
  appliesMastery: boolean;
  after: StudySessionKind | null;
  onAction: (id: ResultActionId) => void;
}) {
  const [related, setRelated] = useState<{ ex: number; fc: number } | null>(null);
  const [hasNext, setHasNext] = useState(false);

  useEffect(() => {
    if (!summary.contentId) {
      setRelated({ ex: 0, fc: 0 });
      return;
    }
    void api
      .listRelatedMaterials(summary.contentId)
      .then((r) => setRelated({ ex: r.exerciseIds.length, fc: r.flashcardIds.length }))
      .catch(() => setRelated({ ex: 0, fc: 0 }));
    void api
      .getContentNeighbors(summary.contentId)
      .then((n) => setHasNext(Boolean(n.next)))
      .catch(() => setHasNext(false));
  }, [summary.contentId]);

  const actions = related
    ? resultActions({
        summary,
        relatedExercises: related.ex,
        relatedFlashcards: related.fc,
        hasNextContent: hasNext,
        after,
      })
    : [];

  let verdict: string;
  if (!appliesMastery) verdict = "Modo navegador: o domínio automático não foi aplicado.";
  else if (!summary.contentId)
    verdict = summary.wrong > 0
      ? "Os erros rebaixaram para Compreendido os conteúdos desses cartões. Revisões gerais não concedem Dominado: pratique pelo conteúdo."
      : "Revisões gerais não concedem Dominado: o domínio automático vale para sessões de um conteúdo.";
  else if (summary.grantedMastery) verdict = "Sessão completa sem erros: o conteúdo está Dominado.";
  else if (summary.wrong > 0)
    verdict = "Houve erro, então o conteúdo ficou como Compreendido. Uma nova sessão completa sem erros recupera o Dominado.";
  else if (summary.status === "ended_early")
    verdict = "Sessão encerrada antes do fim: o estado do conteúdo não mudou. Complete uma sessão sem erros para alcançar Dominado.";
  else
    verdict = "Sem erros nesta sessão, mas houve erro neste conteúdo em outra atividade iniciada depois dela: o Dominado não foi concedido.";

  const wrongItems = items.filter((it) => states[it.id]?.outcome === "wrong");
  const itemLabel = (it: Item) =>
    it.kind === "exercises" ? it.exercise?.title ?? "Exercício excluído" : (it.card?.frontMd ?? "Cartão excluído").slice(0, 90);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Resultado da sessão</h1>
        {content && <p className="text-sm text-[var(--color-text-muted)]">{content.title}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="list" aria-label="Resumo">
        {[
          ["Acertos", summary.correct, "text-[var(--color-success)]"],
          ["Erros", summary.wrong, "text-[var(--color-danger)]"],
          ["Pulados", summary.skipped, "text-[var(--color-text-muted)]"],
          ["Total", summary.total, ""],
        ].map(([label, value, cls]) => (
          <div key={label as string} role="listitem" className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 text-center">
            <div className={`text-2xl font-semibold ${cls}`}>{value as number}</div>
            <div className="text-xs text-[var(--color-text-muted)]">{label as string}</div>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4" role="status">
        {summary.contentId && appliesMastery && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[var(--color-text-muted)]">Domínio do conteúdo:</span>
            <MasteryBadge mastery={summary.masteryBefore ?? "not_started"} />
            <ChevronRight size={14} className="text-[var(--color-text-faint)]" />
            <MasteryBadge mastery={summary.masteryAfter ?? summary.masteryBefore ?? "not_started"} />
          </div>
        )}
        <p className="text-sm">{verdict}</p>
        {summary.status === "ended_early" && (
          <p className="text-xs text-[var(--color-text-faint)]">Sessão encerrada antes do fim.</p>
        )}
      </div>

      {wrongItems.length > 0 && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] p-4">
          <h2 className="mb-2 text-sm font-semibold">Para rever</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-muted)]">
            {wrongItems.map((it) => (
              <li key={it.id}><MathText text={itemLabel(it)} /></li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button key={a.id} variant={a.primary ? "primary" : "secondary"} onClick={() => onAction(a.id)}>
            {a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
