export type AssistantId = "iatlas" | "openai" | "anthropic";

export type AiContextScope = {
  mode: "all" | "course" | "subject" | "unit" | "content" | "note";
  courseId?: string | null;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
};

export type AiSource = {
  type:
    | "course"
    | "subject"
    | "unit"
    | "content"
    | "note"
    | "library"
    | "setting"
    | "help"
    | "system";
  id: string;
  title: string;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
  excerpt?: string;
  href?: string;
  /** Metadados para exibição discreta (0.5.2.5). */
  subjectName?: string;
  unitName?: string;
  page?: number;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  sourcesJson?: string | null;
  model?: string | null;
  createdAt: string;
};

export type ChatConversation = {
  id: string;
  assistant: AssistantId;
  title: string;
  contextJson?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Título editado manualmente — não sobrescrever automaticamente. */
  titleLocked?: boolean;
};

export type ProviderStatus = {
  id: AssistantId;
  label: string;
  configured: boolean;
  model?: string;
  note?: string;
};

export type StreamHandlers = {
  onToken?: (text: string) => void;
  onDone?: (full: string) => void;
  onError?: (err: Error) => void;
  signal?: AbortSignal;
};
