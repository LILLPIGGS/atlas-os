/** Adaptador OpenAI Chat Completions (API oficial). */
import type { StreamHandlers } from "@/ai/types";

export type OpenAiChatMessage = { role: "system" | "user" | "assistant"; content: string };

export async function openaiChatStream(opts: {
  apiKey: string;
  model: string;
  messages: OpenAiChatMessage[];
  handlers: StreamHandlers;
}): Promise<string> {
  const { apiKey, model, messages, handlers } = opts;
  if (!apiKey.trim()) {
    throw new Error(
      "Chave da API OpenAI não configurada. Informe em Configurações → Central de IA. Assinatura ChatGPT ≠ créditos de API.",
    );
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
    signal: handlers.signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const safe = body
      .replace(/sk-[a-zA-Z0-9\-_]{8,}/g, "[REDACTED]")
      .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
      .slice(0, 200);
    if (res.status === 401 || res.status === 403) {
      throw new Error("Credencial OpenAI inválida ou revogada.");
    }
    if (res.status === 429) {
      throw new Error("Limite de utilização ou ausência de créditos na API OpenAI.");
    }
    throw new Error(`OpenAI HTTP ${res.status}: ${safe}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("Streaming não disponível nesta resposta");
  const decoder = new TextDecoder();
  let full = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const json = JSON.parse(data) as {
          choices?: { delta?: { content?: string } }[];
        };
        const token = json.choices?.[0]?.delta?.content ?? "";
        if (token) {
          full += token;
          handlers.onToken?.(token);
        }
      } catch {
        /* ignore partial */
      }
    }
  }
  handlers.onDone?.(full);
  return full;
}
