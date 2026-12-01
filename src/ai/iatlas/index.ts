/**
 * IATLAS Core — núcleo modular (Alpha / 0.5.0).
 *
 * Knowledge ≠ modelo de linguagem. O acervo permanece no SQLite local;
 * o Reasoning Engine só interpreta contexto recuperado.
 */
export { retrieveAcademicKnowledge } from "./knowledgeEngine";
export type { RetrievedBundle } from "./knowledgeEngine";
export { reasonLocally } from "./localReasoner";
export type { LocalAnswer } from "./localReasoner";
export { buildReasoningContext, describeScope } from "./contextEngine";
export {
  DEFAULT_IATLAS_PERMISSIONS,
  iatlasExternalToolsAllowed,
  sanitizeRetrievedText,
  scopeRespectsPermissions,
} from "./securityEngine";
export type { IatlasPermissions } from "./securityEngine";
export { requireGrounding, validateSources } from "./sourceValidation";
export {
  appendMessage,
  clearAssistantHistory,
  listConversationMemory,
  loadMessages,
} from "./memoryEngine";
export {
  DOCUMENT_ENGINE_STATUS,
  listLibraryDocumentsForIndex,
} from "./documentEngine";
export { actionForSource, destructiveActionsAllowed } from "./actionEngine";
