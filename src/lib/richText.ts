/**
 * Conversão de texto rico (HTML do editor visual / PDFs / mensagens antigas) para Markdown seguro.
 *
 * ATL-035 (0.5.2.5): as anotações são gravadas pelo editor TipTap como HTML (`<h2>`, `<p>`, `<ul>`,
 * fórmulas em `data-latex`). A IATLAS copiava esse HTML para as respostas e o renderizador de
 * Markdown (corretamente) o exibia como texto literal. Este módulo é o formato interno único:
 * todo conteúdo que entra numa resposta passa por aqui e vira Markdown + LaTeX.
 *
 * Segurança: nada aqui executa HTML. O conversor só lê tags e texto; `script`, `style`, `iframe`,
 * etc. são descartados com o conteúdo, atributos são ignorados (exceto `href` http(s), `alt`,
 * `start` de listas e `data-latex`), e o resultado é renderizado por react-markdown sem `rehype-raw`.
 */

type HtmlNode = { tag: string; attrs: Record<string, string>; children: HtmlNode[] } | string;

const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link", "col", "area", "base", "wbr", "source"]);
const DROP_WITH_CONTENT = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
  "svg",
  "math",
  "head",
  "title",
  "button",
  "select",
  "textarea",
  "canvas",
  "video",
  "audio",
]);
const BLOCK_TAGS = new Set([
  "p",
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "figure",
  "figcaption",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "hr",
  "dl",
  "dt",
  "dd",
]);

/** Tags estruturais conhecidas — usadas para detectar HTML "vazado" em texto/Markdown. */
const STRUCTURAL_HTML_RE =
  /<\/?(?:p|h[1-6]|ul|ol|li|div|span|strong|em|b|i|u|s|br|hr|table|thead|tbody|tr|td|th|blockquote|pre|code|a|mark|img|sub|sup|section|article|script|style|iframe|object|embed)\b[^>]*>/i;

export function looksLikeHtml(text: string | null | undefined): boolean {
  return Boolean(text && STRUCTURAL_HTML_RE.test(text));
}

// ---------------------------------------------------------------------------------------------
// Entidades HTML
// ---------------------------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  bull: "•",
  middot: "·",
  deg: "°",
  plusmn: "±",
  times: "×",
  divide: "÷",
  micro: "µ",
  sect: "§",
  para: "¶",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  ordf: "ª",
  ordm: "º",
  sup2: "²",
  sup3: "³",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  rarr: "→",
  larr: "←",
  harr: "↔",
  rArr: "⇒",
  hArr: "⇔",
  le: "≤",
  ge: "≥",
  ne: "≠",
  asymp: "≈",
  infin: "∞",
  radic: "√",
  sum: "∑",
  pi: "π",
  Delta: "Δ",
  delta: "δ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  lambda: "λ",
  mu: "μ",
  theta: "θ",
  sigma: "σ",
  omega: "ω",
  Omega: "Ω",
};

const ACCENT_COMBINING: Record<string, string> = {
  acute: "́",
  grave: "̀",
  circ: "̂",
  tilde: "̃",
  uml: "̈",
  cedil: "̧",
  ring: "̊",
};

export function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return m;
      if (code === 0xa0) return " ";
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    if (body in NAMED_ENTITIES) return NAMED_ENTITIES[body];
    const accent = body.match(/^([a-zA-Z])(acute|grave|circ|tilde|uml|cedil|ring)$/);
    if (accent) return (accent[1] + ACCENT_COMBINING[accent[2]]).normalize("NFC");
    if (body === "szlig") return "ß";
    return m;
  });
}

// ---------------------------------------------------------------------------------------------
// Parser HTML mínimo (somente leitura, tolerante a HTML malformado)
// ---------------------------------------------------------------------------------------------

