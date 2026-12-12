/**
 * Erros de conta. O host rejeita com `{ code, message }` (mensagem já em pt-BR e sem segredos);
 * falhas do próprio IPC chegam como string ou `Error`.
 */
export type AccountErrorCode =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "user_already_exists"
  | "weak_password"
  | "rate_limited"
  | "session_expired"
  | "network"
  | "server_unavailable"
  | "not_configured"
  | "invalid_input"
  | "busy"
  | "link_invalid"
  | "same_password"
  | "reauth_required"
  | "email_not_authorized"
  | "signup_disabled"
  | "server_not_ready"
  | "not_signed_in"
  | "local_error"
  | "server_error"
  | "unknown";

export type AccountError = { code: AccountErrorCode; message: string };

export function toAccountError(e: unknown): AccountError {
  if (e && typeof e === "object" && "code" in e && "message" in e) {
    const { code, message } = e as { code: unknown; message: unknown };
    if (typeof code === "string" && typeof message === "string" && message.trim()) {
      return { code: code as AccountErrorCode, message };
    }
  }
  if (typeof e === "string" && e.trim()) return { code: "unknown", message: e };
  if (e instanceof Error && e.message.trim()) return { code: "unknown", message: e.message };
  return { code: "unknown", message: "Não foi possível concluir a operação. Tente de novo." };
}

/** Erros que dependem de internet (a interface mostra o indicador de conexão). */
export function isConnectivityError(e: AccountError): boolean {
  return e.code === "network" || e.code === "server_unavailable";
}
