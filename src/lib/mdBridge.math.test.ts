/**
 * 0.5.3 — fórmulas no editor de anotações (TipTap). Antes o Markdown importado ia direto para o
 * `marked`: `$…$` aparecia cru, `\,` virava `,`, `\(` virava `(` e `x_1 … y_1` virava itálico.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Mathematics from "@tiptap/extension-mathematics";
import { DoubtMark } from "@/components/editor/DoubtMark";
import { htmlToMd, mdToEditorHtml } from "./mdBridge";
import { richTextToMarkdown } from "./richText";
import { ALL_SUBJECTS, CALCULO_I } from "@/test/mathFixtures";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function open(stored: string) {
  editor = new Editor({
    extensions: [StarterKit, Mathematics.configure({ katexOptions: { throwOnError: false } }), DoubtMark],
    content: mdToEditorHtml(stored),
  });
  return editor;
}

function latexNodes(ed: Editor) {
  const out: { type: string; latex: string }[] = [];
  ed.state.doc.descendants((n) => {
    if (n.type.name === "inlineMath" || n.type.name === "blockMath") out.push({ type: n.type.name, latex: n.attrs.latex });
  });
  return out;
}

describe("Markdown importado → editor", () => {
  it("fórmulas viram nós de fórmula com o LaTeX original intacto", () => {
    const md = String.raw`A área é $A = \pi r^2$ e o trabalho é

$$
W = \int_a^b F(x)\,dx
$$

Também \(x_1 + y_1\) e \[\frac{a}{b}\]`;
    const ed = open(md);
    expect(latexNodes(ed)).toEqual([
      { type: "inlineMath", latex: String.raw`A = \pi r^2` },
      { type: "blockMath", latex: String.raw`W = \int_a^b F(x)\,dx` },
      { type: "inlineMath", latex: "x_1 + y_1" },
      { type: "inlineMath", latex: String.raw`\frac{a}{b}` },
    ]);
    // Nada de delimitador nem itálico indevido no texto do editor.
    expect(ed.getText()).not.toContain("$");
    expect(ed.getHTML()).not.toContain("<em>");
  });

  it("dinheiro e código ficam como texto", () => {
    const ed = open("Custa R$ 25,00 e R$ 12,50.\n\n```\nconst x = `$${a}`;\n```");
    expect(latexNodes(ed)).toEqual([]);
    expect(ed.getText()).toContain("Custa R$ 25,00 e R$ 12,50.");
    expect(ed.getText()).toContain("const x = `$${a}`;");
  });

  it("as quatro matérias abrem sem LaTeX cru no texto", () => {
    for (const [name, md] of Object.entries(ALL_SUBJECTS)) {
      const ed = open(md);
      const text = ed.getText();
      expect(text, name).not.toMatch(/\\(frac|lim|int|begin|sqrt)\b/);
      expect(latexNodes(ed).length, name).toBeGreaterThan(4);
      ed.destroy();
      editor = null;
    }
  });
});

describe("persistência (fechar e reabrir)", () => {
  it("o banco guarda só o LaTeX original (data-latex), nunca o HTML do KaTeX", () => {
    const ed = open(CALCULO_I);
    const saved = ed.getHTML();
    expect(saved).toContain('data-type="inline-math"');
    expect(saved).toContain('data-type="block-math"');
    expect(saved).not.toContain("katex");
    expect(saved).toContain(String.raw`data-latex="\int_a^b f(x)\,dx = F(b) - F(a)"`);
  });

  it("reabrir o HTML salvo dá exatamente o mesmo documento", () => {
    const first = open(CALCULO_I);
    const saved = first.getHTML();
    const before = latexNodes(first);
    first.destroy();
    const again = open(saved);
    expect(latexNodes(again)).toEqual(before);
    expect(again.getHTML()).toBe(saved);
    expect(mdToEditorHtml(saved)).toBe(saved); // nada a migrar: caminho rápido
  });

  it("IATLAS, comparação e exportação leem as fórmulas salvas como $…$", () => {
    const ed = open(String.raw`Seja $x^2$ e

$$
\frac{a}{b}
$$`);
    const md = richTextToMarkdown(ed.getHTML());
    expect(md).toContain("$x^2$");
    expect(md).toContain(String.raw`$$` + "\n" + String.raw`\frac{a}{b}` + "\n$$");
    expect(htmlToMd(ed.getHTML())).toBe(md);
  });
});

describe("anotações antigas (HTML já salvo)", () => {
  it("$…$ que ficou como texto vira fórmula ao abrir, sem perder negrito nem dúvidas", () => {
    const old =
      '<p>Antes $\\frac{1}{2}$ e <strong>importante</strong> <mark data-doubt-id="d1">dúvida $x^2$</mark></p><p>$$<br>\\sum_{i=1}^n i<br>$$</p>';
    const ed = open(old);
    expect(latexNodes(ed)).toEqual([
      { type: "inlineMath", latex: String.raw`\frac{1}{2}` },
      { type: "inlineMath", latex: "x^2" },
      { type: "blockMath", latex: String.raw`\sum_{i=1}^n i` },
    ]);
    expect(ed.getHTML()).toContain("<strong>importante</strong>");
    expect(ed.getHTML()).toContain('data-doubt-id="d1"');
  });

  it("Markdown acrescentado ao HTML por uma importação (modo acrescentar) é convertido", () => {
    const mixed = "<p>Minha anotação.</p>\n\n---\n\n## Complemento\n\nA derivada de $x^3$ é $3x^2$.";
    const ed = open(mixed);
    expect(ed.getHTML()).toContain("<h2>Complemento</h2>");
    expect(latexNodes(ed).map((n) => n.latex)).toEqual(["x^3", "3x^2"]);
    expect(ed.getText()).not.toContain("##");
  });

  it("HTML sem fórmulas não é tocado", () => {
    const html = '<p>Texto <strong>simples</strong> com R$ 10,00.</p><ul><li><p>item</p></li></ul>';
    expect(mdToEditorHtml(html)).toBe(html);
  });

  it("fórmulas já salvas como nó não são duplicadas", () => {
    const html = '<p>Seja <span data-type="inline-math" data-latex="x^2"></span> e $y$.</p>';
    const ed = open(html);
    expect(latexNodes(ed).map((n) => n.latex)).toEqual(["x^2", "y"]);
  });
});

describe("LaTeX inválido no editor", () => {
  it("não derruba o editor", () => {
    const ed = open(String.raw`Quebrada: $\frac{1}{$ e boa: $x^2$`);
    expect(ed.getText()).toContain("Quebrada");
    expect(latexNodes(ed).some((n) => n.latex === "x^2")).toBe(true);
  });
});
