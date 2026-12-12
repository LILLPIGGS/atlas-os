import { z } from "zod";
import { ATLAS_AI_FORMAT, EXERCISE_KINDS, MASTERY_VALUES } from "./atlasContract";
import { validateAtlasRefs } from "./atlasRefs";
import { repairPayloadLatex } from "@/lib/mathMarkdown";

export { ATLAS_AI_FORMAT };

const exerciseOptionSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  correct: z.boolean().optional(),
});

/** Referência local (0.5.2.6): identifica o item só dentro deste JSON. Nunca é ID do banco. */
const localRef = z.string().min(1).max(64);
const anchorSchema = z.object({ section: z.string().optional(), text: z.string().optional() }).passthrough();
const materialRefs = {
  ref: localRef.optional(),
  contentRef: localRef.optional(),
  contentRefs: z.array(localRef).optional(),
  anchor: anchorSchema.optional(),
};

type MindMapBranch = { label: string; children?: MindMapBranch[] };
const mindMapBranch: z.ZodType<MindMapBranch> = z.lazy(() =>
  z.object({ label: z.string(), children: z.array(mindMapBranch).optional() }),
);

const contentSchema = z.object({
  ref: localRef.optional(),
  title: z.string(),
  contentId: z.string().optional(),
  subjectId: z.string().optional(),
  subjectName: z.string().optional(),
  unitName: z.string().optional(),
  unitId: z.string().optional(),
  description: z.string().optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  mastery: z.enum(MASTERY_VALUES).or(z.string()).optional(),
  notesMd: z.string().optional(),
  summaryMd: z.string().optional(),
  formulasMd: z.string().optional(),
  examplesMd: z.string().optional(),
  prerequisites: z.array(z.string()).optional(),
});

const unitSchema = z.object({
  name: z.string(),
  unitId: z.string().optional(),
  description: z.string().optional(),
  objectivesMd: z.string().optional(),
  contents: z.array(contentSchema).optional(),
});

const subjectSchema = z.object({
  name: z.string(),
  subjectId: z.string().optional(),
  code: z.string().optional(),
  professor: z.string().optional(),
  syllabus: z.string().optional(),
  color: z.string().optional(),
  units: z.array(unitSchema).optional(),
  contents: z.array(contentSchema).optional(),
});

const destinationSchema = z
  .object({
    placement: z.string().optional(),
    courseId: z.string().optional(),
    courseName: z.string().optional(),
    subjectId: z.string().optional(),
    subjectName: z.string().optional(),
    unitId: z.string().optional(),
    unitName: z.string().optional(),
    contentId: z.string().optional(),
    contentTitle: z.string().optional(),
    /** 0.6.0: conteúdos existentes selecionados (referências sel-N). Os IDs reais vêm da tela. */
    contents: z
      .array(z.object({ ref: localRef, contentId: z.string().optional(), title: z.string().optional() }))
      .max(40)
      .optional(),
  })
  .optional();

const semesterSchema = z.object({
  name: z.string(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

const courseSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  kind: z.string().optional(),
  semesters: z.array(semesterSchema).optional(),
  subjects: z.array(subjectSchema).optional(),
});

export const atlasAiPayloadSchema = z.object({
  format: z.literal(ATLAS_AI_FORMAT),
  version: z.literal(1),
  source: z.string().optional(),
  generatedAt: z.string().optional(),
  deckName: z.string().optional(),
  destination: destinationSchema,
  courses: z.array(courseSchema).optional(),
  subjects: z.array(subjectSchema).optional(),
  contents: z.array(contentSchema).optional(),
  exercises: z
    .array(
      z.object({
        title: z.string(),
        stemMd: z.string(),
        kind: z.enum(EXERCISE_KINDS),
        subjectId: z.string().optional(),
        subjectName: z.string().optional(),
        contentId: z.string().optional(),
        contentTitle: z.string().optional(),
        options: z.array(exerciseOptionSchema).optional(),
        answerMd: z.string().optional(),
        solutionMd: z.string().optional(),
        difficulty: z.number().int().min(1).max(5).optional(),
        tags: z.string().optional(),
        ...materialRefs,
      }),
    )
    .optional(),
  flashcards: z
    .array(
      z.object({
        frontMd: z.string(),
        backMd: z.string(),
        extraMd: z.string().optional(),
        subjectId: z.string().optional(),
        subjectName: z.string().optional(),
        contentId: z.string().optional(),
        contentTitle: z.string().optional(),
        tags: z.string().optional(),
        ...materialRefs,
      }),
    )
    .optional(),
  mindMaps: z
    .array(
      z.object({
        ...materialRefs,
        title: z.string(),
        root: z.string().optional(),
        branches: z.array(mindMapBranch).optional(),
      }),
    )
    .optional(),
  relations: z
    .array(
      z.object({
        from: localRef,
        to: localRef,
        relation: z.string().optional(),
        anchor: anchorSchema.optional(),
      }),
    )
    .optional(),
  tasks: z
    .array(
      z.object({
        title: z.string(),
        description: z.string().optional(),
        dueDate: z.string().optional(),
        priority: z.number().int().min(1).max(5).optional(),
        subjectId: z.string().optional(),
        contentId: z.string().optional(),
      }),
    )
    .optional(),
  studyPlan: z
    .object({
      title: z.string(),
      targetDate: z.string().optional(),
      notes: z.string().optional(),
      contentTitles: z.array(z.string()).optional(),
    })
    .optional(),
});

export type AtlasAiPayload = z.infer<typeof atlasAiPayloadSchema>;

const MAX_ATLAS_JSON_CHARS = 2_000_000;

export function parseAtlasPayload(raw: unknown): {
  ok: true;
  data: AtlasAiPayload;
} | {
  ok: false;
  error: string;
} {
  try {
    const approx = JSON.stringify(raw);
    if (approx.length > MAX_ATLAS_JSON_CHARS) {
      return { ok: false, error: "Payload atlas-ai-v1 excede o tamanho máximo permitido." };
    }
  } catch {
    return { ok: false, error: "Payload atlas-ai-v1 inválido." };
  }
  if (raw && typeof raw === "object") {
    const keys = Object.keys(raw as object).map((k) => k.toLowerCase());
    if (
      keys.some((k) =>
        ["settings", "apikeys", "api_keys", "secrets", "credentials", "tokens"].includes(k),
      )
    ) {
      return {
        ok: false,
        error: "Payload contém campos de configuração/credenciais — importação bloqueada.",
      };
    }
  }
  const result = atlasAiPayloadSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    };
  }
  const refError = validateAtlasRefs(result.data);
  if (refError) return { ok: false, error: refError };
  // 0.5.3: LaTeX que virou caractere de controle no JSON (frac com barra unica vira form-feed
  // + "rac"; theta vira TAB + "heta") e reparado; o resto do texto fica identico.
  return { ok: true, data: repairPayloadLatex(result.data) };
}

