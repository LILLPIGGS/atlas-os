/**
 * Composição das respostas acadêmicas locais (IATLAS 0.5.2.5, ATL-036).
 *
 * A IATLAS não tem modelo de linguagem local: ela não "escreve" texto novo. O que ela faz é
 * SELECIONAR e ORGANIZAR frases dos materiais do usuário que respondem à pergunta:
 *
 * - quebra os trechos recuperados em frases/itens (sem quebrar fórmulas);
 * - pontua cada frase pela cobertura dos termos do assunto, com bônus para definições
 *   ("X é…") e exemplos ("por exemplo…");
 * - monta a resposta conforme o pedido (definir, explicar, exemplo, comparar, resumir,
 *   aprofundar) e a profundidade pedida, com limite de tamanho;
 * - nunca acrescenta fatos que não estejam nos materiais; quando falta informação, diz isso.
 */
import { markdownToPlain } from "@/lib/richText";
import type { ScoredPassage, TermWeight } from "./retrieval";
import { contentStems, fold, splitSentences, stemMatches } from "./text/ptText";
import type { Topic } from "./dialogue";

export type AnswerMode =
  | "define"
  | "explain"
  | "example"
  | "compare"
  | "summarize"
  | "deepen"
  | "documents"
  | "general";

export type Depth = "brief" | "normal" | "detailed";

export type TopicEvidence = {
  topic: Topic;
  ranked: ScoredPassage[];
  near: ScoredPassage[];
  weights: TermWeight[];
  alternativeSubjects: { subjectId: string | null; subjectName?: string; title: string }[];
};

export type ComposedAnswer = {
  content: string;
  /** Trechos efetivamente usados (para as fontes). */
  used: ScoredPassage[];
  grounded: boolean;
};

type Unit = {
  /** Markdown da frase/item. */
  md: string;
  plain: string;
  stems: string[];
  kind: "sentence" | "item" | "math" | "table";
  passageIndex: number;
  block: number;
  order: number;
  isExampleField: boolean;
};

const BUDGET: Record<Depth, { units: number; chars: number }> = {
  brief: { units: 3, chars: 520 },
  normal: { units: 7, chars: 1200 },
  detailed: { units: 11, chars: 2200 },
};

const DEFINITION_VERBS =
  /^(é|são|consiste|consistem|corresponde|correspondem|representa|representam|refere|significa|significam|define|indica|indicam|mede|medem|descreve|descrevem|caracteriza|denomina|chama|trata|expressa)$/;
const EXAMPLE_RE =
  /\bpor exemplo\b|\bexemplo\b|\bex\.:?|\bcomo (?:no|na|em) caso\b|\bconsidere\b|\bimagine\b|\bveja\b|\bobserve\b|\bé o caso\b|\be o caso\b/i;
const CONTINUATION_RE =
  /^(por isso|assim|dessa forma|desta forma|desse modo|ou seja|isto e|isso|essa|esse|esses|essas|logo|portanto|como resultado|consequentemente|alem disso|tambem|nesse caso|neste caso|em outras palavras|quanto maior|quanto menor|ja|enquanto|contudo|porem|no entanto|entretanto)\b/;

// ---------------------------------------------------------------------------------------------
// Unidades (frases / itens)
// ---------------------------------------------------------------------------------------------

function unitsOf(passages: ScoredPassage[]): Unit[] {
  const units: Unit[] = [];
  passages.forEach((sp, passageIndex) => {
    const blocks = sp.passage.markdown.split(/\n{2,}/);
    let order = 0;
    blocks.forEach((rawBlock, block) => {
      const b = rawBlock.trim();
      if (!b || /^#{1,6}\s/.test(b)) return;
      const push = (md: string, kind: Unit["kind"]) => {
        const plain = markdownToPlain(md).replace(/^\s*([-*+]|\d+[.)])\s+/, "");
        if (!plain.trim()) return;
        units.push({
          md,
          plain,
          stems: contentStems(plain),
          kind,
          passageIndex,
          block,
          order: order++,
          isExampleField: sp.passage.kind === "example",
        });
      };
      if (/^\$\$[\s\S]*\$\$$/.test(b)) return push(b, "math");
      if (b.startsWith("|")) return push(b, "table");
      const lines = b.split("\n");
      if (lines.every((l) => /^\s*([-*+]|\d+[.)])\s+/.test(l) || /^\s{2,}\S/.test(l))) {
        for (const l of lines) if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) push(l.trim(), "item");
        return;
      }
      for (const s of splitSentences(lines.join(" "))) push(s, "sentence");
    });
  });
  return units;
}

