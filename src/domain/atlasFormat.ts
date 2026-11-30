import { z } from "zod";

export const ATLAS_AI_FORMAT = "atlas-ai-v1";

const exerciseOptionSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  correct: z.boolean().optional(),
});

export const atlasAiPayloadSchema = z.object({
  format: z.literal(ATLAS_AI_FORMAT),
  version: z.literal(1),
  source: z.string().optional(),
  generatedAt: z.string().optional(),
  subjects: z
    .array(
      z.object({
        name: z.string(),
        code: z.string().optional(),
        professor: z.string().optional(),
        syllabus: z.string().optional(),
        color: z.string().optional(),
        contents: z
          .array(
            z.object({
              title: z.string(),
              description: z.string().optional(),
              difficulty: z.number().int().min(1).max(5).optional(),
              priority: z.number().int().min(1).max(5).optional(),
              mastery: z.string().optional(),
              notesMd: z.string().optional(),
              summaryMd: z.string().optional(),
              formulasMd: z.string().optional(),
              examplesMd: z.string().optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
  contents: z
    .array(
      z.object({
        title: z.string(),
        subjectId: z.string().optional(),
        description: z.string().optional(),
        difficulty: z.number().int().min(1).max(5).optional(),
        priority: z.number().int().min(1).max(5).optional(),
        mastery: z.string().optional(),
        notesMd: z.string().optional(),
        summaryMd: z.string().optional(),
        formulasMd: z.string().optional(),
        examplesMd: z.string().optional(),
      }),
    )
    .optional(),
  exercises: z
    .array(
      z.object({
        title: z.string(),
        stemMd: z.string(),
        kind: z.enum(["multiple_choice", "discursive", "calculation", "true_false"]),
        subjectId: z.string().optional(),
        contentId: z.string().optional(),
        options: z.array(exerciseOptionSchema).optional(),
        answerMd: z.string().optional(),
        solutionMd: z.string().optional(),
        difficulty: z.number().int().min(1).max(5).optional(),
        tags: z.string().optional(),
      }),
    )
    .optional(),
  flashcards: z
    .array(
      z.object({
        frontMd: z.string(),
        backMd: z.string(),
        subjectId: z.string().optional(),
        contentId: z.string().optional(),
        tags: z.string().optional(),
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

export function parseAtlasPayload(raw: unknown): {
  ok: true;
  data: AtlasAiPayload;
} | {
  ok: false;
  error: string;
} {
  const result = atlasAiPayloadSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    };
  }
  return { ok: true, data: result.data };
}

export function summarizeAtlasPayload(data: AtlasAiPayload) {
  return {
    subjects: data.subjects?.length ?? 0,
    contents:
      (data.contents?.length ?? 0) +
      (data.subjects?.reduce((acc, s) => acc + (s.contents?.length ?? 0), 0) ?? 0),
    exercises: data.exercises?.length ?? 0,
    flashcards: data.flashcards?.length ?? 0,
    tasks: data.tasks?.length ?? 0,
    hasStudyPlan: Boolean(data.studyPlan),
  };
}
