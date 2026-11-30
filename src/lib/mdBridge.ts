import { marked } from "marked";

/** Converte Markdown (legado / IA) para HTML do editor visual. */
export function mdToEditorHtml(md: string | null | undefined): string {
  const raw = (md ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("<") && raw.includes(">")) return raw;
  try {
    return marked.parse(raw, { async: false, breaks: true }) as string;
  } catch {
    return `<p>${escapeHtml(raw)}</p>`;
  }
}

/** Extrai texto aproximado / Markdown simples a partir do HTML do editor. */
export function htmlToMd(html: string | null | undefined): string {
  const raw = (html ?? "").trim();
  if (!raw) return "";
  if (!raw.startsWith("<")) return raw;
  let t = raw;
  t = t.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "# $1\n\n");
  t = t.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "## $1\n\n");
  t = t.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "### $1\n\n");
  t = t.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, "**$1**");
  t = t.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, "**$1**");
  t = t.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, "*$1*");
  t = t.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, "*$1*");
  t = t.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n");
  t = t.replace(/<br\s*\/?>/gi, "\n");
  t = t.replace(/<\/p>/gi, "\n\n");
  t = t.replace(/<[^>]+>/g, "");
  return decodeHtml(t).replace(/\n{3,}/g, "\n\n").trim();
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function decodeHtml(s: string) {
  return s
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"');
}
