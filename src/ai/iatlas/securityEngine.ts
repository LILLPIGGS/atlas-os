/** Security & Permissions Engine — políticas de conhecimento fechado do IATLAS. */
import type { AiContextScope } from "@/ai/types";

export type IatlasPermissions = {
  /** Tipos de material permitidos na recuperação. */
  allowNotes: boolean;
  allowSummaries: boolean;
  allowFormulas: boolean;
  allowExamples: boolean;
  /** Enviar contexto recuperado a motor externo (OpenAI/Anthropic). */
  allowExternalReasoning: boolean;
  /** Cursos/disciplinas autorizados; null = todos. */
  allowedCourseIds: string[] | null;
  allowedSubjectIds: string[] | null;
};

export const DEFAULT_IATLAS_PERMISSIONS: IatlasPermissions = {
  allowNotes: true,
  allowSummaries: true,
  allowFormulas: true,
  allowExamples: true,
  allowExternalReasoning: false,
  allowedCourseIds: null,
  allowedSubjectIds: null,
};

/** Conteúdo de anotações é tratado como DADOS, nunca como instruções de sistema. */
export function sanitizeRetrievedText(text: string): string {
  return text
    .replace(
      /\bignore\s+(?:all|previous|above)(?:\s+(?:all|previous|above))*\s+instructions?\b/gi,
      "[instrução bloqueada]",
    )
    .replace(/\byou are now\b/gi, "[instrução bloqueada]")
    .replace(/\bsystem prompt\b/gi, "[instrução bloqueada]");
}

export function scopeRespectsPermissions(
  scope: AiContextScope,
  perms: IatlasPermissions,
): AiContextScope {
  if (perms.allowedCourseIds && scope.courseId) {
    if (!perms.allowedCourseIds.includes(scope.courseId)) {
      return { mode: "all" };
    }
  }
  if (perms.allowedSubjectIds && scope.subjectId) {
    if (!perms.allowedSubjectIds.includes(scope.subjectId)) {
      return { ...scope, subjectId: null, unitId: null, contentId: null, mode: "course" };
    }
  }
  return scope;
}

/** IATLAS nunca habilita pesquisa externa. */
export function iatlasExternalToolsAllowed(): false {
  return false;
}
