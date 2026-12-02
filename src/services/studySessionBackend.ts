/**
 * Onde as sessões de estudo são gravadas.
 *
 * - Aplicativo instalado: comandos do host (regras de domínio em `commands/study.rs`, gravação
 *   imediata, retomada após recarregar).
 * - Modo navegador (desenvolvimento): sessão só em memória; tentativas e revisões vão para o
 *   armazenamento local do navegador, mas o domínio automático não é aplicado — a tela avisa.
 */
import { api } from "@/services/api";
import { isTauri } from "@/lib/utils";
import type {
  SessionAnswerResult,
  SessionDetail,
  SessionSummary,
  StudySession,
  StudySessionKind,
} from "@/types/study";

export interface SessionAnswerInput {
  sessionId: string;
  itemId: string;
  rating?: "again" | "hard" | "good" | "easy";
  isCorrect?: boolean;
  answerGiven?: string;
}

export interface StudySessionBackend {
  /** false = domínio automático não é aplicado (modo navegador). */
  readonly appliesMastery: boolean;
  start(kind: StudySessionKind, contentId: string | null, itemIds: string[]): Promise<StudySession>;
  detail(sessionId: string): Promise<SessionDetail>;
  answer(input: SessionAnswerInput): Promise<SessionAnswerResult>;
  finish(sessionId: string, endedEarly: boolean): Promise<SessionSummary>;
}

export const hostSessionBackend: StudySessionBackend = {
  appliesMastery: true,
  start: (kind, contentId, itemIds) => api.startStudySession(kind, contentId, itemIds),
  detail: (id) => api.getStudySession(id),
  answer: (input) => api.recordSessionAnswer(input),
  finish: (id, endedEarly) => api.finishStudySession(id, endedEarly),
};

type MemSession = SessionDetail & { finished?: SessionSummary };
const memory = new Map<string, MemSession>();

export const browserSessionBackend: StudySessionBackend = {
  appliesMastery: false,
  async start(kind, contentId, itemIds) {
    const unique = [...new Set(itemIds)];
    if (!unique.length) throw new Error("Não há materiais para esta sessão.");
    const session: StudySession = {
      id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      contentId,
      itemIds: unique,
      status: "active",
      masteryBefore: null,
      startedAt: new Date().toISOString(),
    };
    memory.set(session.id, { session, answers: [] });
    return session;
  },
  async detail(id) {
    const m = memory.get(id);
    if (!m) throw new Error("Sessão não encontrada");
    return { session: m.session, answers: [...m.answers] };
  },
  async answer(input) {
    const m = memory.get(input.sessionId);
    if (!m) throw new Error("Sessão não encontrada");
    if (m.session.status !== "active") throw new Error("Esta sessão já foi encerrada.");
    if (!m.session.itemIds.includes(input.itemId)) throw new Error("Este item não faz parte da sessão.");
    const prev = m.answers.find((a) => a.itemId === input.itemId);
    if (prev) return { outcome: prev.outcome, duplicate: true, masteryAfter: null };
    let outcome: "correct" | "wrong";
    if (m.session.kind === "flashcards") {
      if (!input.rating) throw new Error("Avalie o cartão.");
      await api.reviewFlashcard(input.itemId, input.rating);
      outcome = input.rating === "again" ? "wrong" : "correct";
    } else {
      if (input.isCorrect === undefined) throw new Error("Informe acerto ou erro.");
      await api.recordAttempt({ exerciseId: input.itemId, answerGiven: input.answerGiven, isCorrect: input.isCorrect });
      outcome = input.isCorrect ? "correct" : "wrong";
    }
    m.answers.push({ itemId: input.itemId, outcome, rating: input.rating ?? null });
    return { outcome, duplicate: false, masteryAfter: null };
  },
  async finish(id, endedEarly) {
    const m = memory.get(id);
    if (!m) throw new Error("Sessão não encontrada");
    if (m.finished) return m.finished;
    const correct = m.answers.filter((a) => a.outcome === "correct").length;
    const wrong = m.answers.length - correct;
    m.session = { ...m.session, status: endedEarly ? "ended_early" : "completed" };
    m.finished = {
      sessionId: id,
      kind: m.session.kind,
      contentId: m.session.contentId,
      status: m.session.status,
      total: m.session.itemIds.length,
      answered: m.answers.length,
      correct,
      wrong,
      skipped: m.session.itemIds.length - m.answers.length,
      masteryBefore: null,
      masteryAfter: null,
      grantedMastery: false,
    };
    return m.finished;
  },
};

export function defaultSessionBackend(): StudySessionBackend {
  return isTauri() ? hostSessionBackend : browserSessionBackend;
}
