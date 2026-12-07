import { marked } from "marked";
import { LITERAL_DOLLAR, splitMath, type MathSegment } from "@/lib/mathMarkdown";
import { richTextToMarkdown } from "@/lib/richText";

/**
 * Ponte Markdown ⇄ editor visual (TipTap).
 *
 * Fórmulas viram nós do TipTap (`<span data-type="inline-math" data-latex="…">` e
 * `<div data-type="block-math" data-latex="…">`). O banco guarda só o LaTeX original no atributo
 * `data-latex` — nunca o HTML renderizado pelo KaTeX. Antes (até a 0.5.3) o Markdown ia direto
 * para o `marked`, que não conhece `$…$`: as fórmulas apareciam cruas e o `marked` ainda comia
 * barras (`\,` → `,`, `\(` → `(`) e transformava `x_1 … y_1` em itálico.
 */

type MathPart = Extract<MathSegment, { kind: "math" }>;

const PH_RE = /ATLASMATH(B?)(\d+)Z/g;
const placeholder = (i: number, block: boolean) => `ATLASMATH${block ? "B" : ""}${i}Z`;
const MATH_HINT = /[$\f\x08]|\\[([]/;

let cacheIn: string | null = null;
let cacheOut = "";

/** Converte o texto salvo (Markdown legado/IA, HTML do editor ou os dois misturados) para o editor. */
export function mdToEditorHtml(md: string | null | undefined): string {
  const raw = (md ?? "").trim();
  if (!raw) return "";
  if (raw === cacheIn) return cacheOut;
  let out: string;
  try {
    out = raw.startsWith("<") && raw.includes(">") ? migrateEditorHtml(raw) : markdownToEditorHtml(raw);
  } catch {
    out = raw.startsWith("<") ? raw : `<p>${escapeHtml(raw)}</p>`;
  }
  cacheIn = raw;
  cacheOut = out;
  return out;
}

/** Markdown → HTML do editor, com fórmulas como nós do TipTap. */
export function markdownToEditorHtml(md: string): string {
  const maths: MathPart[] = [];
  const src = withPlaceholders(md, maths);
  let html: string;
  try {
    html = marked.parse(src, { async: false, breaks: true }) as string;
  } catch {
    html = `<p>${escapeHtml(md)}</p>`;
    return html;
  }
  if (!maths.length) return html;
  return withDom(html, (body) => insertMathNodes(body, maths)) ?? stringFallback(html, maths);
}

function withPlaceholders(md: string, maths: MathPart[]): string {
  return splitMath(md)
    .map((seg) => {
      if (seg.kind === "code") return seg.raw;
      if (seg.kind === "text") return seg.raw.split(LITERAL_DOLLAR).join("\\$");
      maths.push(seg);
      return placeholder(maths.length - 1, seg.display && seg.standalone);
    })
    .join("");
}

/**
 * HTML já salvo pelo editor. Converte fórmulas que ficaram como texto (`$…$` de anotações antigas,
 * ou Markdown anexado depois por uma importação em modo "acrescentar") em nós de fórmula. Marcas
 * de dúvida, código e fórmulas já existentes ficam intactos.
 */
export function migrateEditorHtml(html: string): string {
  // Texto depois de um bloco fechado = Markdown acrescentado por importação ("acrescentar").
  const hasLooseText = /(?:<\/(?:p|div|ul|ol|table|h[1-6]|blockquote|pre)>|<hr\s*\/?>)\s*[^<\s]/i.test(html);
  if (!MATH_HINT.test(html) && !hasLooseText) return html;
  return (
    withDom(html, (body, doc) => {
      const maths: MathPart[] = [];
      // 1. Texto solto no nível de cima (Markdown acrescentado ao HTML) → blocos do editor.
      for (const node of Array.from(body.childNodes)) {
        if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
        const tpl = doc.createElement("template");
        tpl.innerHTML = markdownToEditorHtml(node.textContent);
        node.replaceWith(tpl.content);
      }
      // 2. Parágrafos só com texto e <br>: fórmulas de bloco podem atravessar as quebras.
      for (const p of Array.from(body.querySelectorAll("p"))) {
        if (insideProtected(p)) continue;
        const kids = Array.from(p.childNodes);
        if (!kids.length || !kids.every((k) => k.nodeType === 3 || (k as Element).tagName === "BR")) continue;
        const text = kids.map((k) => (k.nodeType === 3 ? k.textContent ?? "" : "\n")).join("");
        if (!MATH_HINT.test(text)) continue;
        const segs = splitMath(text);
        if (!segs.some((s) => s.kind === "math")) continue;
        p.textContent = "";
        for (const seg of segs) {
          if (seg.kind === "math") {
            maths.push(seg);
            p.append(doc.createTextNode(placeholder(maths.length - 1, seg.display && seg.standalone)));
            continue;
          }
          const lines = seg.raw.split(LITERAL_DOLLAR).join("$").split("\n");
          lines.forEach((line, idx) => {
            if (idx > 0) p.append(doc.createElement("br"));
            if (line) p.append(doc.createTextNode(line));
          });
        }
      }
      // 3. Demais trechos de texto (misturados a negrito, marcas de dúvida…): só fórmulas em linha.
      for (const t of textNodes(body)) {
        const value = t.textContent ?? "";
        if (!MATH_HINT.test(value) || value.includes("ATLASMATH")) continue;
        const segs = splitMath(value);
        if (!segs.some((s) => s.kind === "math")) continue;
        t.textContent = segs
          .map((seg) => {
            if (seg.kind !== "math") return seg.raw.split(LITERAL_DOLLAR).join("$");
            maths.push(seg);
            return placeholder(maths.length - 1, false);
          })
          .join("");
      }
      insertMathNodes(body, maths);
    }) ?? html
  );
}

function insideProtected(el: Element): boolean {
  return Boolean(el.closest("pre, code, [data-type='inline-math'], [data-type='block-math']"));
}

function textNodes(root: Element): Text[] {
  const out: Text[] = [];
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) out.push(c as Text);
      else if (c.nodeType === 1 && !insideProtected(c as Element)) walk(c);
    }
  };
  walk(root);
  return out;
}

