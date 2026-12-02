/**
 * Contexto conversacional (IATLAS 0.5.2.5, ATL-037).
 *
 * Determina SOBRE O QUE é a pergunta atual, olhando as perguntas anteriores do usuário:
 * - "Me dá um exemplo." → sem assunto próprio → herda o assunto anterior.
 * - "E qual a relação disso com polaridade?" → anáfora ("disso") + assunto novo → dois assuntos.
 * - "O que é uma oração subordinada?" depois de falar de Química → assunto novo, contexto trocado.
 *
 * É determinístico e limitado: só as últimas MAX_USER_TURNS perguntas do usuário são relidas,
 * e o estado guarda no máximo 2 assuntos — o consumo de memória não cresce com a conversa.
 */
import { classifyIntent, normalizeQuery } from "./conversationEngine";
import { fold, stemPt, topicTerms, type QueryTerm } from "./text/ptText";

export type Topic = {
  /** Como o usuário chamou o assunto (com acentos). */
  label: string;
  terms: QueryTerm[];
  /** Texto de onde os termos vieram (posições de `terms` se referem a ele). */
  source: string;
};

export type TurnTopics = {
  topics: Topic[];
  /** A pergunta depende do assunto anterior. */
  followUp: boolean;
  /** Assunto das perguntas anteriores (antes desta). */
  previous: Topic[];
  /** O usuário mudou de assunto em relação à pergunta anterior. */
  changed: boolean;
};

const MAX_USER_TURNS = 8;
const ANAPHORA_RE =
  /\b(isso|disso|nisso|disto|isto|dele|dela|deles|delas|desse|dessa|deste|desta|nesse|nessa|esse assunto|esse tema|esse conceito|mesmo assunto|o anterior|acima|ele|ela)\b/;

const SOCIAL_OR_SYSTEM = new Set([
  "greeting",
  "farewell",
  "thanks",
  "meta",
  "system_help",
  "version_info",
  "validation_help",
  "list_subjects",
  "list_studying",
  "list_units",
  "list_contents",
  "list_formulas",
  "ambiguous",
]);

/** Rótulo legível: trecho da pergunta entre o primeiro e o último termo de assunto. */
export function topicLabel(text: string, terms: QueryTerm[]): string {
  if (!terms.length) return "";
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const first = Math.min(...terms.map((t) => t.position));
  const last = Math.max(...terms.map((t) => t.position));
  return words
    .slice(first, last + 1)
    .join(" ")
    .trim();
}

function makeTopic(text: string, terms: QueryTerm[]): Topic {
  return { label: topicLabel(text, terms), terms, source: text };
}

/** Divide "diferença entre A e B" / "A vs B" / "relação de A com B" em dois assuntos. */
export function splitComparison(text: string): Topic[] {
  const q = text.replace(/[?!.]+$/g, "");
  const patterns = [
    /entre\s+(.+?)\s+(?:e|com)\s+(.+)$/i,
    /rela[cç][aã]o\s+(?:de|da|do|entre)?\s*(.+?)\s+com\s+(.+)$/i,
    /(.+?)\s+(?:vs\.?|versus|x)\s+(.+)$/i,
    /diferen[cç]a\s+(?:de|da|do)\s+(.+?)\s+(?:para|e|com)\s+(.+)$/i,
    /compar\w*\s+(.+?)\s+(?:e|com)\s+(.+)$/i,
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (!m) continue;
    const a = topicTerms(m[1]);
    const b = topicTerms(m[2]);
    if (a.length && b.length) return [makeTopic(m[1], a), makeTopic(m[2], b)];
  }
  return [];
}

function subjectStems(names: string[]): Set<string> {
  const out = new Set<string>();
  for (const n of names) for (const w of fold(n).split(/[^\p{L}\p{N}]+/u)) if (w.length > 2) out.add(stemPt(w));
  return out;
}

function resolveOne(
  text: string,
  state: Topic[],
  knownSubjectNames: string[],
): { topics: Topic[]; followUp: boolean } {
  const intent = classifyIntent(text, { knownSubjectNames });
  if (SOCIAL_OR_SYSTEM.has(intent.kind)) return { topics: state, followUp: false };

  // Nome de disciplina não é assunto ("o que é polaridade em Química" → assunto: polaridade).
  const subj = subjectStems(knownSubjectNames);
  const own = topicTerms(text).filter((t) => !subj.has(t.stem));
  const anaphora = ANAPHORA_RE.test(normalizeQuery(text));

  if (intent.kind === "compare") {
    const pair = splitComparison(text).map((t) => ({
      ...t,
      terms: t.terms.filter((x) => !subj.has(x.stem)),
    }));
    if (pair.length === 2 && pair.every((t) => t.terms.length)) return { topics: pair, followUp: false };
    if (own.length && state.length) {
      // "qual a relação disso com polaridade?"
      return { topics: [state[0], makeTopic(text, own)], followUp: true };
    }
  }

  if (!own.length) {
    return { topics: state, followUp: state.length > 0 };
  }
  if (anaphora && state.length) {
    return { topics: [state[0], makeTopic(text, own)], followUp: true };
  }
  return { topics: [makeTopic(text, own)], followUp: false };
}

/** Resolve os assuntos da pergunta atual a partir do histórico (somente perguntas do usuário). */
export function resolveTurnTopics(
  query: string,
  history: { role: string; content: string }[] | undefined,
  knownSubjectNames: string[] = [],
): TurnTopics {
  const userTurns = (history ?? [])
    .filter((m) => m.role === "user" && typeof m.content === "string")
    .slice(-MAX_USER_TURNS)
    .map((m) => m.content.slice(0, 500));
  let state: Topic[] = [];
  for (const t of userTurns) state = resolveOne(t, state, knownSubjectNames).topics.slice(0, 2);
  const current = resolveOne(query, state, knownSubjectNames);
  const prevStems = new Set(state.flatMap((t) => t.terms.map((x) => x.stem)));
  const changed =
    !current.followUp &&
    current.topics.length > 0 &&
    state.length > 0 &&
    !current.topics.some((t) => t.terms.some((x) => prevStems.has(x.stem)));
  return { topics: current.topics.slice(0, 2), followUp: current.followUp, previous: state, changed };
}
