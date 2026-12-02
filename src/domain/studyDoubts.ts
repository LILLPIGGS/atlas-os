export type DoubtStatus = "pending" | "reviewing" | "resolved";

export type DoubtSection = "notes" | "summary" | "formulas" | "examples" | "other";

export interface StudyDoubt {
  id: string;
  courseId?: string | null;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
  section: DoubtSection | string;
  selectedText: string;
  question?: string | null;
  explanation?: string | null;
  priority: number;
  status: DoubtStatus | string;
  anchorJson?: string | null;
  highlightId?: string | null;
  resolvedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DOUBT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  reviewing: "Em revisão",
  resolved: "Resolvida",
};

export function buildDoubtClarifyPrompt(d: StudyDoubt, ctx: {
  courseName?: string;
  subjectName?: string;
  unitName?: string;
  contentTitle?: string;
}): string {
  return `Você é um tutor acadêmico do Atlas.

Explique a dúvida abaixo em português brasileiro, de forma clara e didática.
NÃO produza JSON. Responda em linguagem natural no chat.

Contexto:
- Curso: ${ctx.courseName ?? "—"}
- Disciplina: ${ctx.subjectName ?? "—"}
- Unidade: ${ctx.unitName ?? "—"}
- Conteúdo: ${ctx.contentTitle ?? "—"}
- Seção: ${d.section}

Trecho selecionado:
"""
${d.selectedText}
"""

Dúvida do estudante:
${d.question?.trim() || "(o estudante marcou o trecho como não compreendido)"}

Objetivo: esclarecer exatamente este ponto, com exemplos se útil.`;
}

export function buildDoubtMaterialPrompt(d: StudyDoubt, ctx: {
  courseName?: string;
  subjectName?: string;
  unitName?: string;
  contentTitle?: string;
  contentId?: string;
  subjectId?: string;
}): string {
  return `Produza material ATLAS (format atlas-ai-v1) para complementar o conteúdo existente sobre esta dúvida.
Responda SOMENTE com JSON atlas-ai-v1. Não escreva aula no chat.

Destino obrigatório: contentId=${ctx.contentId ?? d.contentId}, subjectId=${ctx.subjectId ?? d.subjectId}.
Não crie novos cursos/disciplinas.

Contexto: ${ctx.courseName} → ${ctx.subjectName} → ${ctx.unitName} → ${ctx.contentTitle}
Trecho: ${d.selectedText}
Dúvida: ${d.question ?? "(trecho marcado)"}

Inclua notesMd/summaryMd/examplesMd e opcionalmente exercises/flashcards ligados ao contentId.
Nos exercises/flashcards que treinam exatamente este trecho, inclua "anchor": { "section": "notes", "text": ${JSON.stringify(d.selectedText.slice(0, 200))} }.
Não invente outros IDs.`;
}
