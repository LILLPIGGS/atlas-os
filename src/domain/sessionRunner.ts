/**
 * Sessões de estudo 0.5.2.6 — lógica pura do executor (sem React, sem banco).
 *
 * As regras de domínio (Dominado/Compreendido) NÃO estão aqui: ficam no host
 * (`src-tauri/src/commands/study.rs`). Aqui só a navegação, o progresso e o que mostrar.
 */
import type { Exercise, ExerciseOption } from "@/types/models";
import type { SessionSummary, StudySessionKind } from "@/types/study";

export type Outcome = "correct" | "wrong";
export type FlashcardRating = "again" | "hard" | "good" | "easy";

export const RATINGS: { id: FlashcardRating; label: string }[] = [
  { id: "again", label: "Errei" },
  { id: "hard", label: "Difícil" },
  { id: "good", label: "Bom" },
  { id: "easy", label: "Fácil" },
];

/** "Errei" é erro; Difícil/Bom/Fácil são acerto (o SM-2 continua tratando cada um). */
export function ratingOutcome(r: FlashcardRating): Outcome {
  return r === "again" ? "wrong" : "correct";
}

export interface ItemState {
  visited: boolean;
  outcome?: Outcome;
  rating?: string | null;
}

export type ItemStates = Record<string, ItemState>;

export function initialItemStates(
  itemIds: string[],
  answers: { itemId: string; outcome: string; rating?: string | null }[] = [],
): ItemStates {
  const st: ItemStates = {};
  for (const id of itemIds) st[id] = { visited: false };
  for (const a of answers) {
    if (!st[a.itemId]) continue;
    st[a.itemId] = {
      visited: true,
      outcome: a.outcome === "wrong" ? "wrong" : "correct",
      rating: a.rating ?? null,
    };
  }
  return st;
}

export function visit(st: ItemStates, id: string): ItemStates {
  if (!st[id] || st[id].visited) return st;
  return { ...st, [id]: { ...st[id], visited: true } };
}

/** Uma resposta por item: responder de novo (ex.: ao voltar) não muda nada. */
export function answer(st: ItemStates, id: string, outcome: Outcome, rating?: string): ItemStates {
  if (!st[id] || st[id].outcome) return st;
  return { ...st, [id]: { visited: true, outcome, rating: rating ?? null } };
}

export interface SessionProgress {
  total: number;
  visited: number;
  answered: number;
  /** Vistos e deixados sem resposta (o item atual não conta como pulado). */
  skipped: number;
  correct: number;
  wrong: number;
  remaining: number;
}

export function progressOf(itemIds: string[], st: ItemStates, currentId?: string): SessionProgress {
  let visited = 0;
  let answered = 0;
  let skipped = 0;
  let correct = 0;
  let wrong = 0;
  for (const id of itemIds) {
    const s = st[id];
    if (!s) continue;
    if (s.visited) visited++;
    if (s.outcome) {
      answered++;
      if (s.outcome === "correct") correct++;
      else wrong++;
    } else if (s.visited && id !== currentId) {
      skipped++;
    }
  }
  return { total: itemIds.length, visited, answered, skipped, correct, wrong, remaining: itemIds.length - answered };
}

/** Próximo item sem resposta depois de `from` (dá a volta). -1 = todos respondidos. */
export function nextUnanswered(itemIds: string[], st: ItemStates, from: number): number {
  const n = itemIds.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (!st[itemIds[i]]?.outcome) return i;
  }
  return -1;
}

// ---- correção de exercícios -------------------------------------------------

export function isChoiceExercise(e: Pick<Exercise, "kind">): boolean {
  return e.kind === "multiple_choice" || e.kind === "true_false";
}

/** Alternativas com o gabarito. Verdadeiro/Falso lê a resposta cadastrada. */
export function choicesOf(e: Pick<Exercise, "kind" | "optionsJson" | "answerMd">): ExerciseOption[] {
  if (e.kind === "true_false") {
    const a = (e.answerMd ?? "").toLowerCase();
    return [
      { id: "V", text: "Verdadeiro", correct: a.includes("verdadeiro") },
      { id: "F", text: "Falso", correct: a.includes("falso") },
    ];
  }
  return parseOptions(e.optionsJson);
}

/**
 * Alternativas salvas (`options_json`). O atlas-ai-v1 aceita alternativas sem `id`; sem ele todas
 * tinham o mesmo identificador vazio: escolher uma destacava todas e a correção comparava sempre
 * com a primeira (ATL-060). Aqui cada alternativa sem id (ou com id repetido) recebe a letra da
 * sua posição — A, B, C… —, só na leitura; o banco não muda.
 */
export function parseOptions(optionsJson: string | null | undefined): ExerciseOption[] {
  if (!optionsJson) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(optionsJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const used = new Set<string>();
  return parsed
    .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === "object")
    .map((o, i) => {
      const raw = typeof o.id === "string" || typeof o.id === "number" ? String(o.id).trim() : "";
      let id = raw && !used.has(raw) ? raw : String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : "");
      while (used.has(id)) id = `${id}'`;
      used.add(id);
      return { ...o, id, text: typeof o.text === "string" ? o.text : String(o.text ?? "") } as ExerciseOption;
    });
}

/** Correção objetiva. null = não dá para corrigir sozinho (sem gabarito) → autoavaliação. */
export function checkChoice(
  e: Pick<Exercise, "kind" | "optionsJson" | "answerMd">,
  selectedId: string,
): boolean | null {
  const opts = choicesOf(e);
  if (!opts.some((o) => o.correct)) return null;
  return Boolean(opts.find((o) => o.id === selectedId)?.correct);
}

// ---- o que oferecer ao final --------------------------------------------------

export type ResultActionId =
  | "review_flashcards"
  | "practice_exercises"
  | "next_content"
  | "back_to_notes"
  | "review_mistakes"
  | "back_to_list";

export interface ResultAction {
  id: ResultActionId;
  label: string;
  primary?: boolean;
}

export interface ResultContext {
  summary: Pick<SessionSummary, "kind" | "contentId" | "wrong" | "answered">;
  relatedExercises: number;
  relatedFlashcards: number;
  hasNextContent: boolean;
  /** Modalidade que já foi feita antes nesta sequência (evita ida-e-volta infinita). */
  after?: StudySessionKind | null;
}

export function resultActions(ctx: ResultContext): ResultAction[] {
  const { summary } = ctx;
  const out: ResultAction[] = [];
  if (!summary.contentId) {
    out.push({ id: "back_to_list", label: summary.kind === "flashcards" ? "Voltar aos flashcards" : "Voltar aos exercícios", primary: true });
    return out;
  }
  const hadErrors = summary.wrong > 0;
  if (summary.kind === "exercises" && ctx.relatedFlashcards > 0 && ctx.after !== "flashcards") {
    out.push({ id: "review_flashcards", label: "Revisar flashcards relacionados", primary: hadErrors });
  }
  if (summary.kind === "flashcards" && ctx.relatedExercises > 0 && ctx.after !== "exercises") {
    out.push({ id: "practice_exercises", label: "Praticar exercícios relacionados", primary: hadErrors });
  }
  if (hadErrors) {
    out.push({ id: "review_mistakes", label: "Rever o conteúdo para corrigir os erros", primary: !out.some((a) => a.primary) });
  }
  if (ctx.hasNextContent) {
    out.push({ id: "next_content", label: "Continuar: próximo conteúdo da unidade", primary: !out.some((a) => a.primary) });
  }
  out.push({ id: "back_to_notes", label: "Voltar às anotações" });
  return out;
}
