/**
 * Resultado de uma verificação de atualização (0.5.2.6).
 *
 * Regra principal: o Atlas só diz "Você está atualizado" quando a fonte de atualização respondeu
 * de fato e não havia versão mais nova. Qualquer falha (rede, manifesto ausente, assinatura,
 * resposta inválida) vira "Não foi possível verificar atualizações", com o motivo.
 */
import { toPublicVersion } from "@/lib/versionLabel";
import { errorMessage } from "@/lib/errors";

/** Formato mínimo do objeto devolvido por `check()` do `@tauri-apps/plugin-updater`. */
export type UpdaterUpdate = {
  version: string;
  body?: string | null;
  date?: string | null;
};

export type UpdateCheckOutcome =
  | { kind: "upToDate" }
  | { kind: "available"; version: string; notes: string; date?: string }
  | { kind: "error"; message: string; detail: string };

/** Traduz a falha técnica do updater para uma explicação curta, sem inventar causa. */
export function describeUpdateError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("could not fetch a valid release json")) {
    return "Não foi possível obter um manifesto válido do servidor de atualizações.";
  }
  if (/(error sending request|dns|timed? ?out|connection|network|offline|could not fetch|failed to fetch)/.test(m)) {
    return "Sem conexão com o servidor de atualizações. Verifique a internet e tente de novo.";
  }
  if (/\b404\b|not found/.test(m)) {
    return "O servidor de atualizações não encontrou o arquivo de versão (latest.json) da última publicação.";
  }
  if (/signature|minisign|pubkey|public key/.test(m)) {
    return "A atualização publicada não passou na verificação de assinatura e foi recusada por segurança.";
  }
  // "error decoding response body": manifesto corrompido ou truncado (ATL-054).
  if (/json|parse|deserializ|invalid|decod/.test(m)) {
    return "O arquivo de versão publicado está em um formato inválido.";
  }
  return "O servidor de atualizações respondeu com um erro inesperado.";
}

/** Executa a verificação e classifica o resultado. Nunca lança. */
export async function runUpdateCheck(
  check: () => Promise<UpdaterUpdate | null | undefined>,
): Promise<UpdateCheckOutcome> {
  let update: UpdaterUpdate | null | undefined;
  try {
    update = await check();
  } catch (e) {
    const detail = errorMessage(e);
    return { kind: "error", message: describeUpdateError(detail), detail };
  }
  if (update === null) return { kind: "upToDate" };
  if (!update || typeof update.version !== "string" || !update.version.trim()) {
    // `undefined` ou objeto sem versão: a fonte não respondeu de forma confiável.
    return {
      kind: "error",
      message: "O servidor de atualizações respondeu sem informar a versão.",
      detail: "resposta vazia ou sem campo version",
    };
  }
  return {
    kind: "available",
    version: toPublicVersion(update.version, update.body),
    notes: update.body ?? "",
    date: update.date ?? undefined,
  };
}
