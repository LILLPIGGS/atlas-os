/** Knowledge Engine — recuperação estruturada/textual no acervo local (IATLAS). */
import { api } from "@/services/api";
import type { AiContextScope, AiSource } from "@/ai/types";
import type { Content, Course, Subject, Unit } from "@/types/models";

export type RetrievedBundle = {
  query: string;
  courses: Course[];
  subjects: Subject[];
  units: Unit[];
  contents: Content[];
  sources: AiSource[];
  contextText: string;
};

function matchText(hay: string | null | undefined, needle: string): boolean {
  if (!hay || !needle.trim()) return false;
  return hay.toLowerCase().includes(needle.toLowerCase());
}

function excerpt(md: string | null | undefined, max = 400): string {
  if (!md) return "";
  const plain = md.replace(/[#>*_`\[\]()]/g, " ").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

export async function retrieveAcademicKnowledge(
  query: string,
  scope: AiContextScope,
): Promise<RetrievedBundle> {
  const courses = await api.listCourses();
  let subjects = await api.listSubjects();
  if (scope.courseId) subjects = subjects.filter((s) => s.courseId === scope.courseId);
  if (scope.subjectId) subjects = subjects.filter((s) => s.id === scope.subjectId);

  const units: Unit[] = [];
  for (const s of subjects) {
    if (scope.subjectId && s.id !== scope.subjectId) continue;
    const us = await api.listUnits(s.id);
    units.push(
      ...us.filter((u) => !scope.unitId || u.id === scope.unitId),
    );
  }

  let contents: Content[] = [];
  if (scope.contentId) {
    const c = await api.getContent(scope.contentId);
    if (c) contents = [c];
  } else if (scope.subjectId) {
    contents = await api.listContents(scope.subjectId);
    if (scope.unitId) contents = contents.filter((c) => c.unitId === scope.unitId);
  } else {
    for (const s of subjects) {
      contents.push(...(await api.listContents(s.id)));
    }
  }

  const q = query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length > 2);

  const scoredContents = contents
    .map((c) => {
      const blob = `${c.title} ${c.notesMd ?? ""} ${c.summaryMd ?? ""} ${c.formulasMd ?? ""}`;
      let score = 0;
      for (const t of tokens) if (blob.toLowerCase().includes(t)) score += 1;
      if (matchText(c.title, q)) score += 3;
      return { c, score };
    })
    .filter((x) => !tokens.length || x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.c);

  const scoredSubjects = subjects.filter((s) => {
    if (!tokens.length) return scope.mode !== "all" || true;
    return tokens.some((t) => s.name.toLowerCase().includes(t));
  });

  const sources: AiSource[] = [];
  for (const s of scoredSubjects.slice(0, 8)) {
    sources.push({
      type: "subject",
      id: s.id,
      title: s.name,
      subjectId: s.id,
      href: `#/academic/subjects/${s.id}`,
    });
  }
  for (const c of scoredContents) {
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

  const lines: string[] = [];
  lines.push(`Consulta: ${query}`);
  lines.push(`Cursos (${courses.length}): ${courses.map((c) => c.name).join("; ") || "—"}`);
  lines.push(
    `Disciplinas no escopo (${subjects.length}): ${subjects.map((s) => s.name).join("; ") || "—"}`,
  );
  if (scoredContents.length) {
    lines.push("Materiais relevantes:");
    for (const c of scoredContents) {
      const sub = subjects.find((s) => s.id === c.subjectId)?.name ?? "";
      lines.push(`- [${c.id}] ${c.title} (${sub})`);
      const note = excerpt(c.notesMd || c.summaryMd, 600);
      if (note) lines.push(`  Notas: ${note}`);
      const form = excerpt(c.formulasMd, 300);
      if (form) lines.push(`  Fórmulas: ${form}`);
    }
  } else {
    lines.push("Nenhum conteúdo textual correspondente aos termos da pergunta.");
  }

  return {
    query,
    courses: scope.courseId ? courses.filter((c) => c.id === scope.courseId) : courses,
    subjects,
    units,
    contents: scoredContents,
    sources,
    contextText: lines.join("\n"),
  };
}
