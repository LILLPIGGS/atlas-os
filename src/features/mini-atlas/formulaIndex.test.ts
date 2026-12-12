/** Mini Atlas — índice de fórmulas: LaTeX dos nós do editor, busca sem acento, filtro por disciplina. */
import { describe, expect, it } from "vitest";
import { buildFormulaIndex, filterFormulas, firstLatex, splitBlocks } from "./formulaIndex";

const contents = [
  {
    id: "c1",
    title: "Função afim",
    subjectId: "calc",
    unitId: "u1",
    formulasMd: '<p>Função afim: <span data-type="inline-math" data-latex="f(x) = ax + b"></span></p><div data-type="block-math" data-latex="\\Delta = b^2 - 4ac"></div>',
    notesMd: "<p>Texto sem fórmula.</p><p>Definição: <span data-type=\"inline-math\" data-latex=\"D(f)\"></span> é o domínio.</p>",
  },
  { id: "c2", title: "Cinemática", subjectId: "fis", unitId: null, formulasMd: "<p>Velocidade média: $v = \\frac{\\Delta s}{\\Delta t}$</p>" },
];

describe("formulaIndex", () => {
  it("extrai fórmulas da seção Fórmulas e só blocos com fórmula das outras seções", () => {
    const idx = buildFormulaIndex(contents);
    const latex = idx.map((e) => e.latex);
    expect(latex).toContain("f(x) = ax + b");
    expect(latex).toContain("\\Delta = b^2 - 4ac");
    expect(latex).toContain("D(f)");
    expect(idx.some((e) => e.md.includes("Texto sem fórmula"))).toBe(false);
    // Nada de HTML do editor no que é mostrado/copiado.
    expect(idx.every((e) => !e.md.includes("data-latex"))).toBe(true);
  });

  it("busca por nome, palavra-chave sem acento, conteúdo e disciplina", () => {
    const idx = buildFormulaIndex(contents);
    const names = { calc: "Pré-Cálculo", fis: "Física", u1: "Funções" };
    expect(filterFormulas(idx, "funcao afim", { names }).length).toBeGreaterThan(0);
    expect(filterFormulas(idx, "velocidade", { names }).map((e) => e.contentId)).toEqual(["c2"]);
    expect(filterFormulas(idx, "fisica", { names }).map((e) => e.contentId)).toEqual(["c2"]);
    expect(filterFormulas(idx, "funcoes", { names }).every((e) => e.contentId === "c1")).toBe(true);
    expect(filterFormulas(idx, "", { subjectId: "fis", names })).toHaveLength(1);
  });

  it("utilitários", () => {
    expect(firstLatex("a $$x^2$$ b")).toBe("x^2");
    expect(firstLatex("custa R\\$ 5")).toBeNull();
    expect(splitBlocks("- a\n- b\n\npar")).toEqual(["a", "b", "par"]);
  });
});
