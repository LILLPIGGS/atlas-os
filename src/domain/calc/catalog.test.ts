import { describe, expect, it } from "vitest";
import { CALCULATORS, calculatorById, searchCalculators } from "./catalog";
import { FORMULA_CALCS } from "./catalog/formulas";
import { molarMass } from "./catalog/chemistry";
import { siUnitId, solveFormula } from "./formula";
import { summation } from "./symbolic";
import type { CalcResult, CustomCalc, FormulaCalc } from "./types";

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const siUnits = (def: FormulaCalc) => Object.fromEntries(def.vars.map((v) => [v.id, siUnitId(v.quantity)]));
const asText = (x: number) => String(x);

function okValue(r: CalcResult): string {
  if (!r.ok) throw new Error(r.error);
  return r.lines[0].value;
}

/** Lê o valor mostrado ("≈ 1,5 × 10⁻³") de volta para número. */
function shown(r: CalcResult): number {
  const sup: Record<string, string> = { "⁻": "-", "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  // ATL-052: frações exatas aparecem como "p/q ≈ decimal"; o decimal é a parte depois do "≈".
  const t = okValue(r).split("≈").pop()!.replace("−", "-").trim().replace(",", ".");
  const m = /^(-?[\d.]+)(?:\s*×\s*10([⁻⁰-⁹¹²³]+))?$/.exec(t);
  if (!m) throw new Error(`valor inesperado: ${t}`);
  const exp = m[2] ? Number([...m[2]].map((c) => sup[c]).join("")) : 0;
  return Number(m[1]) * 10 ** exp;
}

function custom(id: string): CustomCalc {
  const c = calculatorById(id);
  if (!c || c.kind !== "custom") throw new Error(id);
  return c;
}

function run(id: string, values: Record<string, string>, units: Record<string, string> = {}): CalcResult {
  const c = custom(id);
  const defaults = Object.fromEntries(c.fields.filter((f) => f.default !== undefined).map((f) => [f.id, f.default!]));
  return c.compute({ values: { ...defaults, ...values }, units });
}

const referenceFormulas: [string, string, Record<string, string>, number][] = [
  ["ohm", "I", { V: "12", R: "2000" }, 0.006],
  ["power-vi", "P", { V: "230", I: "2" }, 460],
  ["power-ri2", "P", { R: "5", I: "3" }, 45],
  ["power-v2r", "P", { V: "12", R: "8" }, 18],
  ["energy", "E", { P: "25", t: "120" }, 3000],
  ["voltage-divider", "Vout", { Vin: "12", R1: "300", R2: "100" }, 3],
  ["current-divider", "I1", { IT: "2", R1: "300", R2: "100" }, 0.5],
  ["rc-tau", "tau", { R: "10000", C: "0.000001" }, 0.01],
  ["rc-cutoff", "fc", { R: "1000", C: "0.000001" }, 159.1549431],
  ["freq-period", "f", { T: "0.02" }, 50],
  ["duty-cycle", "D", { T: "0.02", ton: "0.005" }, 25],
  ["peak-rms", "Vrms", { Vp: "170" }, 120.2081528],
  ["avg-speed", "vm", { ds: "150", dt: "30" }, 5],
  ["acceleration", "a", { dv: "-12", dt: "4" }, -3],
  ["mu", "s", { s0: "20", vel: "-2", t: "6" }, 8],
  ["muv-v", "vel", { v0: "2", a: "3", t: "4" }, 14],
  ["muv-s", "s", { s0: "1", v0: "2", a: "3", t: "4" }, 33],
  ["torricelli", "vel", { v0: "0", a: "2", ds: "9" }, 6],
  ["newton2", "F", { m: "2", a: "-3" }, -6],
  ["work", "W", { F: "20", d: "3", th: "1.047197551196598" }, 30],
  ["kinetic", "Ec", { m: "2", vel: "3" }, 9],
  ["potential", "Ep", { m: "2", g: "9.8", h: "5" }, 98],
  ["mech-power", "P", { W: "600", dt: "30" }, 20],
  ["pressure", "p", { F: "120", A: "0.03" }, 4000],
  ["density", "rho", { m: "3", V: "0.0015" }, 2000],
  ["thin-lens", "pp", { p: "0.3", f: "0.1" }, 0.15],
  ["refraction-index", "n", { vel: "149896229" }, 2],
  ["snell", "t2", { n1: "1", n2: "1.5", t1: "0.523598775598299" }, 0.3398369095],
  ["wave", "vel", { lambda: "0.5", f: "680" }, 340],
  ["moles", "n", { m: "0.03603", M: "0.018015" }, 2],
  ["mass-conc", "C", { m: "0.02", V: "0.002" }, 10],
  ["molarity", "Cm", { n: "0.2", V: "0.0005" }, 400],
  ["dilution", "C2", { C1: "2000", V1: "0.0001", V2: "0.001" }, 200],
  ["ideal-gas", "p", { n: "1", T: "300", V: "0.025" }, 99773.5514],
];

describe("referências numéricas independentes", () => {
  it("exercita cada calculadora de fórmula do catálogo", () => {
    expect(referenceFormulas.map(([id]) => id).sort()).toEqual(FORMULA_CALCS.map(({ id }) => id).sort());
  });

  it.each(referenceFormulas)("%s: calcula %s a partir de valores de referência", (id, unknown, values, expected) => {
    const def = FORMULA_CALCS.find((formula) => formula.id === id)!;
    const units = siUnits(def);
    const result = solveFormula(def, { unknown, values, units, outUnit: units[unknown] });
    expect(shown(result) / expected).toBeCloseTo(1, 5);
    expect(result.ok && result.steps.some((step) => step.includes("Substituindo"))).toBe(true);
  });

  it("limita somatórios a índices representáveis e recusa uma soma infinita", () => {
    expect(() => summation("k", 1, -9007199254740992)).toThrow(/inteiros seguros/);
    expect(() => summation("1e308", 1, 2)).toThrow(/finito|limite/i);
    expect(summation("1", Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER).value).toBe(1);
  });

  it.each(["5", "H2·0H2O", "Ca()2", "H9007199254740992", "(H9007199254740991)2"])(
    "recusa a fórmula química inválida ou numericamente imprecisa %s",
    (formula) => {
      expect(run("molar-mass", { f: formula }).ok).toBe(false);
    },
  );
});

describe("catálogo de cálculos", () => {
  it("tem ids únicos, categorias e fórmulas para todas as calculadoras", () => {
    const ids = CALCULATORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(CALCULATORS.length).toBeGreaterThanOrEqual(50);
    for (const c of CALCULATORS) {
      expect(c.categories.length, c.id).toBeGreaterThan(0);
      expect(c.name.trim(), c.id).not.toBe("");
      expect(c.description.trim(), c.id).not.toBe("");
      if (c.kind === "formula") {
        expect(Object.keys(c.solvers).length, c.id).toBeGreaterThanOrEqual(2);
        for (const k of Object.keys(c.solvers)) expect(c.vars.some((v) => v.id === k), `${c.id}.${k}`).toBe(true);
      }
    }
  });

  it("cobre as seis categorias", () => {
    for (const cat of ["matematica", "eletronica", "eletricidade", "fisica", "quimica", "conversoes"] as const) {
      expect(CALCULATORS.some((c) => c.categories.includes(cat)), cat).toBe(true);
    }
  });

  // Ida e volta: calcula uma incógnita e, com o resultado, recupera cada uma das outras.
  it.each(FORMULA_CALCS.map((c) => [c.id, c] as const))("%s: todas as incógnitas são consistentes entre si", (_, def) => {
    const rand = seeded(def.id.length * 7919 + def.id.charCodeAt(0));
    const unknowns = Object.keys(def.solvers);
    const [first, ...others] = unknowns;
    const base: Record<string, number> = {};
    for (const v of def.vars) {
      if (v.id === first) continue;
      const lo = v.quantity === "temperature" ? 250 : 0.3;
      const hi = v.quantity === "temperature" ? 400 : 0.9;
      base[v.id] = lo + (hi - lo) * rand();
    }
    // Ângulos de refração: garante sen θ₂ < 1 com n₁ < n₂.
    if (def.id === "snell") Object.assign(base, { n1: 1, n2: 1.5, t1: 0.5 });
    if (def.id === "duty-cycle") Object.assign(base, { ton: 0.25, T: 1 });
    const units = siUnits(def);
    const values = Object.fromEntries(Object.entries(base).map(([k, x]) => [k, asText(x)]));
    const r1 = solveFormula(def, { values, units, unknown: first, outUnit: units[first] });
    expect(r1.ok, r1.ok ? "" : r1.error).toBe(true);
    const firstValue = def.solvers[first].compute(base);
    expect(shown(r1) / firstValue).toBeCloseTo(1, 4);
    for (const x of others) {
      const vals = { ...values, [first]: asText(firstValue) };
      delete vals[x];
      const r = solveFormula(def, { values: vals, units, unknown: x, outUnit: units[x] });
      expect(r.ok, `${def.id}.${x}: ${r.ok ? "" : r.error}`).toBe(true);
      const back = def.solvers[x].compute({ ...base, [first]: firstValue });
      expect(back / base[x], `${def.id}.${x}`).toBeCloseTo(1, 6);
      expect(shown(r) / base[x], `${def.id}.${x} mostrado`).toBeCloseTo(1, 4);
    }
  });

  it("Lei de Ohm com unidades: 12 V e 2 kΩ dão 6 mA, com substituição e passos", () => {
    const ohm = calculatorById("ohm") as FormulaCalc;
    const r = solveFormula(ohm, { values: { V: "12", R: "2" }, units: { V: "V", R: "kΩ" }, unknown: "I", outUnit: "mA" });
    if (!r.ok) throw new Error(r.error);
    expect(r.lines[0]).toMatchObject({ value: "6", unit: "mA" });
    expect(r.exact).toBe(true);
    expect(r.steps.join("\n")).toContain("Convertendo para o SI");
    expect(r.steps.join("\n")).toContain("Substituindo");
  });

  it("recusa entradas inválidas com mensagem clara (sem exceção)", () => {
    const ohm = calculatorById("ohm") as FormulaCalc;
    const empty = solveFormula(ohm, { values: { V: "12" }, units: {}, unknown: "I" });
    expect(empty).toMatchObject({ ok: false });
    const text = solveFormula(ohm, { values: { V: "abc", R: "2" }, units: {}, unknown: "I" });
    expect(text.ok ? "" : text.error).toMatch(/não é um número/);
    const zero = solveFormula(ohm, { values: { V: "12", I: "0" }, units: {}, unknown: "R" });
    expect(zero.ok ? "" : zero.error).toMatch(/zero/);
    const gas = calculatorById("ideal-gas") as FormulaCalc;
    const cold = solveFormula(gas, { values: { P: "1", V: "1", n: "1", T: "-300" }, units: { T: "°C" }, unknown: "P" });
    expect(cold.ok).toBe(false);
  });

  it("busca por nome, grandeza e fórmula, sem acento", () => {
    expect(searchCalculators("ohm")[0].id).toBe("ohm");
    expect(searchCalculators("V = R I").map((c) => c.id)).toContain("ohm");
    expect(searchCalculators("resistencia").map((c) => c.id)).toEqual(expect.arrayContaining(["ohm", "resistors"]));
    expect(searchCalculators("integral").map((c) => c.id)).toEqual(expect.arrayContaining(["integral-indef", "integral-def"]));
    expect(searchCalculators("massa molar")[0].id).toBe("molar-mass");
    expect(searchCalculators("pH").map((c) => c.id)).toContain("ph");
    expect(searchCalculators("xyzzy")).toEqual([]);
    expect(searchCalculators("", "quimica").every((c) => c.categories.includes("quimica"))).toBe(true);
  });
});

describe("calculadoras próprias", () => {
  it("integral indefinida e definida", () => {
    const r = run("integral-indef", { f: "3x^2 + 2x" });
    expect(r.ok && r.lines[0].value.replace(/\s/g, "")).toContain("x^3");
    const d = run("integral-def", { f: "x^2", a: "0", b: "3" });
    expect(d.ok && d.exact).toBe(true);
    expect(shown(d)).toBeCloseTo(9, 9);
    const sinPi = run("integral-def", { f: "sin(x)", a: "0", b: "pi" });
    expect(shown(sinPi)).toBeCloseTo(2, 8);
    const numeric = run("integral-def", { f: "exp(-x^2)", a: "0", b: "1" });
    expect(numeric.ok && numeric.exact).toBe(false);
    expect(shown(numeric)).toBeCloseTo(0.746824132812427, 8);
    expect(run("integral-indef", { f: "x * exp(x^2) * ln(x)" }).ok).toBe(false);
  });

  it("derivada com valor no ponto e somatório", () => {
    const r = run("derivative", { f: "x^3", p: "2" });
    if (!r.ok) throw new Error(r.error);
    expect(r.lines[1].value).toBe("12");
    const s = run("summation", { f: "k^2", m: "1", n: "10" });
    expect(s.ok && s.lines[0].value).toBe("385");
    expect(run("summation", { f: "k", m: "1", n: "1e9" }).ok).toBe(false);
  });

  it("porcentagem, potência, logaritmo e trigonometria", () => {
    expect(okValue(run("percent", { mode: "of", p: "15", y: "200" }))).toBe("30");
    expect(okValue(run("percent", { mode: "change", a: "80", b: "100" }))).toBe("25");
    const down = run("percent", { mode: "change", a: "100", b: "80" });
    expect(down.ok && down.lines[0]).toMatchObject({ label: "Redução", value: "20" });
    expect(okValue(run("percent", { mode: "apply", p: "-10", y: "50" }))).toBe("45");
    expect(okValue(run("power-root", { mode: "root", x: "-27", n: "3" }))).toBe("−3");
    expect(run("power-root", { mode: "root", x: "-4", n: "2" }).ok).toBe(false);
    expect(okValue(run("logarithm", { x: "1000", base: "10" }))).toBe("3");
    expect(run("logarithm", { x: "0" }).ok).toBe(false);
    expect(okValue(run("trig", { fn: "sin", x: "30", unit: "deg" }))).toBe("0,5");
    const tan90 = run("trig", { fn: "tan", x: "90", unit: "deg" });
    expect(tan90.ok ? "" : tan90.error).toMatch(/indefinida/);
    expect(run("trig", { fn: "asin", x: "2" }).ok).toBe(false);
  });

  it("distância e áreas", () => {
    expect(okValue(run("distance", { x1: "0", y1: "0", x2: "3", y2: "4" }))).toBe("5");
    expect(okValue(run("areas", { shape: "trap", v1: "6", v2: "4", v3: "2" }))).toBe("10");
    const circle = run("areas", { shape: "circle", v1: "1" });
    expect(circle.ok && circle.exact).toBe(false);
    expect(shown(circle)).toBeCloseTo(Math.PI, 4);
    expect(run("areas", { shape: "rect", v1: "-1", v2: "2" }).ok).toBe(false);
  });

  it("resistores, capacitores e código de cores", () => {
    expect(okValue(run("resistors", { mode: "series", vals: "100; 220; 470" }, { vals: "Ω" }))).toBe("790");
    expect(okValue(run("resistors", { mode: "parallel", vals: "100; 100" }, { vals: "Ω" }))).toBe("50");
    expect(okValue(run("capacitors", { mode: "parallel", vals: "10; 22" }, { vals: "µF" }))).toBe("32");
    expect(okValue(run("capacitors", { mode: "series", vals: "10; 10" }, { vals: "µF" }))).toBe("5");
    expect(run("resistors", { vals: "100" }).ok).toBe(false);
    const cc = run("color-code", { bands: "4", c1: "amarelo", c2: "violeta", mult: "vermelho", tol: "ouro" });
    expect(okValue(cc)).toBe("4,7 kΩ");
  });

  it("kWh, potência CA, massa molar e pH", () => {
    const k = run("kwh-cost", { P: "1000", h: "2", d: "30", tar: "0,8" }, { P: "W" });
    if (!k.ok) throw new Error(k.error);
    expect(k.lines[0].value).toBe("60");
    expect(k.lines[1].value).toBe("R$ 48,00");
    expect(run("kwh-cost", { P: "100", h: "25", d: "1" }).ok).toBe(false);
    const ac = run("ac-power", { V: "220", I: "5", fp: "0,8" });
    expect(ac.ok && ac.lines[0].value).toBe("880");
    expect(run("ac-power", { fp: "1,2" }).ok).toBe(false);
    expect(molarMass("H2O").total).toBeCloseTo(18.015, 3);
    expect(molarMass("Ca(OH)2").total).toBeCloseTo(74.092, 2);
    expect(molarMass("CuSO4·5H2O").total).toBeCloseTo(249.68, 1);
    expect(run("molar-mass", { f: "Xx2" }).ok).toBe(false);
    expect(run("molar-mass", { f: "Ca(OH2" }).ok).toBe(false);
    const ph = run("ph", { from: "H", x: "1e-3" });
    expect(ph.ok && ph.lines[0].value).toBe("3");
    expect(ph.ok && ph.lines[4].value).toBe("ácida");
    expect(run("ph", { from: "H", x: "0" }).ok).toBe(false);
  });

  it("conversões de unidades e prefixos SI", () => {
    expect(okValue(run("unit-convert", { cat: "length", x: "1", from: "km", to: "m" }))).toBe("1000");
    expect(okValue(run("unit-convert", { cat: "temperature", x: "100", from: "C", to: "F" }))).toBe("212");
    expect(run("unit-convert", { cat: "temperature", x: "-300", from: "C", to: "K" }).ok).toBe(false);
    expect(okValue(run("unit-convert", { cat: "resistance", x: "4,7", from: "kohm", to: "ohm" }))).toBe("4700");
    expect(okValue(run("si-prefix", { x: "4,7", from: "k", to: "-" }))).toBe("4700");
    expect(okValue(run("si-prefix", { x: "1", from: "-", to: "m" }))).toBe("1000");
  });

  it("nunca avalia código arbitrário", () => {
    const r = run("derivative", { f: "import(x; x)" });
    expect(r.ok).toBe(false);
    const r2 = run("integral-indef", { f: "constructor.constructor('return 1')()" });
    expect(r2.ok).toBe(false);
  });
});
