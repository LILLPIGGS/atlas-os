/**
 * IATLAS Core — núcleo modular (0.5.2 Knowledge Engine & System Awareness).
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
  processDocumentForIatlas,
} from "./documentEngine";
export { actionForSource, destructiveActionsAllowed } from "./actionEngine";
export {
  classifyIntent,
  socialReply,
  parseListedItems,
  type ConversationIntent,
  type IntentKind,
} from "./conversationEngine";
export { processLibraryPdf } from "./pdfProcessor";
export { hybridRetrieve } from "./hybridSearch";
export { embedText, cosineSimilarity } from "./embeddings";
export {
  buildSystemKnowledgeEntries,
  searchSystemKnowledge,
  getInstalledVersionInfo,
} from "./systemKnowledge/catalog";
