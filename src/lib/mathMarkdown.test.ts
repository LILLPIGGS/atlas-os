/**
 * 0.5.3 — reconhecimento de fórmulas, cifrões de dinheiro e reparo de LaTeX corrompido.
 */
import { describe, expect, it } from "vitest";
import {
  hasMath,
  parseJsonWithLatex,
  prepareMarkdownMath,
  repairImportedLatex,
  repairJsonLatexEscapes,
  repairPayloadLatex,
  splitMath,
  undoDoubleEscape,
} from "./mathMarkdown";
import { ALL_SUBJECTS } from "@/test/mathFixtures";

const BS = "\\";
const maths = (s: string) =>
  splitMath(s).flatMap((seg) => (seg.kind === "math" ? [{ tex: seg.tex, display: seg.display }] : []));

describe("splitMath — delimitadores", () => {
  it("$…$ em linha e $$…$$ em bloco", () => {
    expect(maths(String.raw`Seja $x^2$ e $$\frac{a}{b}$$`)).toEqual([
      { tex: "x^2", display: false },
      { tex: String.raw`\frac{a}{b}`, display: true },
    ]);
  });

  it("delimitadores alternativos \\(…\\) e \\[…\\]", () => {
    expect(maths(String.raw`Em linha \(a^2 + b^2\) e bloco:` + "\n" + String.raw`\[ \int_0^1 x\,dx \]`)).toEqual([
      { tex: "a^2 + b^2", display: false },
      { tex: String.raw` \int_0^1 x\,dx `, display: true },
    ]);
  });

  it("\\[nota\\] no meio da frase continua colchete escapado", () => {
    expect(maths(String.raw`Veja a \[nota\] do autor.`)).toEqual([]);
  });

  it("todas as matérias de exemplo têm fórmulas reconhecidas", () => {
    for (const [name, md] of Object.entries(ALL_SUBJECTS)) {
      expect(maths(md).length, name).toBeGreaterThan(4);
    }
  });
});

describe("splitMath — cifrões que não são fórmula", () => {
  it.each([
    "O ingresso custa R$ 25,00 e a meia R$ 12,50.",
    "Paguei R$10 e depois R$20.",
    "Preço: US$5 ou US$ 7.",
    "Entre $5 e $10 por mês.",
    "Custa $ 5 e $ 7.",
    "Um cifrão solto: $",
  ])("%s", (text) => {
    expect(maths(text)).toEqual([]);
    // No Markdown preparado, cada cifrão literal sai escapado: o remark-math não abre fórmula.
    const prepared = prepareMarkdownMath(text);
    expect(prepared.replace(/\\\$/g, "")).not.toContain("$");
  });

  it("dinheiro e fórmula na mesma frase", () => {
    const text = String.raw`Com R$ 100,00 a taxa é $i = \frac{J}{C}$.`;
    expect(maths(text)).toEqual([{ tex: String.raw`i = \frac{J}{C}`, display: false }]);
    expect(prepareMarkdownMath(text)).toBe(String.raw`Com R\$ 100,00 a taxa é $i = \frac{J}{C}$.`);
  });

  it("\\$ já escapado pelo autor fica como está", () => {
    expect(prepareMarkdownMath(String.raw`Custa \$5 e $x$ vale 2`)).toBe(String.raw`Custa \$5 e $x$ vale 2`);
  });

  it("fórmula com espaços nas bordas só conta quando é claramente LaTeX", () => {
    expect(maths(String.raw`Assim $ \frac{1}{2} $ é metade.`)).toEqual([{ tex: String.raw` \frac{1}{2} `, display: false }]);
  });
});

describe("splitMath — código", () => {
  it("cifrões e barras dentro de blocos e trechos de código não são fórmula", () => {
    const md = "Template: `${total}` e `$x$`.\n\n```js\nconst s = `R$ ${v}` + \"$a$\";\n```\n\nE $y$.";
    expect(maths(md)).toEqual([{ tex: "y", display: false }]);
    const prepared = prepareMarkdownMath(md);
    expect(prepared).toContain("`${total}`");
    expect(prepared).toContain("const s = `R$ ${v}` + \"$a$\";");
  });

  it("bloco ~~~ também é protegido", () => {
    expect(maths("~~~\n$x$\n~~~")).toEqual([]);
  });
});

