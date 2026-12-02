/**
 * Normaliza erros vindos do Tauri e do frontend.
 * Comandos Rust rejeitam com **string** (não `Error`); `e instanceof Error` descartava a
 * mensagem real e o usuário via só um texto genérico (Fase 0 — ATL-005/006/007).
 */
export function errorMessage(e: unknown, fallback = "Ocorreu um erro inesperado."): string {
  if (typeof e === "string" && e.trim()) return e;
  if (e instanceof Error && e.message.trim()) return e.message;
  if (e && typeof e === "object" && "message" in e) {
    const m = (e as { message?: unknown }).message;
    if (typeof m === "string" && m.trim()) return m;
  }
  return fallback;
}

export function isAbortError(e: unknown): boolean {
  return (
    (e as { name?: string } | null)?.name === "AbortError" || /\babort/i.test(errorMessage(e, ""))
  );
}
