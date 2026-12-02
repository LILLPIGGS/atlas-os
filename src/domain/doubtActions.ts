/**
 * Ações do menu de uma dúvida marcada na anotação (0.5.2.6).
 * Funções puras: testáveis sem interface.
 */
import type { AiContextScope } from "@/ai/types";

export type DoubtContext = {
  selectedText: string;
  question?: string | null;
  courseId?: string | null;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
  subjectName?: string | null;
  unitName?: string | null;
  contentTitle?: string | null;
};

/** Estado de navegação enviado para a Central de IA (não aparece no campo de mensagem). */
export type IatlasDraftState = {
  iatlasDraft: string;
  iatlasScope: AiContextScope;
  /** Contexto acadêmico interno — só para exibir "a partir de…" e orientar a busca. */
  iatlasOrigin?: { contentId?: string | null; contentTitle?: string | null; doubtId?: string };
};

const MAX_TOPIC = 90;

function clean(text: string): string {
  return text.replace(/\s+/g, " ").replace(/^[\s"“”'«»]+|[\s"“”'«».,;:]+$/g, "").trim();
}

/**
 * Mensagem pré-preenchida (editável, nunca enviada automaticamente).
 * Trecho curto vira o tema; trecho longo vira citação resumida.
 */
export function buildIatlasDoubtMessage(ctx: DoubtContext): string {
  const text = clean(ctx.selectedText);
  const question = clean(ctx.question ?? "");
  const topic =
    text.length === 0
      ? (ctx.contentTitle ?? "este conteúdo")
      : text.length <= MAX_TOPIC
        ? text
        : `o trecho “${text.slice(0, MAX_TOPIC).replace(/\s+\S*$/, "")}…”`;
  const base = `Estou com dúvida sobre ${topic}.`;
  if (question) {
    const q = /[?!.]$/.test(question) ? question : `${question}?`;
    return `${base} ${q} Você pode me explicar de forma didática?`;
  }
  return `${base} Você pode me explicar esse conceito de forma didática?`;
}

/** Escopo da busca da IATLAS: prioriza a disciplina da dúvida, sem restringir demais. */
export function scopeForDoubt(ctx: DoubtContext): AiContextScope {
  if (!ctx.subjectId) return { mode: "all" };
  return { mode: "subject", courseId: ctx.courseId ?? null, subjectId: ctx.subjectId };
}

export function iatlasDraftState(ctx: DoubtContext, doubtId?: string): IatlasDraftState {
  return {
    iatlasDraft: buildIatlasDoubtMessage(ctx),
    iatlasScope: scopeForDoubt(ctx),
    iatlasOrigin: { contentId: ctx.contentId, contentTitle: ctx.contentTitle, doubtId },
  };
}

/** Lê o estado de navegação com segurança (pode vir de qualquer lugar). */
export function readIatlasDraftState(state: unknown): IatlasDraftState | null {
  if (!state || typeof state !== "object") return null;
  const s = state as Partial<IatlasDraftState>;
  if (typeof s.iatlasDraft !== "string" || !s.iatlasDraft.trim()) return null;
  const scope = s.iatlasScope && typeof s.iatlasScope === "object" ? s.iatlasScope : { mode: "all" as const };
  return { iatlasDraft: s.iatlasDraft.slice(0, 2000), iatlasScope: scope, iatlasOrigin: s.iatlasOrigin };
}

/** Link para a dúvida específica no Caderno de Dúvidas, com retorno à anotação. */
export function doubtDetailPath(doubtId: string, returnTo?: string): string {
  const q = new URLSearchParams({ doubt: doubtId });
  if (returnTo && returnTo.startsWith("/")) q.set("from", returnTo);
  return `/study/doubts?${q.toString()}`;
}

/** Só aceita caminhos internos como destino de retorno. */
export function safeReturnPath(from: string | null | undefined): string | null {
  if (!from || !from.startsWith("/") || from.startsWith("//")) return null;
  return from;
}
