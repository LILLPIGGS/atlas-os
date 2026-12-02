/** Persistência browser de conversas AI (0.5.0). */
import { nowIso, uid } from "@/lib/utils";
import type { AssistantId, ChatConversation, ChatMessage } from "@/ai/types";

const KEY = "atlas.browser.ai.v50";

type Store = {
  conversations: ChatConversation[];
  messages: ChatMessage[];
};

function empty(): Store {
  return { conversations: [], messages: [] };
}

function load(): Store {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return empty();
  }
}

function save(s: Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const browserAi = {
  listConversations(assistant?: string) {
    let rows = load().conversations.filter((c) => !(c as { deletedAt?: string }).deletedAt);
    if (assistant) rows = rows.filter((c) => c.assistant === assistant);
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  createConversation(input: {
    assistant: AssistantId;
    title?: string;
    contextJson?: string;
  }) {
    const s = load();
    const row: ChatConversation = {
      id: uid(),
      assistant: input.assistant,
      title: input.title || "Nova conversa",
      contextJson: input.contextJson,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.conversations.unshift(row);
    save(s);
    return row;
  },
  updateConversation(
    id: string,
    patch: Partial<ChatConversation> & { titleLocked?: boolean },
  ) {
    const s = load();
    const row = s.conversations.find((c) => c.id === id);
    if (!row) throw new Error("Conversa não encontrada");
    if (
      patch.title !== undefined &&
      row.titleLocked &&
      patch.titleLocked === undefined
    ) {
      // preserva título personalizado
      Object.assign(row, { contextJson: patch.contextJson ?? row.contextJson, updatedAt: nowIso() });
    } else {
      Object.assign(row, patch, { updatedAt: nowIso() });
    }
    save(s);
    return row;
  },
  deleteConversation(id: string) {
    const s = load();
    s.conversations = s.conversations.filter((c) => c.id !== id);
    s.messages = s.messages.filter((m) => m.conversationId !== id);
    save(s);
  },
  listMessages(conversationId: string) {
    return load()
      .messages.filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  appendMessage(input: {
    conversationId: string;
    role: "user" | "assistant" | "system";
    content: string;
    sourcesJson?: string;
    model?: string;
  }) {
    const s = load();
    const row: ChatMessage = {
      id: uid(),
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      sourcesJson: input.sourcesJson,
      model: input.model,
      createdAt: nowIso(),
    };
    s.messages.push(row);
    const conv = s.conversations.find((c) => c.id === input.conversationId);
    if (conv) conv.updatedAt = nowIso();
    save(s);
    return row;
  },
};