const TOKEN_RE =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/\s*([a-zA-Z][a-zA-Z0-9-]*)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|[^<]+|</g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (!raw) return attrs;
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(raw))) {
    const name = m[1].toLowerCase();
    attrs[name] = decodeHtmlEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

export function parseHtml(html: string): HtmlNode[] {
  const root: { tag: string; attrs: Record<string, string>; children: HtmlNode[] } = {
    tag: "#root",
    attrs: {},
    children: [],
  };
  const stack = [root];
  let dropDepth = 0;
  let dropTag = "";
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(html))) {
    const token = m[0];
    if (token.startsWith("<!")) continue;
    const closeTag = m[1]?.toLowerCase();
    const openTag = m[2]?.toLowerCase();

    if (dropDepth > 0) {
      if (openTag === dropTag && !m[4]) dropDepth++;
      else if (closeTag === dropTag) dropDepth--;
      continue;
    }

    if (openTag) {
      if (DROP_WITH_CONTENT.has(openTag)) {
        if (!m[4] && !VOID_TAGS.has(openTag)) {
          dropDepth = 1;
          dropTag = openTag;
        }
        continue;
      }
      const node = { tag: openTag, attrs: parseAttrs(m[3] ?? ""), children: [] as HtmlNode[] };
      // <p> e <li> não aninham: abrir um novo fecha o anterior (HTML tolerante).
      if (openTag === "li" || openTag === "p") {
        const idx = findOpen(stack, openTag);
        if (idx > 0 && (openTag === "p" || !hasListBetween(stack, idx))) stack.length = idx;
      }
      stack[stack.length - 1].children.push(node);
      if (!m[4] && !VOID_TAGS.has(openTag)) stack.push(node);
      continue;
    }
    if (closeTag) {
      const idx = findOpen(stack, closeTag);
      if (idx > 0) stack.length = idx;
      continue;
    }
    // Texto (inclui "<" solto, tratado como texto)
    stack[stack.length - 1].children.push(token === "<" ? "<" : decodeHtmlEntities(token));
  }
  return root.children;
}

function findOpen(stack: { tag: string }[], tag: string): number {
  for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) return i;
  return -1;
}

function hasListBetween(stack: { tag: string }[], idx: number): boolean {
  for (let i = idx + 1; i < stack.length; i++) if (stack[i].tag === "ul" || stack[i].tag === "ol") return true;
  return false;
}

// ---------------------------------------------------------------------------------------------
// Serialização para Markdown
// ---------------------------------------------------------------------------------------------

type Ctx = { collapse: boolean; listDepth: number };

const SUBSCRIPT: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎",
};
const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ",
};

function mapScript(text: string, table: Record<string, string>, fallback: (t: string) => string): string {
  const t = text.trim();
  if (!t) return "";
  if ([...t].every((c) => c in table)) return [...t].map((c) => table[c]).join("");
  return fallback(t);
}

function textOf(nodes: HtmlNode[]): string {
  return nodes.map((n) => (typeof n === "string" ? n : textOf(n.children))).join("");
}

function findAnnotation(nodes: HtmlNode[]): string | null {
  for (const n of nodes) {
    if (typeof n === "string") continue;
    if (n.tag === "annotation" && /tex/i.test(n.attrs.encoding ?? "")) return textOf(n.children);
    const inner = findAnnotation(n.children);
    if (inner) return inner;
  }
  return null;
}

function wrapInline(inner: string, mark: string): string {
  const trimmed = inner.trim();
  if (!trimmed) return inner;
  const lead = inner.match(/^\s*/)?.[0] ?? "";
  const trail = inner.match(/\s*$/)?.[0] ?? "";
  return `${lead}${mark}${trimmed}${mark}${trail}`;
}

function inline(nodes: HtmlNode[], ctx: Ctx): string {
  return nodes.map((n) => renderNode(n, ctx)).join("");
}

function cellText(node: HtmlNode, ctx: Ctx): string {
  const raw = typeof node === "string" ? node : renderChildrenAsBlock(node.children, ctx);
  return raw.replace(/\s*\n+\s*/g, " ").replace(/\|/g, "\\|").trim();
}

