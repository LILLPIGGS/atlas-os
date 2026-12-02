/**
 * Segmentação do acervo em trechos com metadados (IATLAS 0.5.2.5).
 *
 * Antes, a recuperação devolvia o conteúdo INTEIRO (todas as anotações de uma aula) e a resposta
 * copiava as primeiras frases — com o HTML do editor junto. Agora cada aula vira trechos curtos
 * (por seção/título), já convertidos para Markdown, com disciplina, unidade e campo de origem.
 */
import { htmlToMarkdown, looksLikeHtml, markdownToPlain, richTextToMarkdown } from "@/lib/richText";
import { contentStems, fold } from "./text/ptText";

export type PassageKind = "note" | "summary" | "formula" | "example" | "document";

export type Passage = {
  id: string;
  kind: PassageKind;
  /** Título exibido (título da aula ou do documento). */
  title: string;
  heading?: string;
  /** Corpo em Markdown (sem HTML). */
  markdown: string;
  contentId?: string | null;
  subjectId?: string | null;
  subjectName?: string;
  unitId?: string | null;
  unitName?: string;
  libraryItemId?: string | null;
  page?: number | null;
  studying?: boolean;
};

export type IndexedPassage = Passage & {
  /** Radicais do corpo, com contagem. */
  bodyTf: Map<string, number>;
  bodyLength: number;
  /** Radicais de título/seção/unidade (peso maior). */
  titleTf: Map<string, number>;
  /** Texto corrido sem acento, para deduplicação. */
  foldedPlain: string;
};

const MAX_PASSAGE_CHARS = 900;

export type ContentLike = {
  id: string;
  title: string;
  subjectId?: string | null;
  unitId?: string | null;
  notesMd?: string | null;
  summaryMd?: string | null;
  formulasMd?: string | null;
  examplesMd?: string | null;
  mastery?: string | null;
  startedAt?: string | null;
};

/** Divide Markdown em seções (título + blocos), agrupando blocos até ~900 caracteres. */
export function splitMarkdownSections(md: string): { heading?: string; text: string }[] {
  const blocks = md.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const out: { heading?: string; text: string }[] = [];
  let heading: string | undefined;
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push({ heading, text: buf.join("\n\n") });
    buf = [];
  };
  for (const block of blocks) {
    const h = block.match(/^#{1,6}\s+(.+)$/);
    if (h && !block.includes("\n")) {
      flush();
      heading = markdownToPlain(h[1]).trim();
      continue;
    }
    const size = buf.reduce((n, b) => n + b.length, 0);
    if (buf.length && size + block.length > MAX_PASSAGE_CHARS) flush();
    if (block.length > MAX_PASSAGE_CHARS * 2 && !/^\s*([-*]|\d+[.)])\s/.test(block) && !block.startsWith("|")) {
      // Parágrafo enorme (PDF colado): divide por frases aproximadas.
      const sentences = block.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u);
      let cur = "";
      for (const s of sentences) {
        if (cur && cur.length + s.length > MAX_PASSAGE_CHARS) {
          out.push({ heading, text: cur.trim() });
          cur = "";
        }
        cur += `${s} `;
      }
      if (cur.trim()) out.push({ heading, text: cur.trim() });
      continue;
    }
    buf.push(block);
  }
  flush();
  return out;
}

const FIELDS: [keyof ContentLike, PassageKind][] = [
  ["notesMd", "note"],
  ["summaryMd", "summary"],
  ["formulasMd", "formula"],
  ["examplesMd", "example"],
];

export function contentToPassages(
  content: ContentLike,
  meta: { subjectName?: string; unitName?: string },
): Passage[] {
  const studying =
    content.mastery === "studying" || content.mastery === "needs_review" || Boolean(content.startedAt);
  const out: Passage[] = [];
  for (const [field, kind] of FIELDS) {
    let md = "";
    try {
      md = richTextToMarkdown(content[field] as string | null | undefined);
    } catch {
      md = "";
    }
    if (!md.trim()) continue;
    splitMarkdownSections(md).forEach((sec, i) => {
      out.push({
        id: `${content.id}:${kind}:${i}`,
        kind,
        title: content.title,
        heading: sec.heading,
        markdown: sec.text,
        contentId: content.id,
        subjectId: content.subjectId ?? null,
        subjectName: meta.subjectName,
        unitId: content.unitId ?? null,
        unitName: meta.unitName,
        studying,
      });
    });
  }
  return out;
}

/** Trecho de PDF processado (texto corrido, sem Markdown). */
export function documentToPassage(seg: {
  id: string;
  libraryItemId: string;
  pageNumber: number;
  content: string;
  subjectId?: string | null;
  documentTitle?: string;
  subjectName?: string;
}): Passage {
  // Texto de PDF é dado não confiável: HTML/script embutido é convertido/descartado.
  let raw = seg.content;
  if (looksLikeHtml(raw)) {
    try {
      raw = markdownToPlain(htmlToMarkdown(raw, { mixed: true }));
    } catch {
      raw = raw.replace(/<[^>]*>/g, " ");
    }
  }
  const text = raw
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, "$1$2") // hifenização de fim de linha
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return {
    id: `doc:${seg.id}`,
    kind: "document",
    title: seg.documentTitle || "Documento",
    markdown: text,
    libraryItemId: seg.libraryItemId,
    page: seg.pageNumber,
    subjectId: seg.subjectId ?? null,
    subjectName: seg.subjectName,
  };
}

function tfOf(stems: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of stems) m.set(s, (m.get(s) ?? 0) + 1);
  return m;
}

export function indexPassage(p: Passage): IndexedPassage {
  const plain = markdownToPlain(p.markdown);
  const body = contentStems(plain);
  const titleText = [p.title, p.heading, p.unitName].filter(Boolean).join(" ");
  return {
    ...p,
    bodyTf: tfOf(body),
    bodyLength: Math.max(body.length, 1),
    titleTf: tfOf(contentStems(titleText)),
    foldedPlain: fold(plain),
  };
}
