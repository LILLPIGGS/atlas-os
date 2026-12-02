/**
 * Recuperação com relevância (IATLAS 0.5.2.5, ATL-036).
 *
 * Problema anterior: qualquer conteúdo que contivesse QUALQUER palavra da pergunta (inclusive
 * "explique" e "pouco") entrava na resposta, sem limiar, sem ponderar palavras raras e sem foco de
 * disciplina — "eletronegatividade" trazia "Uso da vírgula".
 *
 * Agora:
 * 1. Termos de assunto = pergunta sem palavras vazias nem palavras de pedido (`topicTerms`).
 * 2. BM25 sobre os trechos (título/seção pesam mais), com IDF: palavras raras decidem.
 * 3. Cobertura ponderada: o trecho precisa cobrir ≥ 50% do "peso" do assunto. Um termo que não
 *    existe no acervo pesa muito quando é o assunto principal (1º termo) — por isso "eletronegatividade
 *    das moléculas" NÃO é respondida com "Geometria molecular" só porque ela fala de moléculas.
 * 4. Limiar relativo (≥ 20% da melhor nota), deduplicação e limite de trechos.
 * 5. Foco de disciplina: se uma disciplina concentra a relevância, as outras são descartadas;
 *    se houver empate real, a ambiguidade é reportada.
 */
import type { IndexedPassage } from "./passages";
import { fold, stemMatches, stemPt, type QueryTerm } from "./text/ptText";

export type ScoredPassage = {
  passage: IndexedPassage;
  score: number;
  /** Fração (0–1) do peso do assunto coberta por este trecho. */
  coverage: number;
  /** Radicais da pergunta encontrados no trecho. */
  matched: Set<string>;
};

export type TermWeight = { term: QueryTerm; idf: number; weight: number; df: number };

export type RankResult = {
  ranked: ScoredPassage[];
  /** Trechos com alguma relação, mas abaixo do limiar (para sugerir "o mais próximo"). */
  near: ScoredPassage[];
  weights: TermWeight[];
  /** Termos que não aparecem em nenhum trecho do acervo. */
  unknown: QueryTerm[];
  /** Disciplina dominante (quando houver). */
  focusSubjectId?: string | null;
  /** Outras disciplinas com relevância comparável (pergunta ambígua). */
  alternativeSubjects: { subjectId: string | null; subjectName?: string; title: string }[];
};

const K1 = 1.2;
const B = 0.75;
const TITLE_BOOST = 2.5;
const MIN_COVERAGE = 0.5;
const MIN_RELATIVE_SCORE = 0.2;
const DEDUP_JACCARD = 0.6;

const stemsOf = (list: string): Set<string> =>
  new Set(
    list
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => stemPt(fold(w))),
  );

/** Palavras genéricas que raramente são o assunto em si ("uso da vírgula", "regra do octeto"). */
const GENERIC_STEMS = stemsOf(
  `uso usar utilizar utilização regra regras tipo tipos propriedade propriedades característica
  características processo aplicação aplicações importância funcionamento estudo parte caso nível forma
  formas estrutura efeito efeitos papel objetivo relação diferença fórmula fórmulas`,
);

/**
 * Qualificadores: se não existirem no acervo, não impedem a resposta sobre o assunto principal
 * ("eletronegatividade na prática do cotidiano"). Qualquer outro termo ausente pesa como o mais raro.
 */
const QUALIFIER_STEMS = stemsOf(
  `prática cotidiano dia vida real simples básico básica geral rápido fácil comum atual moderno moderna
  fórmula fórmulas uso aplicação aplicações`,
);

function termFrequency(tf: Map<string, number>, stem: string): number {
  let n = 0;
  for (const [s, c] of tf) if (stemMatches(stem, s)) n += c;
  return n;
}

/** Pesos dos termos: IDF × posição × genérico × modificador ("X das Y" → Y pesa menos). */
export function weighTerms(
  terms: QueryTerm[],
  passages: IndexedPassage[],
  query: string,
): TermWeight[] {
  const n = Math.max(passages.length, 1);
  const idfUnknown = Math.log(1 + (n + 0.5) / 0.5);
  const raw = terms.map((term) => {
    let df = 0;
    for (const p of passages) {
      if (termFrequency(p.bodyTf, term.stem) > 0 || termFrequency(p.titleTf, term.stem) > 0) df++;
    }
    const idf = df > 0 ? Math.log(1 + (n - df + 0.5) / (df + 0.5)) : idfUnknown;
    return { term, df, idf };
  });
  const maxKnown = Math.max(0, ...raw.filter((r) => r.df > 0).map((r) => r.idf));
  const surfaceWords = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return raw.map((r, i) => {
    let idf = r.idf;
    // Termo ausente do acervo: se for só um qualificador, não anula a resposta; se for o
    // assunto (ex.: "relatividade"), pesa como o termo mais raro e a pergunta fica sem resposta.
    const qualifier = QUALIFIER_STEMS.has(r.term.stem);
    if (r.df === 0 && qualifier && maxKnown > 0) idf = maxKnown * 0.3;
    let weight = idf * (i === 0 ? 1 : 0.9);
    if (GENERIC_STEMS.has(r.term.stem) && !(r.df === 0 && qualifier)) weight *= 0.4;
    const prev = surfaceWords[r.term.position - 1]?.toLowerCase();
    if (i > 0 && prev && /^(de|da|do|das|dos|em|na|no|nas|nos|num|numa)$/.test(prev)) weight *= 0.7;
    return { ...r, idf, weight };
  });
}

