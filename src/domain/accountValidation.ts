/**
 * Atlas 0.6.0 — validação dos formulários de conta. Espelha `src-tauri/src/account/validate.rs`
 * (o host valida de novo: a interface só antecipa a mensagem).
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;
export const NAME_MAX = 80;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailError(raw: string): string | null {
  const e = normalizeEmail(raw);
  const bad = "Informe um e-mail válido (ex.: nome@exemplo.com).";
  if (!e || e.length > 254 || /\s/.test(e)) return bad;
  const at = e.indexOf("@");
  if (at <= 0 || at !== e.lastIndexOf("@")) return bad;
  const domain = e.slice(at + 1);
  if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return bad;
  return null;
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function newPasswordError(p: string): string | null {
  if ([...p].length < PASSWORD_MIN) return `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (byteLength(p) > PASSWORD_MAX_BYTES) return "A senha é longa demais (máximo de 72 bytes).";
  if (!/\p{L}/u.test(p) || !/[0-9]/.test(p)) return "Use letras e números na senha.";
  if (p.trim() !== p) return "A senha não pode começar nem terminar com espaço.";
  return null;
}

/** Força aproximada (0–4) só para o indicador visual; a regra mínima é `newPasswordError`. */
export function passwordStrength(p: string): 0 | 1 | 2 | 3 | 4 {
  if (!p) return 0;
  let score = 0;
  if ([...p].length >= PASSWORD_MIN) score++;
  if ([...p].length >= 12) score++;
  if (/\p{L}/u.test(p) && /[0-9]/.test(p)) score++;
  if (/[^\p{L}0-9]/u.test(p) || (/\p{Lu}/u.test(p) && /\p{Ll}/u.test(p))) score++;
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}

export function normalizeName(raw: string): string {
  return raw.split(/\s+/).filter(Boolean).join(" ");
}

export function nameError(raw: string): string | null {
  const n = normalizeName(raw);
  if (!n) return "Informe o seu nome.";
  if ([...n].length > NAME_MAX) return `O nome pode ter até ${NAME_MAX} caracteres.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f<>]/.test(n)) return "O nome tem caracteres não permitidos.";
  return null;
}

export function codeError(raw: string): string | null {
  const c = raw.replace(/[\s-]/g, "");
  return /^\d{6,10}$/.test(c) ? null : "O código tem de 6 a 10 dígitos.";
}

export function validateSignUp(v: { name: string; email: string; password: string; confirm: string }) {
  const errors: FieldErrors<"name" | "email" | "password" | "confirm"> = {};
  const n = nameError(v.name);
  if (n) errors.name = n;
  const e = emailError(v.email);
  if (e) errors.email = e;
  const p = newPasswordError(v.password);
  if (p) errors.password = p;
  if (!errors.password && v.password !== v.confirm) errors.confirm = "As senhas não conferem.";
  return errors;
}

export function validateSignIn(v: { email: string; password: string }) {
  const errors: FieldErrors<"email" | "password"> = {};
  const e = emailError(v.email);
  if (e) errors.email = e;
  if (!v.password) errors.password = "Informe a senha.";
  return errors;
}

export function validateNewPassword(v: { password: string; confirm: string }) {
  const errors: FieldErrors<"password" | "confirm"> = {};
  const p = newPasswordError(v.password);
  if (p) errors.password = p;
  if (!errors.password && v.password !== v.confirm) errors.confirm = "As senhas não conferem.";
  return errors;
}

export function initials(name: string | null | undefined, email: string | null | undefined): string {
  const n = normalizeName(name ?? "");
  if (n) {
    const parts = n.split(" ");
    const first = [...parts[0]][0] ?? "";
    const last = parts.length > 1 ? [...parts[parts.length - 1]][0] ?? "" : "";
    return (first + last).toUpperCase();
  }
  const e = (email ?? "").trim();
  return e ? ([...e][0] ?? "?").toUpperCase() : "?";
}
