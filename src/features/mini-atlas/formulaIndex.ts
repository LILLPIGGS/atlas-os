/**
 * Mini Atlas — índice de fórmulas a partir dos conteúdos (sem banco próprio: lê os mesmos conteúdos).
 * Fórmulas são guardadas no editor como `data-latex`; `htmlToMd` as devolve como `$…$`/`$$…$$`,
 * que o renderizador do Atlas (KaTeX) mostra corretamente.
 */
import { htmlToMd } from "@/lib/mdBridge";

export type FormulaEntry = {
  key: string;
  contentId: string;
  contentTitle: string;
  subjectId: string;
  unitId: string | null;
  section: "formulas" | "notes" | "summary" | "examples";
  /** Markdown do bloco (com `$…$`). */
  md: string;
  /** LaTeX da primeira fórmula do bloco (para copiar), se houver. */
  latex: string | null;
};

type ContentLike = {
  id: string;
  title: string;
  subjectId: string;
  unitId?: string | null;
  formulasMd?: string | null;
  notesMd?: string | null;
  summaryMd?: string | null;
  examplesMd?: string | null;
};

export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function firstLatex(md: string): string | null {
  const block = md.match(/\$\$([\s\S]+?)\$\$/);
  if (block) return block[1].trim();
  const inline = md.match(/(^|[^\\$])\$([^$\n]+?)\$/);
  return inline ? inline[2].trim() : null;
}

/** Quebra o Markdown em blocos (parágrafos, itens de lista, blocos $$ … $$). */
export function splitBlocks(md: string): string[] {
  const out: string[] = [];
  const parts = md.replace(/\r\n/g, "\n").split(/\n{2,}/);
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    const lines = p.split("\n");
    if (lines.length > 1 && lines.every((l) => /^\s*([-*+]|\d+[.)])\s+/.test(l))) {
      for (const l of lines) out.push(l.replace(/^\s*([-*+]|\d+[.)])\s+/, "").trim());
    } else {
      out.push(p);
    }
  }
  return out.filter(Boolean);
}

export function buildFormulaIndex(contents: ContentLike[]): FormulaEntry[] {
  const out: FormulaEntry[] = [];
  for (const c of contents) {
    const sections: [FormulaEntry["section"], string | null | undefined, boolean][] = [
      ["formulas", c.formulasMd, false],
      ["notes", c.notesMd, true],
      ["summary", c.summaryMd, true],
      ["examples", c.examplesMd, true],
    ];
    for (const [section, raw, onlyMath] of sections) {
      if (!raw?.trim()) continue;
      let md: string;
      try {
        md = htmlToMd(raw);
      } catch {
        md = raw;
      }
      splitBlocks(md).forEach((block, i) => {
        const latex = firstLatex(block);
        // Fora da seção Fórmulas, só entram blocos com fórmula (definições escritas em LaTeX).
        if (onlyMath && !latex) return;
        if (!onlyMath && block.replace(/[#>*_`\s-]/g, "").length === 0) return;
        out.push({
          key: `${c.id}:${section}:${i}`,
          contentId: c.id,
          contentTitle: c.title,
          subjectId: c.subjectId,
          unitId: c.unitId ?? null,
          section,
          md: block,
          latex,
        });
      });
    }
  }
  return out;
}

export function filterFormulas(
  list: FormulaEntry[],
  q: string,
  opts: { subjectId?: string | null; names?: Record<string, string> } = {},
): FormulaEntry[] {
  const terms = fold(q).split(/\s+/).filter(Boolean);
  return list.filter((e) => {
    if (opts.subjectId && e.subjectId !== opts.subjectId) return false;
    if (!terms.length) return true;
    const hay = fold(
      `${e.md} ${e.latex ?? ""} ${e.contentTitle} ${opts.names?.[e.subjectId] ?? ""} ${e.unitId ? opts.names?.[e.unitId] ?? "" : ""}`,
    );
    return terms.every((t) => hay.includes(t));
  });
}
