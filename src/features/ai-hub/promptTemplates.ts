/**
 * @deprecated Prefer GENERATION_MODES + buildAtlasPrompt from @/domain/atlasContract.
 * Re-exports maintained for backward compatibility.
 */
export {
  ATLAS_AI_FORMAT,
  ATLAS_AI_SCHEMA_DOC,
  ATLAS_AI_SYSTEM_PREAMBLE,
  GENERATION_MODES,
  buildAtlasPrompt,
  type GenerationMode,
} from "@/domain/atlasContract";

import { ATLAS_AI_SCHEMA_DOC, ATLAS_AI_SYSTEM_PREAMBLE, GENERATION_MODES } from "@/domain/atlasContract";

/** @deprecated Use GENERATION_MODES */
export const PROMPT_TEMPLATES = GENERATION_MODES.map((m) => ({
  id: m.id,
  title: m.title,
  description: m.description,
  body: m.instruction,
}));

export const FORMAT_INSTRUCTIONS = `${ATLAS_AI_SYSTEM_PREAMBLE}

${ATLAS_AI_SCHEMA_DOC}

Lembrete: responda SOMENTE com o JSON atlas-ai-v1. Zero texto fora do JSON.`;
