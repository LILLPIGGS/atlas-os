/** Source & Validation Engine — só referencias a materiais que existem no bundle. */
import type { AiSource } from "@/ai/types";
import type { RetrievedBundle } from "./knowledgeEngine";

export function validateSources(
  claimed: AiSource[],
  bundle: RetrievedBundle,
): { sources: AiSource[]; allValid: boolean } {
  const allowed = new Set(bundle.sources.map((s) => `${s.type}:${s.id}`));
  const sources = claimed.filter((s) => allowed.has(`${s.type}:${s.id}`));
  return { sources, allValid: sources.length === claimed.length };
}

export function requireGrounding(
  grounded: boolean,
  sources: AiSource[],
): { ok: boolean; message?: string } {
  if (grounded && sources.length > 0) return { ok: true };
  return {
    ok: false,
    message:
      "Não encontrei informações suficientes nos seus materiais para responder a essa pergunta. Você pode adicionar um documento ou uma anotação sobre esse conteúdo.",
  };
}