function renderTable(node: Exclude<HtmlNode, string>, ctx: Ctx): string {
  const rows: string[][] = [];
  let headerRow = false;
  const walk = (nodes: HtmlNode[], inHead: boolean) => {
    for (const n of nodes) {
      if (typeof n === "string") continue;
      if (n.tag === "tr") {
        const cells = n.children.filter(
          (c): c is Exclude<HtmlNode, string> => typeof c !== "string" && (c.tag === "td" || c.tag === "th"),
        );
        if (!cells.length) continue;
        if (!rows.length && (inHead || cells.every((c) => c.tag === "th"))) headerRow = true;
        rows.push(cells.map((c) => cellText(c, ctx)));
      } else if (["thead", "tbody", "tfoot"].includes(n.tag)) {
        walk(n.children, n.tag === "thead");
      }
    }
  };
  walk(node.children, false);
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(width - r.length).fill("")];
  const header = headerRow ? pad(rows[0]) : Array(width).fill(" ");
  const body = headerRow ? rows.slice(1) : rows;
  const line = (r: string[]) => `| ${pad(r).join(" | ")} |`;
  return `\n\n${line(header)}\n| ${Array(width).fill("---").join(" | ")} |\n${body.map(line).join("\n")}\n\n`;
}

function renderList(node: Exclude<HtmlNode, string>, ctx: Ctx): string {
  const ordered = node.tag === "ol";
  let index = Number.parseInt(node.attrs.start ?? "1", 10);
  if (!Number.isFinite(index)) index = 1;
  const indent = "   ".repeat(ctx.listDepth);
  const items: string[] = [];
  for (const child of node.children) {
    if (typeof child === "string") {
      if (child.trim()) items.push(`${indent}- ${child.trim()}`);
      continue;
    }
    if (child.tag !== "li") {
      const rendered = renderNode(child, ctx).trim();
      if (rendered) items.push(`${indent}- ${rendered}`);
      continue;
    }
    const marker = ordered ? `${index++}.` : "-";
    const body = renderChildrenAsBlock(child.children, { ...ctx, listDepth: ctx.listDepth + 1 })
      .trim()
      .replace(/\n{2,}/g, "\n");
    const lines = body.split("\n");
    const first = lines.shift() ?? "";
    const rest = lines.map((l) => (l.startsWith(indent + "   ") ? l : `${indent}   ${l.trimStart()}`));
    items.push([`${indent}${marker} ${first.trim()}`, ...rest].join("\n"));
  }
  return `\n\n${items.join("\n")}\n\n`;
}

function renderChildrenAsBlock(nodes: HtmlNode[], ctx: Ctx): string {
  return nodes.map((n) => renderNode(n, ctx)).join("");
}

