/** Credenciais de IA — nunca logar valores. */
import { api } from "@/services/api";
import { isTauri } from "@/lib/utils";

const BROWSER_KEY = "atlas.ai.secrets.v1";

type SecretBag = {
  openaiApiKey?: string;
  anthropicApiKey?: string;
  openaiModel?: string;
  anthropicModel?: string;
  iatlasEngine?: "local" | "openai" | "anthropic";
  allowExternalReasoning?: boolean;
};

function loadBrowser(): SecretBag {
  try {
    return JSON.parse(localStorage.getItem(BROWSER_KEY) || "{}") as SecretBag;
  } catch {
    return {};
  }
}

function saveBrowser(bag: SecretBag) {
  localStorage.setItem(BROWSER_KEY, JSON.stringify(bag));
}

export async function getAiSecrets(): Promise<SecretBag> {
  if (!isTauri()) return loadBrowser();
  const openaiApiKey = (await api.getSetting("ai.openai.api_key")) ?? "";
  const anthropicApiKey = (await api.getSetting("ai.anthropic.api_key")) ?? "";
  const openaiModel = (await api.getSetting("ai.openai.model")) ?? "gpt-4o-mini";
  const anthropicModel =
    (await api.getSetting("ai.anthropic.model")) ?? "claude-sonnet-4-20250514";
  const iatlasEngine =
    ((await api.getSetting("ai.iatlas.engine")) as SecretBag["iatlasEngine"]) || "local";
  const allowExternalReasoning =
    (await api.getSetting("ai.iatlas.allow_external_reasoning")) === "true";
  // Prefer env if present (published secrets / local .env style)
  const envOpen = (import.meta as { env?: Record<string, string> }).env?.OPENAI_API_KEY;
  const envAnth = (import.meta as { env?: Record<string, string> }).env?.ANTHROPIC_API_KEY;
  return {
    openaiApiKey: openaiApiKey || envOpen || "",
    anthropicApiKey: anthropicApiKey || envAnth || "",
    openaiModel,
    anthropicModel,
    iatlasEngine,
    allowExternalReasoning,
  };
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
  await api.setSetting(key, value);
}

export function maskSecret(value: string | undefined): string {
  if (!value) return "";
  if (value.length < 8) return "••••••••";
  return `${value.slice(0, 3)}••••${value.slice(-2)}`;
}