export function summarizeAtlasPayload(data: AtlasAiPayload) {
  const subjectCount =
    (data.subjects?.length ?? 0) +
    (data.courses?.reduce((n, c) => n + (c.subjects?.length ?? 0), 0) ?? 0);
  const unitCount =
    (data.subjects?.reduce((n, s) => n + (s.units?.length ?? 0), 0) ?? 0) +
    (data.courses?.reduce(
      (n, c) => n + (c.subjects?.reduce((m, s) => m + (s.units?.length ?? 0), 0) ?? 0),
      0,
    ) ?? 0);
  const nestedContents =
    (data.subjects?.reduce(
      (n, s) =>
        n +
        (s.contents?.length ?? 0) +
        (s.units?.reduce((m, u) => m + (u.contents?.length ?? 0), 0) ?? 0),
      0,
    ) ?? 0) +
    (data.courses?.reduce(
      (n, c) =>
        n +
        (c.subjects?.reduce(
          (m, s) =>
            m +
            (s.contents?.length ?? 0) +
            (s.units?.reduce((k, u) => k + (u.contents?.length ?? 0), 0) ?? 0),
          0,
        ) ?? 0),
      0,
    ) ?? 0);

  return {
    courses: data.courses?.length ?? 0,
    subjects: subjectCount,
    units: unitCount,
    contents: (data.contents?.length ?? 0) + nestedContents,
    exercises: data.exercises?.length ?? 0,
    flashcards: data.flashcards?.length ?? 0,
    tasks: data.tasks?.length ?? 0,
    mindMaps: data.mindMaps?.length ?? 0,
    relations: data.relations?.length ?? 0,
    hasStudyPlan: Boolean(data.studyPlan),
  };
}

/** Árvore amigável para a prévia de importação. */
export function buildImportTree(data: AtlasAiPayload): string[] {
  const lines: string[] = [];
  for (const course of data.courses ?? []) {
    lines.push(`Curso: ${course.name}`);
    for (const sem of course.semesters ?? []) lines.push(`  Período: ${sem.name}`);
    for (const sub of course.subjects ?? []) {
      lines.push(`  Disciplina: ${sub.name}`);
      for (const u of sub.units ?? []) {
        lines.push(`    Unidade: ${u.name} (${u.contents?.length ?? 0} conteúdos)`);
      }
      for (const c of sub.contents ?? []) lines.push(`    Conteúdo: ${c.title}`);
    }
  }
  for (const sub of data.subjects ?? []) {
    lines.push(`Disciplina: ${sub.name}`);
    for (const u of sub.units ?? []) {
      lines.push(`  Unidade: ${u.name} (${u.contents?.length ?? 0} conteúdos)`);
      for (const c of u.contents ?? []) lines.push(`    Conteúdo: ${c.title}`);
    }
    for (const c of sub.contents ?? []) lines.push(`  Conteúdo: ${c.title}`);
  }
  for (const c of data.contents ?? []) lines.push(`Conteúdo: ${c.title}`);
  if (data.exercises?.length) lines.push(`Exercícios: ${data.exercises.length}`);
  if (data.flashcards?.length) lines.push(`Flashcards: ${data.flashcards.length}`);
  if (data.mindMaps?.length) lines.push(`Mapas mentais: ${data.mindMaps.length}`);
  if (data.relations?.length) lines.push(`Relações entre materiais: ${data.relations.length}`);
  if (data.tasks?.length) lines.push(`Tarefas: ${data.tasks.length}`);
  if (data.studyPlan) lines.push(`Plano: ${data.studyPlan.title}`);
  return lines;
}