function coverage(u: Unit, weights: TermWeight[]): number {
  const total = weights.reduce((s, w) => s + w.weight, 0) || 1;
  let c = 0;
  for (const w of weights) if (u.stems.some((s) => stemMatches(w.term.stem, s))) c += w.weight;
  return c / total;
}

function mentions(u: Unit, weights: TermWeight[]): boolean {
  return weights.some((w) => u.stems.some((s) => stemMatches(w.term.stem, s)));
}

/** "A eletronegatividade é …": termo do assunto no início da frase, seguido de verbo definidor. */
function definitionScore(u: Unit, weights: TermWeight[]): number {
  if (isExample(u)) return 0;
  const folded = fold(u.plain);
  // Mantém acentos para o verbo: "é" (verbo) ≠ "e" (conjunção).
  const ws = u.plain.toLocaleLowerCase("pt-BR").split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  const topicAt = ws
    .slice(0, 4)
    .findIndex((w) => weights.some((t) => stemMatches(t.term.stem, contentStems(w)[0] ?? fold(w))));
  if (topicAt < 0) {
    return /\b(denomina-se|chama-se|chamamos de|define-se como)\b/.test(folded) && mentions(u, weights) ? 0.6 : 0;
  }
  const verbAt = ws.slice(topicAt + 1, topicAt + 5).findIndex((w) => DEFINITION_VERBS.test(w));
  return verbAt >= 0 ? 1 : 0;
}

function isExample(u: Unit): boolean {
  return u.isExampleField || EXAMPLE_RE.test(u.plain);
}

function similar(a: Unit, b: Unit): boolean {
  const sa = new Set(a.stems);
  const sb = new Set(b.stems);
  if (!sa.size || !sb.size) return false;
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  return inter / Math.min(sa.size, sb.size) >= 0.8;
}

type Picked = Unit & { role: "core" | "example" | "related" };

class Selection {
  readonly items: Picked[] = [];
  private chars = 0;
  constructor(
    private readonly budget: { units: number; chars: number },
    private readonly exclude: Set<string>,
  ) {}
  has(u: Unit) {
    return this.items.some((p) => p === u || (p.passageIndex === u.passageIndex && p.order === u.order));
  }
  full() {
    return this.items.length >= this.budget.units || this.chars >= this.budget.chars;
  }
  add(u: Unit, role: Picked["role"]): boolean {
    if (this.full() || this.has(u)) return false;
    if (this.exclude.has(fold(u.plain).trim())) return false;
    if (this.items.some((p) => similar(p, u))) return false;
    if (u.plain.length > 700 && this.items.length) return false;
    this.items.push({ ...u, role });
    this.chars += u.md.length;
    return true;
  }
}