function jaccard(a: string, b: string): number {
  const sa = new Set(a.split(/\s+/).filter((w) => w.length > 3));
  const sb = new Set(b.split(/\s+/).filter((w) => w.length > 3));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

export function rankPassages(
  passages: IndexedPassage[],
  terms: QueryTerm[],
  opts: {
    query: string;
    limit?: number;
    /** Disciplina pedida explicitamente (nome na pergunta ou escopo). */
    subjectId?: string | null;
    /** Disciplina do assunto anterior (conversa). Recebe leve preferência. */
    preferSubjectId?: string | null;
  },
): RankResult {
  const limit = opts.limit ?? 6;
  const empty: RankResult = {
    ranked: [],
    near: [],
    weights: [],
    unknown: [],
    alternativeSubjects: [],
  };
  if (!terms.length || !passages.length) return { ...empty, unknown: terms };

  const pool = opts.subjectId ? passages.filter((p) => p.subjectId === opts.subjectId) : passages;
  const weights = weighTerms(terms, pool.length ? pool : passages, opts.query);
  const totalWeight = weights.reduce((s, w) => s + w.weight, 0) || 1;
  const avgLen = pool.reduce((s, p) => s + p.bodyLength, 0) / Math.max(pool.length, 1);

  const scored: ScoredPassage[] = [];
  for (const p of pool) {
    let score = 0;
    let covered = 0;
    const matched = new Set<string>();
    for (const w of weights) {
      const tf = termFrequency(p.bodyTf, w.term.stem) + TITLE_BOOST * termFrequency(p.titleTf, w.term.stem);
      if (tf <= 0) continue;
      matched.add(w.term.stem);
      covered += w.weight;
      const norm = 1 - B + B * (p.bodyLength / Math.max(avgLen, 1));
      score += w.idf * ((tf * (K1 + 1)) / (tf + K1 * norm));
    }
    if (!matched.size) continue;
    if (opts.preferSubjectId && p.subjectId === opts.preferSubjectId) score *= 1.15;
    if (p.studying) score *= 1.05;
    scored.push({ passage: p, score, coverage: covered / totalWeight, matched });
  }
  scored.sort((a, b) => b.score - a.score);

  const relevant = scored.filter((s) => s.coverage >= MIN_COVERAGE);
  const top = relevant[0]?.score ?? 0;
  let kept = relevant.filter((s) => s.score >= top * MIN_RELATIVE_SCORE);

  // Foco de disciplina.
  let focusSubjectId: string | null | undefined;
  const alternativeSubjects: RankResult["alternativeSubjects"] = [];
  if (kept.length && !opts.subjectId) {
    const mass = new Map<string | null, { score: number; best: ScoredPassage }>();
    for (const s of kept) {
      const key = s.passage.subjectId ?? null;
      const cur = mass.get(key);
      if (!cur) mass.set(key, { score: s.score, best: s });
      else cur.score += s.score;
    }
    const ordered = [...mass.entries()].sort((a, b) => b[1].score - a[1].score);
    const [firstKey, first] = ordered[0];
    focusSubjectId = firstKey;
    for (const [key, v] of ordered.slice(1)) {
      // Documentos sem disciplina não contam como "outra disciplina".
      if (key === null && v.best.passage.kind === "document") continue;
      if (v.score >= first.score * 0.6 && v.best.coverage >= 0.75) {
        alternativeSubjects.push({
          subjectId: key,
          subjectName: v.best.passage.subjectName,
          title: v.best.passage.title,
        });
      }
    }
    // A resposta fica numa disciplina só; as alternativas são apenas mencionadas.
    kept = kept.filter(
      (s) =>
        (s.passage.subjectId ?? null) === firstKey ||
        // PDF sem disciplina associada continua elegível se for muito relevante.
        (s.passage.kind === "document" && !s.passage.subjectId && s.coverage >= 0.75),
    );
  } else if (opts.subjectId) {
    focusSubjectId = opts.subjectId;
  }

  // Deduplicação (trechos sobrepostos de PDF, resumo que repete a anotação…).
  const deduped: ScoredPassage[] = [];
  for (const s of kept) {
    if (deduped.some((d) => jaccard(d.passage.foldedPlain, s.passage.foldedPlain) >= DEDUP_JACCARD)) continue;
    deduped.push(s);
    if (deduped.length >= limit) break;
  }

  const near = scored.filter((s) => s.coverage < MIN_COVERAGE).slice(0, 3);
  return {
    ranked: deduped,
    near,
    weights,
    unknown: weights.filter((w) => w.df === 0).map((w) => w.term),
    focusSubjectId,
    alternativeSubjects,
  };
}
