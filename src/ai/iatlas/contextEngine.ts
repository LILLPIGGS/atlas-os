/** Context Engine — organiza escopo e texto enviado ao Reasoning Engine. */
import type { AiContextScope } from "@/ai/types";
import type { RetrievedBundle } from "./knowledgeEngine";
import { sanitizeRetrievedText } from "./securityEngine";

export function describeScope(scope: AiContextScope): string {
  switch (scope.mode) {
    case "course":
      return `Curso ${scope.courseId ?? "?"}`;
    case "subject":
      return `Disciplina ${scope.subjectId ?? "?"}`;
    case "unit":
      return `Unidade ${scope.unitId ?? "?"}`;
    case "content":
    case "note":
      return `Conteúdo ${scope.contentId ?? "?"}`;
    default:
      return "Acervo autorizado completo";
  }
}

export function buildReasoningContext(bundle: RetrievedBundle): string {
  return sanitizeRetrievedText(bundle.contextText).slice(0, 24_000);
}
