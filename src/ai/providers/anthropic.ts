/** Adaptador Anthropic Messages API (oficial). */
import type { StreamHandlers } from "@/ai/types";

export type AnthropicMessage = { role: "user" | "assistant"; content: string };

export async function anthropicChatStream(opts: {
  apiKey: string;
  model: string;
  system?: string;
  messages: AnthropicMessage[];
  handlers: StreamHandlers;
}): Promise<string> {
  const { apiKey, model, system, messages, handlers } = opts;
  if (!apiKey.trim()) {
    throw new Error(
      "Chave da API Anthropic não configurada. Informe em Configurações → Central de IA.",
    );
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
      // Browser/Tauri webview: Anthropic may require this for CORS in some setups
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system: system || undefined,
      messages,
      stream: true,
    }),
    signal: handlers.signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const safe = body
      .replace(/sk-ant-[a-zA-Z0-9\-_]{8,}/g, "[REDACTED]")
      .replace(/sk-[a-zA-Z0-9\-_]{8,}/g, "[REDACTED]")
      .slice(0, 200);
    if (res.status === 401 || res.status === 403) {
      throw new Error("Credencial Anthropic inválida ou revogada.");
    }
    if (res.status === 429) {
      throw new Error("Limite de utilização ou ausência de créditos na API Anthropic.");
    }
    throw new Error(`Anthropic HTTP ${res.status}: ${safe}`);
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
      if (!data) continue;
      try {
        const json = JSON.parse(data) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (json.type === "content_block_delta" && json.delta?.text) {
          full += json.delta.text;
          handlers.onToken?.(json.delta.text);
        }
      } catch {
        /* ignore */
      }
    }
  }
  handlers.onDone?.(full);
  return full;
}