describe("prepareMarkdownMath", () => {
  it("\\(…\\) vira $…$ e \\[…\\] sozinho vira bloco", () => {
    expect(prepareMarkdownMath(String.raw`Seja \(x\).`)).toBe("Seja $x$.");
    expect(prepareMarkdownMath(String.raw`\[x^2\]`)).toBe("\n$$\nx^2\n$$\n");
  });

  it("$$…$$ numa linha só vira bloco centralizado", () => {
    expect(prepareMarkdownMath("Antes\n$$E = mc^2$$\nDepois")).toBe("Antes\n\n$$\nE = mc^2\n$$\n\nDepois");
  });

  it("bloco $$ de várias linhas dentro de lista mantém a indentação", () => {
    const md = "- item\n\n  $$\n  x^2\n  $$\n";
    expect(prepareMarkdownMath(md)).toBe(md);
  });

  it("texto sem cifrão nem barra sai idêntico (sem custo)", () => {
    const md = "## Título\n\nTexto **forte** e lista:\n\n- a\n- b";
    expect(prepareMarkdownMath(md)).toBe(md);
  });
});

describe("reparo de LaTeX corrompido por JSON com barra única", () => {
  it("\\frac, \\theta, \\beta, \\rightarrow, \\neq e \\to voltam ao normal", () => {
    // JSON escrito pela IA com barra única: escapes VÁLIDOS viram caracteres de controle.
    const json = '{"t": "$' + BS + 'frac{1}{2}$, $' + BS + 'theta$, $' + BS + 'beta$, $a ' + BS + 'rightarrow b$, $a ' + BS + 'neq b$, $x ' + BS + 'to 0$"}';
    const parsed = JSON.parse(json) as { t: string };
    expect(parsed.t).toMatch(/[\f\t\x08\r\n]/); // corrompido
    const fixed = repairPayloadLatex(parsed);
    expect(fixed.t).toBe(String.raw`$\frac{1}{2}$, $\theta$, $\beta$, $a \rightarrow b$, $a \neq b$, $x \to 0$`);
  });

  it("texto limpo (com quebras de linha, \\$ e código) sai idêntico", () => {
    const clean = "Linha 1\nLinha 2 com $x$\n\n```\n\tindentado\n```\nR$ 5 e \\$3";
    expect(repairImportedLatex(clean)).toBe(clean);
    for (const md of Object.values(ALL_SUBJECTS)) expect(repairImportedLatex(md)).toBe(md);
  });

  it("quebra de linha legítima fora de fórmula não vira comando", () => {
    const t = "Primeiro passo\neq. (1) e depois\nabla";
    expect(repairImportedLatex(t)).toBe(t);
  });

  it("escapes inválidos (\\lim, \\sqrt, \\alpha) tornam o JSON aceitável", () => {
    const json = '{"a": "$' + BS + 'lim_{x ' + BS + 'to 0}$ e $' + BS + 'sqrt{2}$ e $' + BS + 'alpha$ e $' + BS + 'underline{u}$", "n": "linha\\nquebra", "q": "aspas \\" ok"}';
    expect(() => JSON.parse(json)).toThrow();
    const { value, repaired } = parseJsonWithLatex(json);
    expect(repaired).toBe(true);
    const v = repairPayloadLatex(value as { a: string; n: string; q: string });
    expect(v.a).toBe(String.raw`$\lim_{x \to 0}$ e $\sqrt{2}$ e $\alpha$ e $\underline{u}$`);
    expect(v.n).toBe("linha\nquebra");
    expect(v.q).toBe('aspas " ok');
  });

  it("JSON válido não passa pelo reparo", () => {
    const json = JSON.stringify({ a: String.raw`$\frac{1}{2}$` });
    expect(parseJsonWithLatex(json)).toEqual({ value: { a: String.raw`$\frac{1}{2}$` }, repaired: false });
    expect(repairJsonLatexEscapes(json)).toBe(json);
  });
});

describe("escape duplo", () => {
  it("\\\\frac uniforme vira \\frac (e \\\\\\\\ vira \\\\)", () => {
    expect(undoDoubleEscape(String.raw`\\frac{1}{2} \\\\ \\sqrt{x}`)).toBe(String.raw`\frac{1}{2} \\ \sqrt{x}`);
  });

  it("quebras de linha legítimas de matriz não são tocadas", () => {
    const tex = String.raw`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`;
    expect(undoDoubleEscape(tex)).toBe(tex);
  });

  it("é aplicado na exibição", () => {
    expect(prepareMarkdownMath(String.raw`$\\frac{a}{b}$`)).toBe(String.raw`$\frac{a}{b}$`);
  });
});

describe("hasMath", () => {
  it("detecta fórmula e ignora dinheiro", () => {
    expect(hasMath("Seja $x$")).toBe(true);
    expect(hasMath("R$ 10,00")).toBe(false);
    expect(hasMath("sem nada")).toBe(false);
  });
});