function renderNode(node: HtmlNode, ctx: Ctx): string {
  if (typeof node === "string") {
    return ctx.collapse ? node.replace(/\s+/g, " ") : node;
  }
  const { tag, attrs, children } = node;

  // Fórmulas do editor (TipTap Mathematics) e KaTeX pré-renderizado.
  const latex = attrs["data-latex"];
  if (latex !== undefined) {
    const block = attrs["data-type"] === "block-math" || tag === "div";
    const body = latex.trim();
    if (!body) return "";
    return block ? `\n\n$$\n${body}\n$$\n\n` : `$${body}$`;
  }
  if (/\bkatex\b/.test(attrs.class ?? "")) {
    const tex = findAnnotation(children);
    if (tex) return /katex-display/.test(attrs.class ?? "") ? `\n\n$$\n${tex.trim()}\n$$\n\n` : `$${tex.trim()}$`;
  }

  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const level = Number(tag[1]);
      const text = inline(children, { ...ctx, collapse: true }).trim();
      return text ? `\n\n${"#".repeat(level)} ${text}\n\n` : "";
    }
    case "p":
    case "div":
    case "section":
    case "article":
    case "header":
    case "footer":
    case "main":
    case "aside":
    case "nav":
    case "figure":
    case "figcaption":
    case "dl":
    case "dt":
    case "dd": {
      const text = renderChildrenAsBlock(children, ctx);
      return text.trim() ? `\n\n${text.trim()}\n\n` : "";
    }
    case "br":
      return "  \n";
    case "hr":
      return "\n\n---\n\n";
    case "strong":
    case "b":
      return wrapInline(inline(children, ctx), "**");
    case "em":
    case "i":
    case "cite":
      return wrapInline(inline(children, ctx), "*");
    case "s":
    case "del":
    case "strike":
      return wrapInline(inline(children, ctx), "~~");
    case "code": {
      const text = textOf(children);
      if (!text) return "";
      const fence = text.includes("`") ? "``" : "`";
      return `${fence}${text}${fence}`;
    }
    case "pre": {
      const codeChild = children.find(
        (c): c is Exclude<HtmlNode, string> => typeof c !== "string" && c.tag === "code",
      );
      const lang = (codeChild?.attrs.class ?? "").match(/language-([\w+-]+)/)?.[1] ?? "";
      const text = textOf(children).replace(/\n+$/, "");
      return `\n\n\`\`\`${lang}\n${text}\n\`\`\`\n\n`;
    }
    case "blockquote": {
      const text = renderChildrenAsBlock(children, ctx).trim();
      if (!text) return "";
      return `\n\n${text
        .split("\n")
        .map((l) => (l.trim() ? `> ${l}` : ">"))
        .join("\n")}\n\n`;
    }
    case "ul":
    case "ol":
      return renderList(node, ctx);
    case "li":
      return `\n- ${renderChildrenAsBlock(children, ctx).trim()}\n`;
    case "table":
      return renderTable(node, ctx);
    case "thead":
    case "tbody":
    case "tfoot":
    case "tr":
      return renderChildrenAsBlock(children, ctx);
    case "td":
    case "th":
      return ` ${inline(children, ctx).trim()} `;
    case "a": {
      const text = inline(children, ctx).trim();
      const href = attrs.href ?? "";
      if (text && /^https?:\/\//i.test(href)) return `[${text}](${href})`;
      return text;
    }
    case "img":
      return attrs.alt ? attrs.alt : "";
    case "sub":
      return mapScript(textOf(children), SUBSCRIPT, (t) => `_${t}`);
    case "sup":
      return mapScript(textOf(children), SUPERSCRIPT, (t) => `^${t}`);
    default:
      return BLOCK_TAGS.has(tag)
        ? `\n\n${renderChildrenAsBlock(children, ctx).trim()}\n\n`
        : inline(children, ctx);
  }
}

function tidy(md: string): string {
  return md
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, (m) => (m.startsWith("  ") && m.length >= 3 ? "  \n" : "\n"))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Converte HTML (completo ou fragmentos misturados a Markdown) para Markdown.
 * `mixed`: preserva as quebras de linha do texto fora das tags (para mensagens que já são Markdown).
 */
export function htmlToMarkdown(html: string | null | undefined, opts?: { mixed?: boolean }): string {
  const raw = (html ?? "").replace(/\u0000/g, "");
  if (!raw.trim()) return "";
  try {
    const nodes = parseHtml(raw);
    const md = nodes.map((n) => renderNode(n, { collapse: !opts?.mixed, listDepth: 0 })).join("");
    return tidy(md);
  } catch {
    // Nunca derruba quem chamou: devolve o texto sem tags.
    return tidy(decodeHtmlEntities(raw.replace(/<[^>]*>/g, " ")));
  }
}

/** Texto de anotação (HTML do editor ou Markdown legado) → Markdown. */
export function richTextToMarkdown(text: string | null | undefined): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  return looksLikeHtml(raw) ? htmlToMarkdown(raw, { mixed: !raw.startsWith("<") }) : raw;
}

/**
 * Normaliza o conteúdo de uma mensagem antes de renderizar: HTML estrutural fora de blocos de
 * código vira Markdown. Código (```…``` e `…`) fica intacto — exemplos de HTML continuam visíveis.
 */
export function normalizeMessageMarkdown(content: string | null | undefined): string {
  const text = content ?? "";
  if (!looksLikeHtml(text)) return text;
  const parts = text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // bloco ou trecho de código
      return looksLikeHtml(part) ? htmlToMarkdown(part, { mixed: true }) : part;
    })
    .join("");
}

/** Markdown → texto corrido (para análise de frases). Mantém fórmulas `$…$`. */
export function markdownToPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}