/** Frases seguintes do mesmo parágrafo que continuam a ideia ("Por isso, …"). */
function continuations(units: Unit[], from: Unit, weights: TermWeight[], max: number): Unit[] {
  const out: Unit[] = [];
  for (const u of units) {
    if (out.length >= max) break;
    if (u.passageIndex !== from.passageIndex || u.block !== from.block || u.order <= from.order) continue;
    if (u.order - (out.at(-1)?.order ?? from.order) > 1) break;
    if (mentions(u, weights) || CONTINUATION_RE.test(fold(u.plain)) || u.kind === "math") out.push(u);
    else break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Renderização
// ---------------------------------------------------------------------------------------------

function capitalize(s: string): string {
  return s ? s[0].toLocaleUpperCase("pt-BR") + s.slice(1) : s;
}

function renderGroup(units: Unit[]): string {
  const parts: string[] = [];
  let line: string[] = [];
  let lineKey = "";
  const flushLine = () => {
    if (line.length) parts.push(line.join(" "));
    line = [];
  };
  for (const u of units) {
    if (u.kind === "item") {
      flushLine();
      parts.push(u.md.replace(/^\s*(\d+[.)]|[*+])\s+/, "- "));
    } else if (u.kind === "math" || u.kind === "table") {
      flushLine();
      parts.push(u.md);
    } else {
      // Frases de outro parágrafo/material começam um parágrafo novo.
      const key = `${u.passageIndex}:${u.block}`;
      if (line.length && key !== lineKey) flushLine();
      lineKey = key;
      line.push(u.md);
    }
  }
  flushLine();
  // Itens consecutivos ficam numa lista; o resto em parágrafos.
  const out: string[] = [];
  for (const p of parts) {
    if (p.startsWith("- ") && out.length && out[out.length - 1].startsWith("- ")) {
      out[out.length - 1] += `\n${p}`;
    } else out.push(p);
  }
  return out.join("\n\n");
}

function sortByOrigin(units: Unit[]): Unit[] {
  return [...units].sort((a, b) => a.passageIndex - b.passageIndex || a.order - b.order);
}

function titleFor(ev: TopicEvidence): string {
  const top = ev.ranked[0]?.passage;
  if (top && top.kind !== "document") {
    const titleStems = contentStems(top.title);
    const coversTitle = ev.weights.some((w) => titleStems.some((s) => stemMatches(w.term.stem, s)));
    if (coversTitle && top.title.length <= 60) return top.title;
  }
  return capitalize(ev.topic.label);
}

// ---------------------------------------------------------------------------------------------
// Composição por tipo de pedido
// ---------------------------------------------------------------------------------------------

/** O trecho inteiro é sobre o assunto (título/seção/unidade cobrem os termos). */
function passageAboutTopic(sp: ScoredPassage | undefined, weights: TermWeight[]): boolean {
  if (!sp) return false;
  const total = weights.reduce((s, w) => s + w.weight, 0) || 1;
  let c = 0;
  for (const w of weights) {
    for (const [stem] of sp.passage.titleTf) {
      if (stemMatches(w.term.stem, stem)) {
        c += w.weight;
        break;
      }
    }
  }
  return c / total >= 0.5;
}

function rankUnits(units: Unit[], ev: TopicEvidence, preferExample: boolean, wantsFormula = false) {
  const about = ev.ranked.map((sp) => passageAboutTopic(sp, ev.weights));
  return units
    .map((u) => {
      // Frases de um material cujo título é o assunto contam como relevantes mesmo sem repetir o termo.
      const cov = Math.max(coverage(u, ev.weights), about[u.passageIndex] ? 0.5 : 0);
      const passageScore = ev.ranked[u.passageIndex]?.score ?? 0;
      const top = ev.ranked[0]?.score || 1;
      let score = cov * 2 + (passageScore / top) * 0.6 + definitionScore(u, ev.weights) * 1.2;
      if (preferExample && isExample(u)) score += 1.5;
      if (wantsFormula && /\$/.test(u.md)) score += 1.5;
      if (u.order === 0) score += 0.3; // a 1ª frase de uma anotação costuma apresentar o tema
      if (u.plain.length < 25) score -= 0.6;
      if (u.plain.length > 450) score -= 0.4;
      return { u, cov, score };
    })
    .filter((x) => x.cov > 0 || (preferExample && x.u.isExampleField))
    .sort((a, b) => b.score - a.score);
}

export function composeNotFound(topic: Topic, near: ScoredPassage[]): string {
  const label = topic.label || "esse assunto";
  const lines = [`Não encontrei nos seus materiais informações sobre **${label}**.`];
  const closest = near.find((n) => n.passage.kind !== "document" && n.coverage >= 0.4);
  if (closest) {
    const where = closest.passage.subjectName ? ` (${closest.passage.subjectName})` : "";
    lines.push(
      "",
      `O mais próximo que encontrei foi **${closest.passage.title}**${where}, mas esse material não trata diretamente do que você perguntou.`,
    );
  }
  lines.push(
    "",
    "Se você registrar anotações sobre esse tema em um conteúdo, ou processar um PDF que fale dele na Biblioteca, eu consigo responder com base nesse material.",
  );
  return lines.join("\n");
}

function ambiguityNote(ev: TopicEvidence): string {
  const alt = ev.alternativeSubjects.find((a) => a.subjectName);
  if (!alt) return "";
  return `\n\n*Também encontrei esse termo em **${alt.subjectName}** (${alt.title}). Se era isso que você queria, é só dizer.*`;
}

function composeExplain(
  ev: TopicEvidence,
  mode: AnswerMode,
  depth: Depth,
  exclude: Set<string>,
  wantsFormula = false,
): ComposedAnswer {
  const units = unitsOf(ev.ranked);
  const ranked = rankUnits(units, ev, mode === "example", wantsFormula);
  const sel = new Selection(BUDGET[depth], exclude);

  if (mode === "example") {
    const examples = ranked.filter((r) => isExample(r.u));
    if (!examples.length) {
      const def = ranked[0];
      const lines = [`Não encontrei um exemplo de **${ev.topic.label}** nas suas anotações.`];
      if (def) {
        sel.add(def.u, "core");
        lines.push("", `O que elas dizem sobre o tema: ${def.u.md}`);
      }
      return { content: lines.join("\n"), used: usedPassages(ev, sel), grounded: Boolean(def) };
    }
    for (const ex of examples.slice(0, depth === "brief" ? 1 : 2)) {
      sel.add(ex.u, "example");
      for (const c of continuations(units, ex.u, ev.weights, 2)) sel.add(c, "example");
    }
    const body = renderGroup(sortByOrigin(sel.items));
    return {
      content: depth === "brief" ? body : `**Exemplo — ${ev.topic.label}**\n\n${body}`,
      used: usedPassages(ev, sel),
      grounded: true,
    };
  }

  // Núcleo: melhor definição (ou melhor frase) + continuação imediata.
  const core = ranked[0];
  if (!core) {
    return { content: composeNotFound(ev.topic, ev.near), used: [], grounded: false };
  }
  sel.add(core.u, "core");
  const contMax = depth === "brief" ? 1 : depth === "normal" ? 2 : 3;
  for (const c of continuations(units, core.u, ev.weights, contMax)) sel.add(c, "core");

  if (depth !== "brief") {
    const example = ranked.find((r) => isExample(r.u) && !sel.has(r.u) && r.cov > 0);
    if (example) {
      sel.add(example.u, "example");
      for (const c of continuations(units, example.u, ev.weights, 1)) sel.add(c, "example");
    }
    for (const r of ranked) {
      if (sel.full()) break;
      if (r.score < core.score * 0.35) break;
      if (r.cov < 0.5) continue; // frase só tangencia o assunto
      sel.add(r.u, "related");
    }
  } else if (sel.items.length < 2 && core.u.plain.length < 160) {
    // Resposta curta: no máximo mais uma frase, do mesmo material.
    const second = ranked.find(
      (r) => !sel.has(r.u) && r.u.passageIndex === core.u.passageIndex && r.score >= core.score * 0.6,
    );
    if (second) sel.add(second.u, "related");
  }

  if (!sel.items.length) {
    // Tudo já foi dito antes (aprofundamento sem material novo).
    return {
      content: `Isso é tudo o que os seus materiais dizem sobre **${ev.topic.label}**. Se quiser ir além, registre mais anotações ou processe um PDF sobre o tema.`,
      used: [],
      grounded: true,
    };
  }

  const coreUnits = sortByOrigin(sel.items.filter((p) => p.role === "core"));
  const exampleUnits = sortByOrigin(sel.items.filter((p) => p.role === "example"));
  const relatedUnits = sortByOrigin(sel.items.filter((p) => p.role === "related"));
  const sections = [renderGroup(coreUnits), renderGroup(exampleUnits), renderGroup(relatedUnits)].filter(
    (s) => s.trim(),
  );
  const totalUnits = sel.items.length;
  const withTitle = depth !== "brief" && totalUnits >= 3;
  const content =
    (withTitle ? `### ${titleFor(ev)}\n\n` : "") + sections.join("\n\n") + ambiguityNote(ev);
  return { content, used: usedPassages(ev, sel), grounded: true };
}

function composeSummary(ev: TopicEvidence, depth: Depth, exclude: Set<string>): ComposedAnswer {
  const units = unitsOf(ev.ranked);
  const ranked = rankUnits(units, ev, false);
  const max = depth === "detailed" ? 7 : 4;
  const sel = new Selection({ units: max, chars: depth === "detailed" ? 1800 : 900 }, exclude);
  for (const r of ranked) {
    if (sel.full()) break;
    if (r.u.kind === "math" || r.u.kind === "table") continue;
    sel.add(r.u, "core");
  }
  if (!sel.items.length) return { content: composeNotFound(ev.topic, ev.near), used: [], grounded: false };
  const bullets = sortByOrigin(sel.items)
    .map((u) => `- ${u.md.replace(/^\s*([-*+]|\d+[.)])\s+/, "")}`)
    .join("\n");
  return {
    content: `Resumo de **${titleFor(ev)}**, a partir dos seus materiais:\n\n${bullets}`,
    used: usedPassages(ev, sel),
    grounded: true,
  };
}

function composeCompare(evs: TopicEvidence[], depth: Depth): ComposedAnswer {
  const [a, b] = evs;
  const missing = evs.filter((e) => !e.ranked.length);
  if (missing.length === 2) {
    return {
      content: `Não encontrei nos seus materiais informações sobre **${a.topic.label}** nem sobre **${b.topic.label}**.`,
      used: [],
      grounded: false,
    };
  }
  const parts: string[] = [];
  const used: ScoredPassage[] = [];
  for (const ev of evs) {
    if (!ev.ranked.length) {
      parts.push(`**${capitalize(ev.topic.label)}:** não encontrei esse tema nos seus materiais.`);
      continue;
    }
    const answer = composeExplain(ev, "define", "brief", new Set());
    parts.push(`**${capitalize(ev.topic.label)}:** ${answer.content.replace(/^###[^\n]*\n+/, "")}`);
    used.push(...answer.used);
  }

  // Frases que citam os dois assuntos explicitam a relação.
  const joint: TopicEvidence = {
    topic: {
      label: `${a.topic.label} e ${b.topic.label}`,
      terms: [...a.topic.terms, ...b.topic.terms],
      source: `${a.topic.source} ${b.topic.source}`,
    },
    ranked: [...a.ranked, ...b.ranked.filter((r) => !a.ranked.some((x) => x.passage.id === r.passage.id))],
    near: [],
    weights: [...a.weights, ...b.weights],
    alternativeSubjects: [],
  };
  const units = unitsOf(joint.ranked);
  const relation = units.filter((u) => mentions(u, a.weights) && mentions(u, b.weights));
  const already = new Set(parts.map((p) => fold(markdownToPlain(p))));
  const relSel = relation
    .filter((u) => ![...already].some((t) => t.includes(fold(u.plain).slice(0, 60))))
    .slice(0, depth === "detailed" ? 4 : 2);
  if (relSel.length) {
    parts.push(`**Como se relacionam:** ${relSel.map((u) => u.md).join(" ")}`);
    for (const u of relSel) {
      const sp = joint.ranked[u.passageIndex];
      if (sp && !used.includes(sp)) used.push(sp);
    }
  } else if (!missing.length) {
    parts.push("Nas suas anotações não há uma frase que ligue diretamente os dois conceitos.");
  }
  const title = depth === "brief" ? "" : `### ${capitalize(a.topic.label)} × ${b.topic.label}\n\n`;
  return { content: title + parts.join("\n\n"), used, grounded: true };
}

function usedPassages(ev: TopicEvidence, sel: Selection): ScoredPassage[] {
  const idx = new Set(sel.items.map((u) => u.passageIndex));
  return ev.ranked.filter((_r, i) => idx.has(i));
}

/** Ponto de entrada: monta a resposta para um ou dois assuntos. */
export function composeAcademicAnswer(input: {
  mode: AnswerMode;
  depth: Depth;
  evidence: TopicEvidence[];
  /** Texto da resposta anterior (para "explica melhor" não repetir o que já foi dito). */
  previousAnswer?: string;
  /** O usuário pediu fórmula/cálculo: frases com LaTeX sobem. */
  wantsFormula?: boolean;
}): ComposedAnswer {
  const { mode, depth, evidence } = input;
  if (!evidence.length) {
    return {
      content: "Pode me dizer sobre qual assunto você quer saber? Por exemplo: um conceito, uma disciplina ou um conteúdo.",
      used: [],
      grounded: false,
    };
  }
  if (mode === "compare" && evidence.length >= 2) return composeCompare(evidence.slice(0, 2), depth);

  const ev = evidence[evidence.length - 1];
  if (!ev.ranked.length) return { content: composeNotFound(ev.topic, ev.near), used: [], grounded: false };

  const exclude = new Set<string>();
  if (mode === "deepen" && input.previousAnswer) {
    for (const line of input.previousAnswer.split(/\n+/)) {
      for (const s of splitSentences(markdownToPlain(line))) exclude.add(fold(s).trim());
    }
  }
  if (mode === "summarize") return composeSummary(ev, depth, exclude);
  return composeExplain(ev, mode, depth, exclude, input.wantsFormula);
}
