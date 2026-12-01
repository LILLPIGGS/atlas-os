/** Memory Engine — histórico de conversas (persistência via API/SQLite). */
import { api } from "@/services/api";
import type { AssistantId, ChatConversation, ChatMessage } from "@/ai/types";

export async function listConversationMemory(
  assistant: AssistantId,
): Promise<ChatConversation[]> {
  return (await api.listAiConversations(assistant)) as ChatConversation[];
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  return (await api.listAiMessages(conversationId)) as ChatMessage[];
}

export async function appendMessage(input: {
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  sourcesJson?: string | null;
  model?: string | null;
}): Promise<ChatMessage> {
  return (await api.appendAiMessage({
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    sourcesJson: input.sourcesJson ?? undefined,
    model: input.model ?? undefined,
  })) as ChatMessage;
}

export async function clearAssistantHistory(assistant: AssistantId): Promise<number> {
  const rows = await listConversationMemory(assistant);
  let n = 0;
  for (const c of rows) {
    await api.deleteAiConversation(c.id);
    n += 1;
  }
  return n;
}
