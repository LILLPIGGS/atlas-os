/**
 * Sanitização no lado da interface (antes de enviar ao Rust, que sanitiza de novo).
 * Mesmas regras de `src-tauri/src/devcenter/sanitize.rs`.
 */
const RULES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[chave privada omitida]"],
  [/untrusted comment:[^\n]*secret key[^\n]*\n?\S*/gi, "[chave privada omitida]"],
  [/\bsk-[A-Za-z0-9_-]{8,}/g, "sk-•••"],
  [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, "gh•••"],
  [/\bgithub_pat_[A-Za-z0-9_]{16,}/g, "github_pat_•••"],
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 •••"],
  [
    /\b(api[_-]?key|x-api-key|access[_-]?token|refresh[_-]?token|token|password|passwd|senha|secret|private[_-]?key|signature)("?\s*[:=]\s*"?)[^\s",;}]+/gi,
    "$1$2•••",
  ],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[e-mail]"],
  [/\b[A-Z]:[\\/]+Users[\\/]+[^\\/\n"']+[\\/]/gi, "%USERPROFILE%\\"],
  [/\b[A-Z]:[\\/]+Users[\\/]+[^\\/\s"']+/gi, "%USERPROFILE%"],
  [/[A-Za-z0-9+/_-]{48,}={0,2}/g, "[valor longo omitido]"],
];

export const MAX_MESSAGE_CHARS = 2000;

export function sanitize(input: unknown): string {
  let out = typeof input === "string" ? input : safeStringify(input);
  for (const [re, rep] of RULES) out = out.replace(re, rep);
  if (out.length > MAX_MESSAGE_CHARS) out = `${out.slice(0, MAX_MESSAGE_CHARS)}… [truncado]`;
  return out;
}

function safeStringify(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  try {
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  } catch {
    return String(v);
  }
}
