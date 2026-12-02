import { describe, expect, it } from "vitest";
import { ExpressionError, evaluateNode, parseSafe } from "./expression";
import { UnsupportedError, definiteIntegral, differentiate, integrate, summation } from "./symbolic";
import { exactness, formatNumber, parseNumber, texNumber } from "./number";
import { fromSI, toSI } from "./units";

const at = (expr: string, x: number) => evaluateNode(parseSafe(expr, ["x"]), { x });

describe("parser seguro (sem eval)", () => {
  it("aceita aritmética, funções conhecidas, pi/e e vírgula decimal", () => {
    expect(evaluateNode(parseSafe("2,5 * 4"))).toBe(10);
    expect(evaluateNode(parseSafe("log(8; 2)"))).toBeCloseTo(3);
    expect(evaluateNode(parseSafe("ln(e)"))).toBeCloseTo(1);
    expect(evaluateNode(parseSafe("√(16) + 2^3"))).toBe(12);
    expect(at("3x^2", 2)).toBe(12);
  });

  it.each([
    ["import(x; x)", /Função não suportada: import/],
    ["evaluate(\"1+1\")", /./],
    ["a = 2", /não é aceito/],
    ["f(x) = x", /não é aceito/],
    ["x.constructor", /não é aceito/],
    ["[1; 2]", /não é aceito/],
    ["system(1)", /Função não suportada/],
    ["2 > 1", /Operador não suportado|não é aceito/],
    ["y + 1", /Símbolo desconhecido "y"/],
    ["\"texto\"", /constantes|não é aceito/],
  ])("recusa %s", (expr, msg) => {
    expect(() => parseSafe(expr, ["x"])).toThrow(ExpressionError);
    expect(() => parseSafe(expr, ["x"])).toThrow(msg);
  });

  it("expressão vazia ou longa demais", () => {
    expect(() => parseSafe("  ")).toThrow(/Digite/);
    expect(() => parseSafe("1+".repeat(200) + "1")).toThrow(/longa demais/);
  });
});

describe("derivadas (simbólicas, exatas)", () => {
  it.each([
    ["x^3", "3 * x ^ 2"],
    ["sin(x)", "cos(x)"],
    ["exp(2x)", "2 * exp(2 x)"],
  ])("d/dx %s", (f, expected) => {
    const d = differentiate(f);
    for (const x of [-1.3, 0.4, 2.2]) {
      expect(evaluateNode(d.node, { x })).toBeCloseTo(at(expected.replace(/ x\)/, "*x)"), x), 9);
    }
  });

  it("segunda derivada", () => {
    const d = differentiate("x^4", "x", 2);
    expect(evaluateNode(d.node, { x: 2 })).toBe(48);
  });
});

describe("integrais indefinidas (regras + verificação por derivação)", () => {
  const check = (f: string) => {
    const r = integrate(f);
    // F' = f em vários pontos
    const dF = differentiate(r.text.replace(/ \+ C$/, ""));
    for (const x of [0.3, 1.1, 2.7]) expect(evaluateNode(dF.node, { x })).toBeCloseTo(at(f, x), 8);
    expect(r.tex).toMatch(/\+ C$/);
    return r;
  };

  it.each([
    "x^2", "3x^2 + 2x - 5", "7", "1/x", "x^(-3)", "sqrt(x)", "sin(x)", "cos(3x + 1)",
    "exp(2x)", "e^(3x)", "2^x", "1/(2x + 1)", "(2x + 1)^5", "(x + 1)*(x - 1)", "tan(x)", "ln(x)", "5/sqrt(x)",
  ])("∫ %s dx", (f) => {
    check(f);
  });

  it("registra as regras usadas", () => {
    expect(integrate("3x^2 + sin(x)").rules.join(" ")).toMatch(/Linearidade.*|potência/);
  });

  it.each(["x*sin(x)", "sin(x^2)", "1/(x^2 + 1)", "x^x"])("não suportada: %s (sem inventar)", (f) => {
    expect(() => integrate(f)).toThrow(UnsupportedError);
    expect(() => integrate(f)).toThrow(/não suportada/);
  });
});

describe("integrais definidas", () => {
  it("pela primitiva, com valor exato", () => {
    const r = definiteIntegral("x^2", 0, 3);
    expect(r.method).toBe("primitive");
    expect(r.value).toBeCloseTo(9, 10);
    expect(definiteIntegral("sin(x)", 0, Math.PI).value).toBeCloseTo(2, 10);
    expect(definiteIntegral("x^2", 3, 0).value).toBeCloseTo(-9, 10);
  });

  it("numérica quando não há primitiva, marcada como tal", () => {
    const r = definiteIntegral("exp(-x^2)", 0, 1);
    expect(r.method).toBe("numeric");
    expect(r.value).toBeCloseTo(0.746824132812427, 9);
  });

  it("intervalo com singularidade é recusado (integral imprópria)", () => {
    expect(() => definiteIntegral("1/x", -1, 1)).toThrow(/não está definida|não convergiu/);
  });
});

describe("somatório", () => {
  it("Σ k de 1 a 100 = 5050 (racional)", () => {
    expect(summation("k", 1, 100)).toEqual({ value: 5050, terms: 100, rational: true });
    expect(summation("1/k^2", 1, 1000).rational).toBe(true);
    expect(summation("sin(k)", 1, 3).rational).toBe(false);
  });

  it("limites inválidos", () => {
    expect(() => summation("k", 1.5, 3)).toThrow(/inteiros/);
    expect(() => summation("1/(k-2)", 1, 3)).toThrow(/indefinido/);
  });
});

describe("números e unidades", () => {
  it("lê números em pt-BR e recusa texto", () => {
    expect(parseNumber("2,5")).toBe(2.5);
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1e-3")).toBe(0.001);
    expect(parseNumber("−4")).toBe(-4);
    expect(parseNumber("2+2")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("")).toBeNull();
  });

  it("formata com vírgula e notação científica", () => {
    expect(formatNumber(0.1 + 0.2)).toBe("0,3");
    expect(formatNumber(1.5e-7)).toBe("1,5 × 10⁻⁷");
    expect(texNumber(2.5)).toBe("2{,}5");
  });

  it("exato × aproximado", () => {
    expect(exactness(0.1 + 0.2, true)).toEqual({ exact: true });
    expect(exactness(1 / 3, true)).toEqual({ exact: true, fraction: "1/3" });
    expect(exactness(Math.SQRT2, false).exact).toBe(false);
    expect(exactness(1 / 3, false).exact).toBe(false);
  });

  it("conversões ida e volta, inclusive temperatura", () => {
    expect(toSI(25, "temperature", "°C")).toBeCloseTo(298.15);
    expect(fromSI(298.15, "temperature", "°C")).toBeCloseTo(25);
    expect(toSI(2, "resistance", "kΩ")).toBe(2000);
    expect(fromSI(3.6e6, "energy", "kWh")).toBe(1);
  });
});
