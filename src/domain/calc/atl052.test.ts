/**
 * ATL-052 — precisão (exato × aproximado) e limites computacionais da ferramenta Cálculos.
 * Valores de referência independentes do motor (contas feitas à mão ou com constantes conhecidas).
 */
import { describe, expect, it } from "vitest";
import { asFraction, displayValue, exactness, texValue } from "./number";
import { LIMITS, UnsupportedError, definiteIntegral, differentiate, summation } from "./symbolic";
import { ExpressionError } from "./expression";
import { calculatorById } from "./catalog";
import { solveFormula } from "./formula";
import type { CustomCalc, FormulaCalc } from "./types";

const ohm = calculatorById("ohm") as FormulaCalc;
function current(V: string, R: string) {
  const r = solveFormula(ohm, {
    unknown: "I",
    values: { V, R },
    units: { V: "V", R: "Ω" },
    outUnit: "A",
  });
  if (!r.ok) throw new Error(r.error);
  return r;
}
const run = (id: string, values: Record<string, string>) => {
  const c = calculatorById(id) as CustomCalc;
  const r = c.compute({ values, units: {} });
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("ATL-052 — exato × aproximado", () => {
  it("dígitos reais além de 12 algarismos não são tratados como ruído", () => {
    expect(exactness(1234567.1234567, true).exact).toBe(false);
    expect(exactness(0.1 + 0.2, true)).toEqual({ exact: true }); // ruído de ponto flutuante continua aceito
  });

  it("fração só quando a diferença é ruído (0,333333333334 não é 1/3)", () => {
    expect(asFraction(0.333333333334)).toBeNull();
    expect(asFraction(1 / 3)).toEqual({ n: 1, d: 3 });
    expect(exactness(0.333333333334, true).exact).toBe(false);
  });

  it("resultado exato nunca aparece arredondado", () => {
    const r = current("1234,5678", "1");
    expect(r.exact).toBe(true);
    expect(r.lines[0].value).toBe("1234,5678"); // antes: "1234,57" marcado como Exato
  });

  it("preserva os 16 dígitos de um inteiro seguro e não declara inteiro inseguro exato", () => {
    for (const value of [1234567890123456, 1234567890000001]) {
      const printed = displayValue(value, exactness(value, true));
      const [mantissa, power] = printed.replace(",", ".").split(" × 10");
      expect(power).toBe("¹⁵");
      expect(Number(`${mantissa}e15`)).toBe(value);
      expect(texValue(value, exactness(value, true))).toBe(`= ${mantissa.replace(".", "{,}")} \\times 10^{15}`);
    }
    expect(exactness(Number.MAX_SAFE_INTEGER + 1, true).exact).toBe(false);
  });

  it("fração exata aparece como fração e o decimal leva ≈", () => {
    const r = current("1", "3");
    expect(r.exact).toBe(true);
    expect(r.lines[0].value).toBe("1/3 ≈ 0,333333"); // antes: "0,333333" sem ≈
    expect(r.steps.at(-1)).toMatch(/\\frac\{1\}\{3\} \\approx/);
  });

  it("aproximado sempre com ≈, inclusive no passo final", () => {
    const r = run("logarithm", { x: "2", base: "10" });
    expect(r.exact).toBe(false);
    expect(r.lines[0].value).toBe("≈ 0,30103");
    expect(r.steps.at(-1)).toMatch(/\\approx 0\{,\}30102999\d*/);
    expect(r.steps.at(-1)).not.toMatch(/= 0\{,\}30103\$/);
  });

  it("exato inteiro continua simples (6 mA)", () => {
    const r = solveFormula(ohm, { unknown: "I", values: { V: "12", R: "2" }, units: { V: "V", R: "kΩ" }, outUnit: "mA" });
    expect(r.ok && r.lines[0].value).toBe("6");
  });

  it("displayValue: exato completo, fração e aproximado", () => {
    expect(displayValue(2.5, { exact: true })).toBe("2,5");
    expect(displayValue(-0.75, { exact: true, fraction: "-3/4" })).toBe("−3/4 ≈ −0,75");
    expect(displayValue(Math.SQRT2, { exact: false })).toBe("≈ 1,41421");
  });
});

describe("ATL-052 — limites computacionais", () => {
  it("integração numérica com orçamento global: oscilação forte é recusada rápido e com mensagem", () => {
    const t0 = performance.now();
    expect(() => definiteIntegral("sin(100*x)*exp(-x/50)", 0, 100)).toThrow(UnsupportedError);
    expect(() => definiteIntegral("sin(100*x)*exp(-x/50)", 0, 100)).toThrow(/limite de .* avaliações/);
    expect(performance.now() - t0).toBeLessThan(5000); // antes: ~7,5 s por chamada, sem limite
  });

  it("integral numérica comum continua dentro do orçamento (∫₀¹ e^(−x²) dx = 0,746824132812427)", () => {
    const r = definiteIntegral("exp(-x^2)", 0, 1);
    expect(r.method).toBe("numeric");
    expect(Math.abs(r.value - 0.746824132812427)).toBeLessThan(1e-9);
  });

  it("somatório pesado é recusado antes de travar, com o máximo de termos para a expressão", () => {
    const heavy = Array.from({ length: 12 }, (_, i) => `sin(k+${i})*sqrt(k+${i})`).join("+");
    const t0 = performance.now();
    expect(() => summation(heavy, 1, 1_000_000)).toThrow(ExpressionError);
    expect(() => summation(heavy, 1, 1_000_000)).toThrow(/use no máximo/);
    expect(performance.now() - t0).toBeLessThan(1000); // antes: ~9,5 s
    // Expressão simples continua aceitando 10⁶ termos: Σk = n(n+1)/2.
    expect(summation("k", 1, 1_000_000).value).toBe(500000500000);
  });

  it("derivada de expressão grande não trava: simplificação parcial ou recusa clara", () => {
    const long = Array.from({ length: 14 }, (_, i) => `sin(x+${i})*cos(x^2)`).join("+");
    const t0 = performance.now();
    let outcome: string;
    try {
      const d = differentiate(long, "x", 3);
      outcome = d.simplified ? "completa" : "parcial";
      // Confere numericamente a 3ª derivada contra diferenças finitas da 2ª.
      const d2 = differentiate(long, "x", 2).node.compile();
      const h = 1e-4;
      const x = 0.7;
      const fd = (d2.evaluate({ x: x + h }) - d2.evaluate({ x: x - h })) / (2 * h);
      expect(Math.abs(d.node.compile().evaluate({ x }) - fd)).toBeLessThan(1e-3 * Math.max(1, Math.abs(fd)));
    } catch (e) {
      expect(e).toBeInstanceOf(UnsupportedError);
      outcome = "recusada";
    }
    expect(["parcial", "recusada"]).toContain(outcome);
    expect(performance.now() - t0).toBeLessThan(5000); // antes: ~33 s
  });

  it("derivadas usuais continuam simplificadas", () => {
    const d = differentiate("x^3*exp(x)", "x", 1);
    expect(d.simplified).toBe(true);
    const f = d.node.compile();
    // d/dx x³eˣ = (3x² + x³)eˣ; em x = 1: 4e.
    expect(Math.abs(f.evaluate({ x: 1 }) - 4 * Math.E)).toBeLessThan(1e-12);
  });

  it("limites documentados", () => {
    expect(LIMITS.integrandEvaluations).toBeGreaterThan(10_000);
    expect(LIMITS.summationWork).toBeGreaterThanOrEqual(1_000_000);
  });
});
