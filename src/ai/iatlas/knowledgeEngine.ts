/** Knowledge Engine — recuperação estruturada + híbrida + System Awareness (IATLAS 0.5.2). */
import { api } from "@/services/api";
import type { AiContextScope, AiSource } from "@/ai/types";
import type { Content, Course, Subject, Unit } from "@/types/models";
import {
  classifyIntent,
  meaningfulTokens,
  normalizeQuery,
  type ConversationIntent,
} from "./conversationEngine";
import { hybridRetrieve, type HybridHit } from "./hybridSearch";
import {
  getInstalledVersionInfo,
  searchSystemKnowledge,
  type SystemKnowledgeEntry,
} from "./systemKnowledge/catalog";
import { indexContentKnowledge } from "./vectorIndex";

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
};

function excerpt(md: string | null | undefined, max = 400): string {
  if (!md) return "";
  const plain = md.replace(/[#>*_`\[\]()]/g, " ").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

function isStudyingContent(c: Content): boolean {
  const m = String(c.mastery || "");
  return m === "studying" || m === "needs_review" || Boolean(c.startedAt);
}

function scoreBlob(blob: string, tokens: string[], titleBoost = 0): number {
  const low = blob.toLowerCase();
  let score = titleBoost;
  for (const t of tokens) if (low.includes(t)) score += 1;
  return score;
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
  }

  // Follow-up: enriquecer query com item ordinal da última resposta
  let effectiveQuery = query;
  let followTitle: string | undefined;
  if (intent.kind === "follow_up" && opts?.history?.length) {
    const lastAsst = [...opts.history].reverse().find((m) => m.role === "assistant");
    if (lastAsst) {
      const { parseListedItems } = await import("./conversationEngine");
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

  if (intent.subjectHint) {
    const hint = normalizeQuery(intent.subjectHint);
    subjects = subjects.filter((s) => normalizeQuery(s.name).includes(hint));
  }
  if (scope.subjectId) subjects = subjects.filter((s) => s.id === scope.subjectId);

  const units: Unit[] = [];
  for (const s of subjects) {
    const us = await api.listUnits(s.id);
    units.push(...us.filter((u) => !scope.unitId || u.id === scope.unitId));
  }

  let contents: Content[] = [];
  if (scope.contentId) {
    const c = await api.getContent(scope.contentId);
    if (c) contents = [c];
  } else {
    for (const s of subjects) {
      let list = await api.listContents(s.id);
      if (scope.unitId) list = list.filter((c) => c.unitId === scope.unitId);
      contents.push(...list);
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
  const structural =
    intent.kind === "list_subjects" ||
    intent.kind === "list_studying" ||
    intent.kind === "list_units" ||
    intent.kind === "list_contents" ||
    intent.kind === "list_formulas";

  let focusedContents = contents;
  if (!structural && !systemKinds && tokens.length && !followTitle) {
    focusedContents = contents
      .map((c) => ({
        c,
        score: scoreBlob(
          `${c.title} ${c.notesMd ?? ""} ${c.summaryMd ?? ""} ${c.formulasMd ?? ""} ${c.examplesMd ?? ""}`,
          tokens,
          normalizeQuery(c.title).includes(tokens[0] || "") ? 3 : 0,
        ),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((x) => x.c);
  } else if (intent.kind === "list_studying") {
    focusedContents = studyingContents.length ? studyingContents : contents.slice(0, 20);
  } else if (
    intent.kind === "list_contents" ||
    intent.kind === "list_formulas" ||
    intent.kind === "summarize_notes"
  ) {
    focusedContents = contents.slice(0, 40);
  } else if (intent.kind === "list_subjects" || intent.kind === "list_units" || systemKinds) {
    focusedContents = systemKinds ? [] : focusedContents;
    if (intent.kind === "list_subjects" || intent.kind === "list_units") focusedContents = [];
  }

  if (intent.kind === "summarize_notes" || intent.kind === "search_notes" || intent.kind === "explain") {
    focusedContents = focusedContents.length ? focusedContents : contents.slice(0, 12);
  }

  // Indexação incremental leve dos conteúdos focados (não bloqueia se falhar)
  if (!systemKinds && focusedContents.length) {
    for (const c of focusedContents.slice(0, 5)) {
      void indexContentKnowledge({
        contentId: c.id,
        subjectId: c.subjectId,
        title: c.title,
        notesMd: c.notesMd,
        summaryMd: c.summaryMd,
        formulasMd: c.formulasMd,
        examplesMd: c.examplesMd,
      }).catch(() => undefined);
    }
  }

  let hybridHits: HybridHit[] = [];
  let documentHits: RetrievedBundle["documentHits"] = [];
  if (
    !systemKinds &&
    (intent.kind === "search_documents" ||
      intent.kind === "academic_general" ||
      intent.kind === "explain" ||
      intent.kind === "search_notes" ||
      intent.kind === "summarize_notes")
  ) {
    try {
      hybridHits = await hybridRetrieve(effectiveQuery, {
        subjectId: scope.subjectId,
        limit: 8,
      });
      documentHits = hybridHits
        .filter((h) => h.sourceType === "document" && h.libraryItemId && h.page)
        .map((h) => ({
          libraryItemId: h.libraryItemId!,
          title: h.title,
          page: h.page || 1,
          excerpt: h.excerpt,
          href: `#/library`,
        }));
    } catch {
      hybridHits = [];
      documentHits = [];
    }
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
  for (const u of units.slice(0, 12)) {
    if (intent.kind === "list_units" || structural) {
      sources.push({
        type: "unit",
        id: u.id,
        title: u.name,
        subjectId: u.subjectId,
        unitId: u.id,
        href: `#/academic/subjects/${u.subjectId}`,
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
      excerpt: excerpt(c.notesMd || c.summaryMd || c.formulasMd),
      href: `#/study/${c.id}`,
    });
  }
  for (const d of documentHits) {
    sources.push({
      type: "library",
      id: `${d.libraryItemId}:p${d.page}`,
      title: `${d.title} (p. ${d.page})`,
      excerpt: d.excerpt,
      href: d.href || `#/library`,
      contentId: null,
    });
  }
  for (const h of hybridHits.filter((x) => x.sourceType !== "document").slice(0, 6)) {
    sources.push({
      type: h.contentId ? "content" : "note",
      id: h.sourceId,
      title: h.title,
      excerpt: h.excerpt,
      contentId: h.contentId,
      subjectId: h.subjectId,
      href: h.contentId ? `#/study/${h.contentId}` : undefined,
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
  lines.push(`Intenção: ${intent.kind}`);
  lines.push(`Versão Atlas: ${version.label}`);
  if (systemHits.length) {
    lines.push("Conhecimento do sistema / ajuda:");
    for (const s of systemHits.slice(0, 6)) {
      lines.push(`- [${s.kind}/${s.status ?? "?"}] ${s.title}: ${s.body.slice(0, 400)}`);
    }
  }
  if (!systemKinds) {
    lines.push(`Disciplinas no escopo: ${subjects.map((s) => s.name).join("; ") || "—"}`);
    if (studyingSubjects.length) {
      lines.push(`Em estudo (indicadores): ${studyingSubjects.map((s) => s.name).join("; ")}`);
    }
    if (units.length && (intent.kind === "list_units" || intent.subjectHint)) {
      lines.push(`Unidades: ${units.map((u) => u.name).join("; ")}`);
    }
    for (const c of focusedContents.slice(0, 10)) {
      const sub = subjects.find((s) => s.id === c.subjectId)?.name ?? "";
      lines.push(`Conteúdo: ${c.title} (${sub}) [${c.mastery}]`);
      const note = excerpt(c.notesMd || c.summaryMd, 500);
      if (note) lines.push(`  Anotações: ${note}`);
      const form = excerpt(c.formulasMd, 250);
      if (form) lines.push(`  Fórmulas: ${form}`);
    }
    for (const d of documentHits) {
      lines.push(`Documento: ${d.title} p.${d.page}: ${d.excerpt}`);
    }
    for (const h of hybridHits.slice(0, 6)) {
      if (h.sourceType === "document") continue;
      lines.push(`Híbrido (${h.sourceType}): ${h.title} — ${h.excerpt.slice(0, 280)}`);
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
    documentHits,
    hybridHits,
    systemHits,
    sources,
    contextText: lines.join("\n"),
    listedTitles,
    versionLabel: version.label,
  };
}
