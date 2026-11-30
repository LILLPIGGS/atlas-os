import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNow, parseISO, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid() {
  return crypto.randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}

export function formatDate(value?: string | null, pattern = "dd/MM/yyyy") {
  if (!value) return "—";
  const d = parseISO(value.length === 10 ? `${value}T12:00:00` : value);
  if (!isValid(d)) return value;
  return format(d, pattern, { locale: ptBR });
}

export function formatRelative(value?: string | null) {
  if (!value) return "—";
  const d = parseISO(value);
  if (!isValid(d)) return value;
  return formatDistanceToNow(d, { addSuffix: true, locale: ptBR });
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
