/**
 * Knowledge Engine — recuperação para a IATLAS.
 *
 * 0.5.2.5 (ATL-036/037): perguntas acadêmicas usam o pipeline novo
 * (assunto da conversa → trechos com metadados → BM25 com limiares e foco de disciplina →
 * composição). Listagens, ajuda do app e versão continuam no fluxo estruturado anterior.
 */
import { api } from "@/services/api";
import type { AiContextScope, AiSource } from "@/ai/types";
import type { Content, Course, Subject, Unit } from "@/types/models";
import { markdownToPlain, richTextToMarkdown } from "@/lib/richText";
import {
  classifyIntent,
  meaningfulTokens,
  normalizeQuery,
  parseListedItems,
  type ConversationIntent,
} from "./conversationEngine";
import type { HybridHit } from "./hybridSearch";
import {
  getInstalledVersionInfo,
  searchSystemKnowledge,
  type SystemKnowledgeEntry,
} from "./systemKnowledge/catalog";
import { resolveTurnTopics, type TurnTopics } from "./dialogue";
import {
  contentToPassages,
  documentToPassage,
  indexPassage,
  type IndexedPassage,
  type Passage,
} from "./passages";
import { rankPassages, type ScoredPassage } from "./retrieval";
import type { AnswerMode, Depth, TopicEvidence } from "./composer";

export type AcademicPlan = {
  mode: AnswerMode;
  depth: Depth;
  turn: TurnTopics;
  evidence: TopicEvidence[];
  /** Última resposta do assistente (para aprofundar sem repetir). */
  previousAnswer?: string;
  /** Quantos trechos do acervo foram considerados (diagnóstico). */
  passagesConsidered: number;
  wantsFormula?: boolean;
};

export type RetrievedBundle = {
  query: string;
  intent: ConversationIntent;
  courses: Course[];
  subjects: Subject[];
  studyingSubjects: Subject[];
  units: Unit[];
  contents: Content[];
  studyingContents: Content[];
  documentHits: {
    libraryItemId: string;
    title: string;
    page: number;
    excerpt: string;
    href?: string;
  }[];
  hybridHits: HybridHit[];
  systemHits: SystemKnowledgeEntry[];
  sources: AiSource[];
  contextText: string;
  /** Itens listáveis na ordem da resposta (para follow-ups). */
  listedTitles: string[];
  versionLabel: string;
  /** Plano acadêmico (0.5.2.5) — presente em perguntas de conteúdo. */
  academic?: AcademicPlan;
};

const ACADEMIC_KINDS = new Set<ConversationIntent["kind"]>([
  "define",
  "explain",
  "example",
  "compare",
  "deepen",
  "summarize_notes",
  "search_notes",
  "search_documents",
  "academic_general",
]);