/** Troca os marcadores por nós de fórmula e tira os blocos de dentro de parágrafos. */
function insertMathNodes(body: HTMLElement, maths: MathPart[]) {
  const doc = body.ownerDocument;
  for (const t of textNodes(body)) {
    const value = t.textContent ?? "";
    if (!value.includes("ATLASMATH")) continue;
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const m of value.matchAll(PH_RE)) {
      const seg = maths[Number(m[2])];
      if (!seg) continue;
      if (m.index! > last) frag.append(doc.createTextNode(value.slice(last, m.index)));
      const block = m[1] === "B";
      const el = doc.createElement(block ? "div" : "span");
      el.setAttribute("data-type", block ? "block-math" : "inline-math");
      el.setAttribute("data-latex", seg.tex.trim());
      frag.append(el);
      last = m.index! + m[0].length;
    }
    if (last < value.length) frag.append(doc.createTextNode(value.slice(last)));
    t.replaceWith(frag);
  }
  for (const div of Array.from(body.querySelectorAll("div[data-type='block-math']"))) {
    hoistBlock(div);
  }
}

/** `<p>a<br><div math/><br>b</p>` → `<p>a</p><div math/><p>b</p>` (o TipTap não aceita bloco em parágrafo). */
function hoistBlock(div: Element) {
  const parent = div.parentElement;
  if (!parent || !/^(P|H[1-6])$/.test(parent.tagName)) return;
  const doc = div.ownerDocument;
  const after = doc.createElement(parent.tagName.toLowerCase());
  while (div.nextSibling) after.append(div.nextSibling);
  parent.after(div);
  div.after(after);
  for (const el of [parent, after]) {
    while (el.firstChild && (el.firstChild as Element).tagName === "BR") el.firstChild.remove();
    while (el.lastChild && (el.lastChild as Element).tagName === "BR") el.lastChild.remove();
    if (!el.childNodes.length || (!el.textContent?.trim() && !el.querySelector("[data-type], img, mark"))) el.remove();
  }
}

function withDom(html: string, fn: (body: HTMLElement, doc: Document) => void): string | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  fn(doc.body, doc);
  return doc.body.innerHTML;
}

function stringFallback(html: string, maths: MathPart[]): string {
  return html.replace(PH_RE, (_m, b: string, idx: string) => {
    const seg = maths[Number(idx)];
    if (!seg) return "";
    const latex = escapeAttr(seg.tex.trim());
    return b ? `</p><div data-type="block-math" data-latex="${latex}"></div><p>` : `<span data-type="inline-math" data-latex="${latex}"></span>`;
  });
}

/** HTML do editor (ou Markdown) → Markdown, preservando fórmulas (`data-latex` → `$…$`). */
export function htmlToMd(html: string | null | undefined): string {
  return richTextToMarkdown(html);
}

function escapeHtml(s: string) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeAttr(s: string) {
  return escapeHtml(s).replaceAll('"', "&quot;");
}
