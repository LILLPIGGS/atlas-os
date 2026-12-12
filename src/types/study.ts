/** Tipos do fluxo de estudo 0.5.2.6 (espelham `src-tauri/src/commands/study.rs`). */

export type StudySessionKind = "exercises" | "flashcards";
export type MaterialType = "content" | "exercise" | "flashcard" | "mind_map" | "doubt";

export interface StudySession {
  id: string;
  kind: StudySessionKind;
  contentId: string | null;
  itemIds: string[];
  status: "active" | "completed" | "ended_early";
  masteryBefore: string | null;
  startedAt: string;
}

export interface SessionAnswerResult {
  outcome: "correct" | "wrong";
  /** O item já tinha sido respondido nesta sessão; nada novo foi registrado. */
  duplicate: boolean;
  masteryAfter: string | null;
}

export interface SessionSummary {
  sessionId: string;
  kind: StudySessionKind;
  contentId: string | null;
  status: "active" | "completed" | "ended_early";
  total: number;
  answered: number;
  correct: number;
  wrong: number;
  skipped: number;
  masteryBefore: string | null;
  masteryAfter: string | null;
  grantedMastery: boolean;
}

/** Sessão + respostas já dadas (retomar após recarregar). */
export interface SessionDetail {
  session: StudySession;
  answers: { itemId: string; outcome: "correct" | "wrong"; rating: string | null }[];
}

export interface RelatedMaterials {
  contentId: string;
  exerciseIds: string[];
  flashcardIds: string[];
  mindMaps: { id: string; title: string }[];
  doubtIds: string[];
}

export interface ContentNeighbor {
  id: string;
  title: string;
}

export interface ContentNeighbors {
  subjectId: string;
  unitId: string | null;
  index: number;
  total: number;
  previous: ContentNeighbor | null;
  next: ContentNeighbor | null;
}

export interface LinkInput {
  sourceType: MaterialType;
  sourceId: string;
  targetType: MaterialType;
  targetId: string;
  relation?: string;
  anchor?: Record<string, unknown>;
}

/** 0.6.0 — desempenho por conteúdo (espelha `ContentPerformance` em study.rs). */
export interface ContentPerformance {
  contentId: string;
  title: string;
  subjectName: string;
  mastery: string;
  /** Exercícios que abordam o conteúdo (principal ou vinculado). */
  exercises: number;
  attempts: number;
  correct: number;
  wrong: number;
  lastAttemptAt: string | null;
  needsReview: boolean;
}