/** Texto curto e legível de uma anotação (HTML do editor → texto). */
export function excerpt(md: string | null | undefined, max = 400): string {
  if (!md) return "";
  let plain = "";
  try {
    plain = markdownToPlain(richTextToMarkdown(md));
  } catch {
    plain = md.replace(/<[^>]*>/g, " ");
  }
  plain = plain.replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

function isStudyingContent(c: Content): boolean {
  const m = String(c.mastery || "");
  return m === "studying" || m === "needs_review" || Boolean(c.startedAt);
}

function scoreBlob(blob: string, tokens: string[], titleBoost = 0): number {
  const low = normalizeQuery(blob);
  let score = titleBoost;
  for (const t of tokens) if (low.includes(t)) score += 1;
  return score;
}

function modeFor(intent: ConversationIntent, topicsCount: number): AnswerMode {
  switch (intent.kind) {
    case "define":
      return "define";
    case "example":
      return "example";
    case "compare":
      return topicsCount >= 2 ? "compare" : "explain";
    case "deepen":
      return "deepen";
    case "summarize_notes":
      return "summarize";
    case "search_documents":
      return "documents";
    default:
      return "explain";
  }
}

export function passageToSource(sp: ScoredPassage | Passage): AiSource {
  const p = "passage" in sp ? sp.passage : sp;
  const plain = markdownToPlain(p.markdown).replace(/\s+/g, " ").trim();
  const short = plain.length > 180 ? `${plain.slice(0, 180)}…` : plain;
  if (p.kind === "document") {
    return {
      type: "library",
      id: `${p.libraryItemId}:p${p.page ?? 1}`,
      title: `${p.title} (p. ${p.page ?? 1})`,
      excerpt: short,
      href: "#/library",
      contentId: null,
      subjectId: p.subjectId ?? null,
      subjectName: p.subjectName,
      page: p.page ?? undefined,
    };
  }
  return {
    type: "content",
    id: p.contentId ?? p.id,
    title: p.title,
    subjectId: p.subjectId ?? null,
    unitId: p.unitId ?? null,
    contentId: p.contentId ?? null,
    excerpt: short,
    href: p.contentId ? `#/study/${p.contentId}` : undefined,
    subjectName: p.subjectName,
    unitName: p.unitName,
  };
}

async function loadAcademicPassages(
  subjects: Subject[],
  scope: AiContextScope,
): Promise<{ passages: Passage[]; units: Unit[]; contents: Content[] }> {
  const units: Unit[] = [];
  const contents: Content[] = [];
  const passages: Passage[] = [];
  for (const s of subjects) {
    let subjectUnits: Unit[] = [];
    try {
      subjectUnits = (await api.listUnits(s.id)).filter((u) => !u.deletedAt);
    } catch {
      subjectUnits = [];
    }
    units.push(...subjectUnits);
    let list: Content[] = [];
    try {
      list = await api.listContents(s.id);
    } catch {
      // Uma disciplina com falha não impede as outras.
      list = [];
    }
    list = list.filter((c) => !c.deletedAt);
    if (scope.unitId) list = list.filter((c) => c.unitId === scope.unitId);
    if (scope.contentId) list = list.filter((c) => c.id === scope.contentId);
    contents.push(...list);
    for (const c of list) {
      const unitName = subjectUnits.find((u) => u.id === c.unitId)?.name;
      try {
        passages.push(
          ...contentToPassages(
            {
              ...c,
              notesMd: c.notesMd?.trim() ? c.notesMd : c.notesAiMd,
              summaryMd: c.summaryMd?.trim() ? c.summaryMd : c.summaryAiMd,
              formulasMd: c.formulasMd?.trim() ? c.formulasMd : c.formulasAiMd,
              examplesMd: c.examplesMd?.trim() ? c.examplesMd : c.examplesAiMd,
            },
            { subjectName: s.name, unitName },
          ),
        );
      } catch {
        // Anotação corrompida: ignora só ela.
      }
    }
  }
  return { passages, units, contents };
}

async function loadDocumentPassages(
  stems: string[],
  scope: AiContextScope,
  subjects: Subject[],
): Promise<Passage[]> {
  if (!stems.length) return [];
  try {
    const rows = await api.searchDocumentSegments({
      query: stems.join(" "),
      subjectId: scope.subjectId ?? undefined,
      limit: 16,
    });
    return rows.map((r) =>
      documentToPassage({
        ...r,
        subjectName: subjects.find((s) => s.id === r.subjectId)?.name,
      }),
    );
  } catch {
    // Índice de PDFs indisponível: segue só com as anotações.
    return [];
  }
}

async function buildAcademicPlan(
  query: string,
  intent: ConversationIntent,
  subjects: Subject[],
  allSubjects: Subject[],
  scope: AiContextScope,
  history: { role: string; content: string }[] | undefined,
): Promise<{ plan: AcademicPlan; units: Unit[]; contents: Content[] }> {
  const turn = resolveTurnTopics(
    query,
    history,
    allSubjects.map((s) => s.name),
  );
  const { passages, units, contents } = await loadAcademicPassages(subjects, scope);
  const stems = [...new Set(turn.topics.flatMap((t) => t.terms.map((x) => x.stem)))];
  const docPassages = await loadDocumentPassages(stems, scope, subjects);

  let pool: IndexedPassage[] = [...passages, ...docPassages].map(indexPassage);
  if (intent.kind === "search_documents") pool = pool.filter((p) => p.kind === "document");

  const hinted =
    intent.subjectHint && subjects.length === 1 ? subjects[0].id : (scope.subjectId ?? null);

  const evidence: TopicEvidence[] = [];
  let prefer: string | null | undefined = hinted;
  for (const topic of turn.topics) {
    const r = rankPassages(pool, topic.terms, {
      query: topic.source,
      subjectId: hinted,
      preferSubjectId: prefer,
      limit: intent.depth === "detailed" ? 8 : 6,
    });
    evidence.push({
      topic,
      ranked: r.ranked,
      near: r.near,
      weights: r.weights,
      alternativeSubjects: r.alternativeSubjects,
    });
    if (r.focusSubjectId) prefer = r.focusSubjectId;
  }

  const previousAnswer = [...(history ?? [])].reverse().find((m) => m.role === "assistant")?.content;
  return {
    plan: {
      mode: modeFor(intent, turn.topics.length),
      depth: intent.depth ?? "normal",
      turn,
      evidence,
      previousAnswer,
      passagesConsidered: pool.length,
      wantsFormula: intent.wantsFormula,
    },
    units,
    contents,
  };
}

export async function retrieveAcademicKnowledge(
  query: string,
  scope: AiContextScope,
  opts?: { history?: { role: string; content: string }[] },
): Promise<RetrievedBundle> {
  const version = getInstalledVersionInfo();
  const courses = await api.listCourses();
  let subjects = await api.listSubjects();
  subjects = subjects.filter((s) => !scope.courseId || s.courseId === scope.courseId);
  const allSubjects = subjects;

  const intent = classifyIntent(query, {
    knownSubjectNames: subjects.map((s) => s.name),
  });

  // System Awareness / help / version — recuperação dedicada
  const systemKinds =
    intent.kind === "meta" ||
    intent.kind === "system_help" ||
    intent.kind === "version_info" ||
    intent.kind === "validation_help";
  let systemHits: SystemKnowledgeEntry[] = [];
  if (systemKinds) {
    systemHits = searchSystemKnowledge(query, 8);
    if (intent.kind === "version_info") {
      systemHits = [
        ...searchSystemKnowledge(`versão ${version.version} atualização changelog`, 6),
        ...systemHits,
      ].filter((v, i, arr) => arr.findIndex((x) => x.id === v.id) === i);
    }
    if (intent.kind === "validation_help") {
      systemHits = [
        ...searchSystemKnowledge("como testar pdf validação processamento", 6),
        ...systemHits,
      ].filter((v, i, arr) => arr.findIndex((x) => x.id === v.id) === i);
    }
    if (intent.kind === "meta") {
      systemHits = [
        ...searchSystemKnowledge("capacidades limitações iatlas", 4),
        ...systemHits,
      ].filter((v, i, arr) => arr.findIndex((x) => x.id === v.id) === i);
    }
  }

  if (intent.subjectHint) {
    const hint = normalizeQuery(intent.subjectHint);
    const filtered = subjects.filter((s) => normalizeQuery(s.name).includes(hint));
    if (filtered.length) subjects = filtered;
  }
  if (scope.subjectId) subjects = subjects.filter((s) => s.id === scope.subjectId);

  // ---------------------------------------------------------------------------------------
  // Perguntas acadêmicas: pipeline 0.5.2.5
  // ---------------------------------------------------------------------------------------
  if (ACADEMIC_KINDS.has(intent.kind)) {
    const { plan, units, contents } = await buildAcademicPlan(
      query,
      intent,
      subjects,
      allSubjects,
      scope,
      opts?.history,
    );
    if (plan.turn.topics.length) {
      const ranked = plan.evidence.flatMap((e) => e.ranked);
      const sources: AiSource[] = [];
      for (const sp of ranked) {
        const s = passageToSource(sp);
        if (!sources.some((x) => x.type === s.type && x.id === s.id)) sources.push(s);
      }
      const usedContentIds = new Set(ranked.map((r) => r.passage.contentId).filter(Boolean));
      const focused = contents.filter((c) => usedContentIds.has(c.id));
      const documentHits = ranked
        .filter((r) => r.passage.kind === "document" && r.passage.libraryItemId)
        .map((r) => ({
          libraryItemId: r.passage.libraryItemId!,
          title: r.passage.title,
          page: r.passage.page ?? 1,
          excerpt: markdownToPlain(r.passage.markdown).slice(0, 320),
          href: "#/library",
        }));
      const lines: string[] = [`Pergunta: ${query}`];
      for (const ev of plan.evidence) {
        lines.push(`Assunto: ${ev.topic.label}`);
        if (!ev.ranked.length) lines.push("  (nenhum trecho relevante no acervo)");
        for (const sp of ev.ranked) {
          const p = sp.passage;
          const where = [p.subjectName, p.unitName, p.title, p.heading, p.page ? `p. ${p.page}` : ""]
            .filter(Boolean)
            .join(" › ");
          lines.push(`- [${where}] ${markdownToPlain(p.markdown).slice(0, 900)}`);
        }
      }
      return {
        query,
        intent,
        courses: scope.courseId ? courses.filter((c) => c.id === scope.courseId) : courses,
        subjects,
        studyingSubjects: [],
        units,
        contents: focused,
        studyingContents: focused.filter(isStudyingContent),
        documentHits,
        hybridHits: [],
        systemHits: [],
        sources,
        contextText: lines.join("\n"),
        listedTitles: focused.map((c) => c.title),
        versionLabel: version.label,
        academic: plan,
      };
    }
    // Sem assunto identificável. "Resuma minhas anotações de Química" → fluxo estruturado;
    // "Me dá um exemplo." sem conversa anterior → pedir esclarecimento (nunca resposta aleatória).
    if (!(intent.kind === "summarize_notes" && intent.subjectHint)) {
      return {
        query,
        intent,
        courses,
        subjects,
        studyingSubjects: [],
        units,
        contents: [],
        studyingContents: [],
        documentHits: [],
        hybridHits: [],
        systemHits: [],
        sources: [],
        contextText: `Pergunta: ${query}
(sem assunto identificado)`,
        listedTitles: [],
        versionLabel: version.label,
        academic: plan,
      };
    }
  }

  // ---------------------------------------------------------------------------------------
  // Listagens, ajuda, versão e follow-ups de lista (fluxo estruturado)
  // ---------------------------------------------------------------------------------------
  let effectiveQuery = query;
  let followTitle: string | undefined;
  if (intent.kind === "follow_up" && opts?.history?.length) {
    const lastAsst = [...opts.history].reverse().find((m) => m.role === "assistant");
    if (lastAsst) {
      const items = parseListedItems(lastAsst.content);
      if (intent.ordinal && items[intent.ordinal - 1]) {
        followTitle = items[intent.ordinal - 1];
        effectiveQuery = `${query} ${followTitle}`;
      } else if (items.length === 1) {
        followTitle = items[0];
        effectiveQuery = `${query} ${followTitle}`;
      }
    }
  }

  const units: Unit[] = [];
  for (const s of subjects) {
    try {
      const us = await api.listUnits(s.id);
      units.push(...us.filter((u) => !u.deletedAt && (!scope.unitId || u.id === scope.unitId)));
    } catch {
      /* segue sem as unidades desta disciplina */
    }
  }

  let contents: Content[] = [];
  if (scope.contentId) {
    const c = await api.getContent(scope.contentId);
    if (c) contents = [c];
  } else {
    for (const s of subjects) {
      let list = await api.listContents(s.id);
      if (scope.unitId) list = list.filter((c) => c.unitId === scope.unitId);
      contents.push(...list.filter((c) => !c.deletedAt));
    }
  }

  if (followTitle) {
    const ft = normalizeQuery(followTitle);
    const hit = contents.filter(
      (c) => normalizeQuery(c.title) === ft || normalizeQuery(c.title).includes(ft),
    );
    if (hit.length) contents = hit;
  }

  const studyingContents = contents.filter(isStudyingContent);
  const studyingSubjectIds = new Set(studyingContents.map((c) => c.subjectId));
  const studyingSubjects = subjects.filter((s) => studyingSubjectIds.has(s.id));

  const tokens = meaningfulTokens(effectiveQuery);
  let focusedContents = contents;
  if (intent.kind === "list_studying") {
    focusedContents = studyingContents.length ? studyingContents : contents.slice(0, 20);
  } else if (
    intent.kind === "list_contents" ||
    intent.kind === "list_formulas" ||
    intent.kind === "summarize_notes"
  ) {
    focusedContents = contents.slice(0, 40);
  } else if (intent.kind === "list_subjects" || intent.kind === "list_units" || systemKinds) {
    focusedContents = [];
  } else if (!followTitle && tokens.length) {
    focusedContents = contents
      .map((c) => ({ c, score: scoreBlob(c.title, tokens) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.c);
  }

  const sources: AiSource[] = [];
  const subjectForList = intent.kind === "list_studying" ? studyingSubjects : subjects;
  for (const s of subjectForList.slice(0, 12)) {
    sources.push({
      type: "subject",
      id: s.id,
      title: s.name,
      subjectId: s.id,
      href: `#/academic/subjects/${s.id}`,
    });
  }
  if (intent.kind === "list_units") {
    for (const u of units.slice(0, 40)) {
      sources.push({
        type: "unit",
        id: u.id,
        title: u.name,
        subjectId: u.subjectId,
        unitId: u.id,
        href: `#/units/${u.id}`,
      });
    }
  }
  for (const c of focusedContents) {
    sources.push({
      type: "content",
      id: c.id,
      title: c.title,
      subjectId: c.subjectId,
      unitId: c.unitId,
      contentId: c.id,
      excerpt: excerpt(c.notesMd || c.summaryMd || c.formulasMd, 180),
      href: `#/study/${c.id}`,
      subjectName: subjects.find((s) => s.id === c.subjectId)?.name,
    });
  }
  for (const s of systemHits) {
    sources.push({
      type: s.kind === "help" ? "help" : "system",
      id: s.id,
      title: s.title,
      excerpt: s.body.slice(0, 200),
      href: s.route ? `#${s.route}` : `#/settings/help`,
    });
  }

  const listedTitles: string[] = [];
  if (intent.kind === "list_subjects" || intent.kind === "list_studying") {
    listedTitles.push(...subjectForList.map((s) => s.name));
  } else if (intent.kind === "list_units") {
    listedTitles.push(...units.map((u) => u.name));
  } else if (systemKinds) {
    listedTitles.push(...systemHits.map((s) => s.title));
  } else {
    listedTitles.push(...focusedContents.map((c) => c.title));
  }

  const lines: string[] = [];
  lines.push(`Pergunta: ${query}`);
  lines.push(`Versão Atlas: ${version.label}`);
  if (systemHits.length) {
    lines.push("Conhecimento do sistema / ajuda:");
    for (const s of systemHits.slice(0, 6)) {
      lines.push(`- ${s.title}: ${s.body.slice(0, 400)}`);
    }
  }
  if (!systemKinds) {
    lines.push(`Disciplinas no escopo: ${subjects.map((s) => s.name).join("; ") || "—"}`);
    if (units.length && (intent.kind === "list_units" || intent.subjectHint)) {
      lines.push(`Unidades: ${units.map((u) => u.name).join("; ")}`);
    }
    for (const c of focusedContents.slice(0, 10)) {
      const sub = subjects.find((s) => s.id === c.subjectId)?.name ?? "";
      lines.push(`Conteúdo: ${c.title} (${sub})`);
      const note = excerpt(c.notesMd || c.summaryMd, 500);
      if (note) lines.push(`  Anotações: ${note}`);
      const form = excerpt(c.formulasMd, 250);
      if (form) lines.push(`  Fórmulas: ${form}`);
    }
  }

  return {
    query,
    intent,
    courses: scope.courseId ? courses.filter((c) => c.id === scope.courseId) : courses,
    subjects,
    studyingSubjects,
    units,
    contents: focusedContents,
    studyingContents,
    documentHits: [],
    hybridHits: [],
    systemHits,
    sources,
    contextText: lines.join("\n"),
    listedTitles,
    versionLabel: version.label,
  };
}
