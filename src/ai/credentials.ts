/**
 * Credenciais de IA — nunca logar valores.
 * No Tauri: cofre do SO (Credential Manager / Keychain) ou fallback cifrado.
 * No browser (preview): localStorage apenas para desenvolvimento — inseguro.
 */
import { Channel, invoke } from "@tauri-apps/api/core";
import { api } from "@/services/api";
import { isTauri } from "@/lib/utils";
import { timedInvoke } from "@/lib/ipcTelemetry";

const BROWSER_KEY = "atlas.ai.secrets.v1";

export type SecretBag = {
  openaiConfigured?: boolean;
  anthropicConfigured?: boolean;
  openaiModel?: string;
  anthropicModel?: string;
  iatlasEngine?: "local" | "openai" | "anthropic";
  allowExternalReasoning?: boolean;
};

function loadBrowser(): SecretBag & { openaiApiKey?: string; anthropicApiKey?: string } {
  try {
    return JSON.parse(localStorage.getItem(BROWSER_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveBrowser(bag: Record<string, unknown>) {
  localStorage.setItem(BROWSER_KEY, JSON.stringify(bag));
}

export async function getAiSecrets(): Promise<SecretBag> {
  if (!isTauri()) {
    const b = loadBrowser();
    return {
      openaiConfigured: Boolean(b.openaiApiKey),
      anthropicConfigured: Boolean(b.anthropicApiKey),
      openaiModel: b.openaiModel || "gpt-4o-mini",
      anthropicModel: b.anthropicModel || "claude-sonnet-4-20250514",
      iatlasEngine: b.iatlasEngine || "local",
      allowExternalReasoning: Boolean(b.allowExternalReasoning),
    };
  }
  const status = await invoke<{
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
  }>("ai_api_key_status");
  const openaiModel = (await api.getSetting("ai.openai.model")) ?? "gpt-4o-mini";
  const anthropicModel =
    (await api.getSetting("ai.anthropic.model")) ?? "claude-sonnet-4-20250514";
  const iatlasEngine =
    ((await api.getSetting("ai.iatlas.engine")) as SecretBag["iatlasEngine"]) || "local";
  const allowExternalReasoning =
    (await api.getSetting("ai.iatlas.allow_external_reasoning")) === "true";
  return {
    openaiConfigured: status.openaiConfigured,
    anthropicConfigured: status.anthropicConfigured,
    openaiModel,
    anthropicModel,
    iatlasEngine,
    allowExternalReasoning,
  };
}

/** Apenas browser preview — nunca usado no desktop Tauri. */
export function getBrowserApiKey(provider: "openai" | "anthropic"): string {
  if (isTauri()) return "";
  const b = loadBrowser();
  return provider === "openai" ? b.openaiApiKey || "" : b.anthropicApiKey || "";
}

export async function setAiSecret(
  key:
    | "ai.openai.api_key"
    | "ai.anthropic.api_key"
    | "ai.openai.model"
    | "ai.anthropic.model"
    | "ai.iatlas.engine"
    | "ai.iatlas.allow_external_reasoning",
  value: string,
): Promise<void> {
  if (!isTauri()) {
    const bag = loadBrowser();
    if (key === "ai.openai.api_key") bag.openaiApiKey = value;
    if (key === "ai.anthropic.api_key") bag.anthropicApiKey = value;
    if (key === "ai.openai.model") bag.openaiModel = value;
    if (key === "ai.anthropic.model") bag.anthropicModel = value;
    if (key === "ai.iatlas.engine") bag.iatlasEngine = value as SecretBag["iatlasEngine"];
    if (key === "ai.iatlas.allow_external_reasoning")
      bag.allowExternalReasoning = value === "true";
    saveBrowser(bag);
    return;
  }
  if (key === "ai.openai.api_key") {
    if (value) await invoke("set_ai_api_key", { provider: "openai", value });
    else await invoke("clear_ai_api_key", { provider: "openai" });
    return;
  }
  if (key === "ai.anthropic.api_key") {
    if (value) await invoke("set_ai_api_key", { provider: "anthropic", value });
    else await invoke("clear_ai_api_key", { provider: "anthropic" });
    return;
  }
  await api.setSetting(key, value);
}

export function maskConfigured(configured: boolean | undefined): string {
  return configured ? "•••••••• (cofre)" : "";
}

/** @deprecated Prefer maskConfigured — nunca expor prefixo/sufixo da chave. */
export function maskSecret(_value: string | undefined): string {
  return _value ? "••••••••" : "";
}

export async function streamOpenAiViaHost(opts: {
  model: string;
  messages: { role: string; content: string }[];
  onToken?: (t: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  if (!isTauri()) {
    const { openaiChatStream } = await import("@/ai/providers/openai");
    return openaiChatStream({
      apiKey: getBrowserApiKey("openai"),
      model: opts.model,
      messages: opts.messages as { role: "system" | "user" | "assistant"; content: string }[],
      handlers: { onToken: opts.onToken, signal: opts.signal },
    });
  }
  const onChunk = new Channel<string>();
  onChunk.onmessage = (msg) => opts.onToken?.(msg);
  // 0.5.3: o tempo de resposta da IATLAS aparece no Performance Monitor do Atlas Test.
  return timedInvoke("openai_chat_stream", () =>
    invoke<string>("openai_chat_stream", {
      model: opts.model,
      messages: opts.messages,
      onChunk,
    }),
  );
}

export async function streamAnthropicViaHost(opts: {
  model: string;
  system?: string;
  messages: { role: string; content: string }[];
  onToken?: (t: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  if (!isTauri()) {
    const { anthropicChatStream } = await import("@/ai/providers/anthropic");
    return anthropicChatStream({
      apiKey: getBrowserApiKey("anthropic"),
      model: opts.model,
      system: opts.system,
      messages: opts.messages as { role: "user" | "assistant"; content: string }[],
      handlers: { onToken: opts.onToken, signal: opts.signal },
    });
  }
  const onChunk = new Channel<string>();
  onChunk.onmessage = (msg) => opts.onToken?.(msg);
  return timedInvoke("anthropic_chat_stream", () =>
    invoke<string>("anthropic_chat_stream", {
      model: opts.model,
      system: opts.system ?? null,
      messages: opts.messages,
      onChunk,
    }),
  );
}
