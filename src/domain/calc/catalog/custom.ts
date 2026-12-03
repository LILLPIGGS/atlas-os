/** Calculadoras com entrada própria (matemática simbólica, listas, tabelas, conversões). */
import { CATEGORY_LABELS, UNITS, convert, type UnitCategory } from "@/domain/unitConversions";
import { evaluateNode, parseSafe } from "../expression";
import { guard, list, num } from "../formula";
import { displayValue, exactness, formatNumber, parseNumber, texNumber, texValue } from "../number";
import { definiteIntegral, differentiate, integrate, summation } from "../symbolic";
import { fromSI, texUnit } from "../units";
import { InputError, type CalcResult, type CustomCalc, type CustomInput, type ResultLine } from "../types";
import { ATOMIC_MASS, molarMass } from "./chemistry";

/** ATL-052: o valor mostrado e o passo final usam a mesma classificação (nunca "=" para arredondado). */
const fmt = (x: number, rational: boolean) => {
  const e = exactness(x, rational);
  return { text: displayValue(x, e), exact: e.exact, fraction: e.fraction, tex: texValue(x, e, 10) };
};

function ok(lines: ResultLine[], exact: boolean | null, steps: string[], extra: Partial<Extract<CalcResult, { ok: true }>> = {}): CalcResult {
  return { ok: true, lines, exact, steps, ...extra };
}

/** Número digitado ou expressão constante (ex.: "pi/2", "sqrt(2)"). */
function numOrExpr(input: CustomInput, id: string, label: string): number {
  const raw = (input.values[id] ?? "").trim();
  if (!raw) throw new InputError(`Informe ${label}.`);
  const n = parseNumber(raw);
  if (n !== null) return n;
  const v = evaluateNode(parseSafe(raw));
  if (!Number.isFinite(v)) throw new InputError(`${label} não é um número finito.`);
  return v;
}

const VAR_OPTIONS = ["x", "t", "u", "y"].map((v) => ({ value: v, label: v }));

// ---- Matemática ---------------------------------------------------------------------------

const integralIndef: CustomCalc = {
  kind: "custom", id: "integral-indef", categories: ["matematica"], name: "Integral indefinida",
  description: "Primitiva por regras conhecidas (potência, exponencial, trigonométricas, substituição linear).",
  formula: "\\int f(x)\\,dx = F(x) + C", keywords: ["integral", "primitiva", "antiderivada", "∫"],
  fields: [
    { id: "f", label: "f(x)", type: "expr", placeholder: "3x^2 + sin(2x)", default: "3x^2 + 2x" },
    { id: "v", label: "Variável", type: "select", options: VAR_OPTIONS, default: "x" },
  ],
  conditions: ["Motor por regras: produtos que exigem integração por partes, frações parciais e substituições não lineares não são suportados.", "Toda primitiva é conferida derivando o resultado."],
  compute: (inp) => guard(() => {
    const v = inp.values.v || "x";
    const r = integrate(inp.values.f ?? "", v);
    const f = parseSafe(inp.values.f ?? "", [v]);
    return ok(
      [{ label: "Primitiva", value: r.text, tex: r.tex }],
      true,
      [
        `Integrando: $\\int ${f.toTex()}\\,d${v}$`,
        ...r.rules.map((x) => `Regra: ${x}`),
        `Resultado: $${r.tex}$`,
        `Verificação: derivando o resultado volta-se a $${f.toTex()}$ ✓`,
      ],
      { exactNote: "Resultado simbólico (exato)." },
    );
  }),
};

const integralDef: CustomCalc = {
  kind: "custom", id: "integral-def", categories: ["matematica"], name: "Integral definida",
  description: "Área com sinal sob f(x) entre a e b. Exata pela primitiva quando possível; senão, numérica.",
  formula: "\\int_a^b f(x)\\,dx = F(b) - F(a)", keywords: ["integral definida", "área", "Simpson", "∫"],
  fields: [
    { id: "f", label: "f(x)", type: "expr", placeholder: "x^2", default: "x^2" },
    { id: "v", label: "Variável", type: "select", options: VAR_OPTIONS, default: "x" },
    { id: "a", label: "Limite inferior a", type: "expr", default: "0", help: "Aceita pi, sqrt(2)…" },
    { id: "b", label: "Limite superior b", type: "expr", default: "3" },
  ],
  conditions: ["Função contínua no intervalo; integrais impróprias não são suportadas."],
  compute: (inp) => guard(() => {
    const v = inp.values.v || "x";
    const a = numOrExpr(inp, "a", "o limite inferior");
    const b = numOrExpr(inp, "b", "o limite superior");
    const r = definiteIntegral(inp.values.f ?? "", a, b, v);
    const f = parseSafe(inp.values.f ?? "", [v]);
    const shown =
      r.method === "primitive"
        ? fmt(r.value, true)
        : { text: `≈ ${formatNumber(r.value, 9)}`, exact: false, fraction: undefined, tex: `\\approx ${texNumber(r.value, 9)}` };
    const steps = [`Integral: $\\int_{${texNumber(a)}}^{${texNumber(b)}} ${f.toTex()}\\,d${v}$`];
    if (r.method === "primitive") {
      steps.push(...r.rules.map((x) => `Regra: ${x}`));
      steps.push(`Primitiva: $F(${v}) = ${r.primitiveTex}$`);
      steps.push(`Teorema Fundamental do Cálculo: $F(${texNumber(b)}) - F(${texNumber(a)}) ${shown.tex}$`);
    } else {
      steps.push("Não há primitiva por regras conhecidas: integração numérica por Simpson adaptativo (tolerância 10⁻¹⁰).");
    }
    return ok([{ label: "Valor", value: shown.text }], shown.exact, steps, {
      exactNote: r.method === "primitive" ? (shown.fraction ? `Forma exata: ${shown.fraction}` : "Calculada pela primitiva.") : "Aproximação numérica.",
    });
  }),
};

const derivative: CustomCalc = {
  kind: "custom", id: "derivative", categories: ["matematica"], name: "Derivada",
  description: "Derivada simbólica de ordem 1 a 5, com valor num ponto opcional.",
  formula: "\\frac{d^n}{dx^n} f(x)", keywords: ["derivada", "diferencial", "taxa de variação", "f'"],
  fields: [
    { id: "f", label: "f(x)", type: "expr", placeholder: "x^3 * exp(x)", default: "x^3 + sin(x)" },
    { id: "v", label: "Variável", type: "select", options: VAR_OPTIONS, default: "x" },
    { id: "n", label: "Ordem", type: "select", options: ["1", "2", "3", "4", "5"].map((x) => ({ value: x, label: x })), default: "1" },
    { id: "p", label: "Avaliar no ponto (opcional)", type: "expr", placeholder: "ex.: 2", optional: true },
  ],
  compute: (inp) => guard(() => {
    const v = inp.values.v || "x";
    const n = Number(inp.values.n || "1");
    const d = differentiate(inp.values.f ?? "", v, n);
    const f = parseSafe(inp.values.f ?? "", [v]);
    const lines: ResultLine[] = [{ label: n === 1 ? "Derivada" : `Derivada de ordem ${n}`, value: d.text, tex: d.tex }];
    const steps = [`Derivando $${f.toTex()}$ em relação a $${v}$${n > 1 ? ` (${n} vezes)` : ""}.`, d.simplified
        ? `Resultado simplificado: $${d.tex}$`
        : `Resultado (simplificação parcial, porque a expressão é grande): $${d.tex}$`];
    let exact: boolean | null = true;
    if ((inp.values.p ?? "").trim()) {
      const x0 = numOrExpr(inp, "p", "o ponto");
      const val = evaluateNode(d.node, { [v]: x0 });
      if (!Number.isFinite(val)) throw new InputError("A derivada não está definida nesse ponto.");
      const shown = fmt(val, false);
      exact = shown.exact;
      lines.push({ label: `Valor em ${v} = ${formatNumber(x0)}`, value: shown.text });
      steps.push(`Substituindo $${v} = ${texNumber(x0)}$: $f^{(${n})} ${shown.tex}$`);
    }
    return ok(lines, exact, steps);
  }),
};

const sum: CustomCalc = {
  kind: "custom", id: "summation", categories: ["matematica"], name: "Somatório",
  description: "Soma de uma expressão em k para k de m até n.",
  formula: "\\sum_{k=m}^{n} f(k)", keywords: ["somatório", "soma", "série", "Σ", "sigma"],
  fields: [
    { id: "f", label: "f(k)", type: "expr", placeholder: "k^2", default: "k^2" },
    { id: "m", label: "De k =", type: "number", default: "1" },
    { id: "n", label: "Até k =", type: "number", default: "10" },
  ],
  compute: (inp) => guard(() => {
    const m = num(inp, "m", "o início");
    const n = num(inp, "n", "o fim");
    const r = summation(inp.values.f ?? "", m, n, "k");
    const shown = fmt(r.value, r.rational);
    const f = parseSafe(inp.values.f ?? "", ["k"]);
    return ok([{ label: "Soma", value: shown.text }, { label: "Termos", value: String(r.terms) }], shown.exact, [
      `$\\sum_{k=${m}}^{${n}} ${f.toTex()}$`,
      `Somando ${r.terms} termo(s): ${r.terms <= 6 ? `$${Array.from({ length: r.terms }, (_, i) => texNumber(evaluateNode(f, { k: m + i }))).join(" + ")}$` : "termo a termo"}`,
      `Resultado: $S ${shown.tex}$`,
    ], { exactNote: shown.fraction ? `Forma exata: ${shown.fraction}` : undefined });
  }),
};

const percent: CustomCalc = {
  kind: "custom", id: "percent", categories: ["matematica"], name: "Porcentagem",
  description: "Parte, proporção, variação percentual e acréscimo/desconto.",
  formula: "p\\% \\text{ de } y = \\frac{p}{100} \\cdot y", keywords: ["porcentagem", "percentual", "desconto", "aumento", "variação", "%"],
  fields: [
    {
      id: "mode", label: "Cálculo", type: "select", default: "of",
      options: [
        { value: "of", label: "p% de y" }, { value: "ratio", label: "x é quantos % de y" },
        { value: "change", label: "variação de a para b" }, { value: "apply", label: "acréscimo/desconto de p% sobre y" },
      ],
    },
    { id: "p", label: "p (%)", type: "number", visible: (v) => v.mode === "of" || v.mode === "apply", help: "Desconto: use valor negativo." },
    { id: "x", label: "x", type: "number", visible: (v) => v.mode === "ratio" },
    { id: "y", label: "y", type: "number", visible: (v) => v.mode !== "change" },
    { id: "a", label: "a (valor inicial)", type: "number", visible: (v) => v.mode === "change" },
    { id: "b", label: "b (valor final)", type: "number", visible: (v) => v.mode === "change" },
  ],
  compute: (inp) => guard(() => {
    const mode = inp.values.mode || "of";
    if (mode === "of") {
      const p = num(inp, "p", "p"); const y = num(inp, "y", "y");
      const r = (p / 100) * y; const s = fmt(r, true);
      return ok([{ label: `${formatNumber(p)}% de ${formatNumber(y)}`, value: s.text }], s.exact, [`$\\frac{${texNumber(p)}}{100} \\cdot ${texNumber(y)} ${s.tex}$`]);
    }
    if (mode === "ratio") {
      const x = num(inp, "x", "x"); const y = num(inp, "y", "y", { constraint: "nonzero" });
      const r = (x / y) * 100; const s = fmt(r, true);
      return ok([{ label: "Proporção", value: s.text, unit: "%" }], s.exact, [`$\\frac{${texNumber(x)}}{${texNumber(y)}} \\cdot 100 ${s.tex}\\%$`]);
    }
    if (mode === "change") {
      const a = num(inp, "a", "a", { constraint: "nonzero" }); const b = num(inp, "b", "b");
      const r = ((b - a) / Math.abs(a)) * 100; const s = fmt(r, true);
      return ok([{ label: r >= 0 ? "Aumento" : "Redução", value: s.text.replace(/[-−]/, ""), unit: "%" }], s.exact, [`$\\frac{${texNumber(b)} - ${texNumber(a)}}{|${texNumber(a)}|} \\cdot 100 ${s.tex}\\%$`]);
    }
    const p = num(inp, "p", "p"); const y = num(inp, "y", "y");
    const r = y * (1 + p / 100); const s = fmt(r, true);
    return ok([{ label: "Valor final", value: s.text }, { label: p >= 0 ? "Acréscimo" : "Desconto", value: formatNumber(Math.abs(r - y)) }], s.exact, [`$${texNumber(y)} \\cdot \\left(1 + \\frac{${texNumber(p)}}{100}\\right) ${s.tex}$`]);
  }),
};

const powerRoot: CustomCalc = {
  kind: "custom", id: "power-root", categories: ["matematica"], name: "Potência e raiz",
  description: "xⁿ e raiz n-ésima (raízes reais).",
  formula: "x^n \\quad \\sqrt[n]{x}", keywords: ["potência", "raiz", "expoente", "radiciação", "√"],
  fields: [
    { id: "mode", label: "Cálculo", type: "select", default: "pow", options: [{ value: "pow", label: "Potência xⁿ" }, { value: "root", label: "Raiz n-ésima" }] },
    { id: "x", label: "x (base ou radicando)", type: "number", default: "2" },
    { id: "n", label: "n (expoente ou índice)", type: "number", default: "10" },
  ],
  compute: (inp) => guard(() => {
    const x = num(inp, "x", "x"); const n = num(inp, "n", "n");
    if (inp.values.mode === "root") {
      if (n === 0) throw new InputError("O índice da raiz não pode ser zero.");
      if (x < 0 && !(Number.isInteger(n) && Math.abs(n) % 2 === 1)) throw new InputError("Não há raiz real de número negativo com índice par (ou não inteiro).");
      const r = x < 0 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n);
      const s = fmt(r, false);
      return ok([{ label: "Raiz", value: s.text }], s.exact, [`$\\sqrt[${texNumber(n)}]{${texNumber(x)}} ${s.tex}$`]);
    }
    if (x === 0 && n < 0) throw new InputError("Zero elevado a expoente negativo não está definido.");
    if (x < 0 && !Number.isInteger(n)) throw new InputError("Base negativa com expoente não inteiro não tem resultado real.");
    const r = Math.pow(x, n);
    if (!Number.isFinite(r)) throw new InputError("Resultado grande demais para ser representado.");
    const s = fmt(r, Number.isInteger(n));
    return ok([{ label: "Potência", value: s.text }], s.exact, [`$${texNumber(x)}^{${texNumber(n)}} ${s.tex}$`], { exactNote: s.fraction ? `Forma exata: ${s.fraction}` : undefined });
  }),
};

const logarithm: CustomCalc = {
  kind: "custom", id: "logarithm", categories: ["matematica"], name: "Logaritmo",
  description: "Logaritmo decimal, natural, binário ou em qualquer base.",
  formula: "\\log_b x = \\frac{\\ln x}{\\ln b}", keywords: ["logaritmo", "log", "ln", "natural", "base"],
  fields: [
    { id: "x", label: "x", type: "number", default: "1000" },
    { id: "base", label: "Base", type: "select", default: "10", options: [{ value: "10", label: "10" }, { value: "e", label: "e (natural)" }, { value: "2", label: "2" }, { value: "other", label: "outra" }] },
    { id: "b", label: "Base b", type: "number", visible: (v) => v.base === "other" },
  ],
  compute: (inp) => guard(() => {
    const x = num(inp, "x", "x", { constraint: "positive" });
    const b = inp.values.base === "e" ? Math.E : inp.values.base === "other" ? num(inp, "b", "a base", { constraint: "positive" }) : Number(inp.values.base || "10");
    if (b === 1) throw new InputError("A base não pode ser 1.");
    const r = Math.log(x) / Math.log(b);
    const s = fmt(r, false);
    const bt = inp.values.base === "e" ? "\\ln" : `\\log_{${texNumber(b)}}`;
    return ok([{ label: "Logaritmo", value: s.text }], s.exact, [`$${bt} ${texNumber(x)} = \\frac{\\ln ${texNumber(x)}}{\\ln ${texNumber(b)}} ${s.tex}$`]);
  }),
};

const TRIG = ["sin", "cos", "tan", "asin", "acos", "atan"] as const;
const TRIG_LABEL: Record<string, string> = { sin: "seno", cos: "cosseno", tan: "tangente", asin: "arco seno", acos: "arco cosseno", atan: "arco tangente" };

const trig: CustomCalc = {
  kind: "custom", id: "trig", categories: ["matematica"], name: "Trigonometria",
  description: "Seno, cosseno, tangente e inversas, em graus ou radianos.",
  formula: "\\sin\\theta,\\ \\cos\\theta,\\ \\tan\\theta", keywords: ["seno", "cosseno", "tangente", "trigonometria", "ângulo", "arco"],
  fields: [
    { id: "fn", label: "Função", type: "select", default: "sin", options: TRIG.map((f) => ({ value: f, label: TRIG_LABEL[f] })) },
    { id: "x", label: "Valor", type: "expr", default: "30", help: "Ângulo (funções diretas) ou razão (inversas). Aceita pi/6." },
    { id: "unit", label: "Ângulos em", type: "select", default: "deg", options: [{ value: "deg", label: "graus" }, { value: "rad", label: "radianos" }] },
  ],
  compute: (inp) => guard(() => {
    const fn = (inp.values.fn || "sin") as (typeof TRIG)[number];
    const x = numOrExpr(inp, "x", "o valor");
    const deg = inp.values.unit !== "rad";
    const u = deg ? "°" : " rad";
    if (fn.startsWith("a")) {
      if ((fn === "asin" || fn === "acos") && Math.abs(x) > 1) throw new InputError("Para arco seno/cosseno o valor deve estar entre −1 e 1.");
      const rad = fn === "asin" ? Math.asin(x) : fn === "acos" ? Math.acos(x) : Math.atan(x);
      const out = deg ? (rad * 180) / Math.PI : rad;
      const s = fmt(out, false);
      return ok([{ label: TRIG_LABEL[fn], value: s.text, unit: u.trim() }], s.exact, [`$\\${fn === "asin" ? "arcsin" : fn === "acos" ? "arccos" : "arctan"}(${texNumber(x)}) ${s.tex}${deg ? "^{\\circ}" : "\\,\\mathrm{rad}"}$`], { warnings: ["Valor principal da função inversa."] });
    }
    const rad = deg ? (x * Math.PI) / 180 : x;
    if (fn === "tan" && Math.abs(Math.cos(rad)) < 1e-12) throw new InputError("Tangente indefinida (cos θ = 0, ex.: 90°).");
    const r = fn === "sin" ? Math.sin(rad) : fn === "cos" ? Math.cos(rad) : Math.tan(rad);
    const s = fmt(r, false);
    return ok([{ label: `${TRIG_LABEL[fn]}(${formatNumber(x)}${u})`, value: s.text }], s.exact, [
      ...(deg ? [`Convertendo: $${texNumber(x)}^{\\circ} ${texValue(rad, exactness(rad, false), 10)}\\,\\mathrm{rad}$`] : []),
      `$\\${fn}(${texNumber(rad, 10)}) ${s.tex}$`,
    ]);
  }),
};

const distance: CustomCalc = {
  kind: "custom", id: "distance", categories: ["matematica"], name: "Distância entre dois pontos",
  description: "Distância, ponto médio e inclinação no plano cartesiano.",
  formula: "d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}", keywords: ["distância", "pontos", "plano cartesiano", "ponto médio", "inclinação"],
  fields: [
    { id: "x1", label: "x₁", type: "number", default: "0" }, { id: "y1", label: "y₁", type: "number", default: "0" },
    { id: "x2", label: "x₂", type: "number", default: "3" }, { id: "y2", label: "y₂", type: "number", default: "4" },
  ],
  compute: (inp) => guard(() => {
    const x1 = num(inp, "x1", "x₁"), y1 = num(inp, "y1", "y₁"), x2 = num(inp, "x2", "x₂"), y2 = num(inp, "y2", "y₂");
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    const s = fmt(d, false);
    const lines: ResultLine[] = [
      { label: "Distância", value: s.text },
      { label: "Ponto médio", value: `(${formatNumber((x1 + x2) / 2)}; ${formatNumber((y1 + y2) / 2)})` },
      { label: "Inclinação", value: dx === 0 ? "reta vertical (indefinida)" : formatNumber(dy / dx) },
    ];
    return ok(lines, s.exact, [`$d = \\sqrt{(${texNumber(x2)} - ${texNumber(x1)})^2 + (${texNumber(y2)} - ${texNumber(y1)})^2} = \\sqrt{${texNumber(dx * dx + dy * dy)}} ${s.tex}$`]);
  }),
};

const SHAPES: Record<string, { label: string; fields: [string, string][]; area: (v: number[]) => number; tex: string; irrational?: boolean }> = {
  rect: { label: "retângulo", fields: [["b", "base"], ["h", "altura"]], area: ([b, h]) => b * h, tex: "A = b \\cdot h" },
  tri: { label: "triângulo", fields: [["b", "base"], ["h", "altura"]], area: ([b, h]) => (b * h) / 2, tex: "A = \\frac{b \\cdot h}{2}" },
  circle: { label: "círculo", fields: [["r", "raio"]], area: ([r]) => Math.PI * r * r, tex: "A = \\pi r^2", irrational: true },
  trap: { label: "trapézio", fields: [["B", "base maior"], ["b", "base menor"], ["h", "altura"]], area: ([B, b, h]) => ((B + b) * h) / 2, tex: "A = \\frac{(B + b) \\cdot h}{2}" },
  rhombus: { label: "losango", fields: [["D", "diagonal maior"], ["d", "diagonal menor"]], area: ([D, d]) => (D * d) / 2, tex: "A = \\frac{D \\cdot d}{2}" },
  para: { label: "paralelogramo", fields: [["b", "base"], ["h", "altura"]], area: ([b, h]) => b * h, tex: "A = b \\cdot h" },
};

const areas: CustomCalc = {
  kind: "custom", id: "areas", categories: ["matematica"], name: "Áreas de figuras planas",
  description: "Retângulo, triângulo, círculo, trapézio, losango e paralelogramo.",
  keywords: ["área", "figura plana", "geometria", "círculo", "triângulo", "trapézio"],
  fields: [
    { id: "shape", label: "Figura", type: "select", default: "rect", options: Object.entries(SHAPES).map(([value, s]) => ({ value, label: s.label })) },
    { id: "v1", label: "Medida 1", type: "number", quantity: "length", dynamicLabel: (v) => areaFieldLabel(v.shape || "rect", 0) },
    { id: "v2", label: "Medida 2", type: "number", quantity: "length", visible: (v) => (SHAPES[v.shape || "rect"]?.fields.length ?? 0) >= 2, dynamicLabel: (v) => areaFieldLabel(v.shape || "rect", 1) },
    { id: "v3", label: "Medida 3", type: "number", quantity: "length", visible: (v) => (SHAPES[v.shape || "rect"]?.fields.length ?? 0) >= 3, dynamicLabel: (v) => areaFieldLabel(v.shape || "rect", 2) },
    { id: "out", label: "Resultado em", type: "select", default: "m²", options: ["m²", "cm²", "mm²", "km²"].map((x) => ({ value: x, label: x })) },
  ],
  compute: (inp) => guard(() => {
    const shape = SHAPES[inp.values.shape || "rect"];
    const vals = shape.fields.map(([, label], i) => num(inp, `v${i + 1}`, label, { quantity: "length", constraint: "positive" }));
    const a = shape.area(vals);
    const out = fromSI(a, "area", inp.values.out || "m²");
    const s = fmt(out, !shape.irrational);
    return ok([{ label: `Área do ${shape.label}`, value: s.text, unit: inp.values.out || "m²" }], s.exact, [
      `$${shape.tex}$`,
      `Medidas no SI: ${shape.fields.map(([sym], i) => `$${sym} = ${texNumber(vals[i])}\\,\\mathrm{m}$`).join(", ")}`,
      `$A ${texValue(a, exactness(a, !shape.irrational), 10)}\\,\\mathrm{m^2}${(inp.values.out || "m²") !== "m²" ? ` ${s.tex}${texUnit(inp.values.out || "m²")}` : ""}$`,
    ]);
  }),
};

/** Rótulos dos campos de área mudam conforme a figura. */
function areaFieldLabel(shape: string, index: number): string | undefined {
  return SHAPES[shape]?.fields[index]?.[1];
}

// ---- Eletrônica -----------------------------------------------------------------------------

function seriesParallel(id: string, name: string, quantity: "resistance" | "capacitance", unitsLabel: string, symbol: string): CustomCalc {
  const isCap = quantity === "capacitance";
  return {
    kind: "custom", id, categories: ["eletronica"], name,
    description: isCap ? "Capacitores: em paralelo somam; em série somam os inversos." : "Resistores: em série somam; em paralelo somam os inversos.",
    formula: isCap ? "C_{par} = \\sum C_i \\quad \\frac{1}{C_{série}} = \\sum \\frac{1}{C_i}" : "R_{série} = \\sum R_i \\quad \\frac{1}{R_{par}} = \\sum \\frac{1}{R_i}",
    keywords: [isCap ? "capacitores" : "resistores", "série", "paralelo", "equivalente", unitsLabel],
    fields: [
      { id: "mode", label: "Associação", type: "select", default: "series", options: [{ value: "series", label: "série" }, { value: "parallel", label: "paralelo" }] },
      { id: "vals", label: "Valores", type: "list", quantity, placeholder: isCap ? "10; 22; 47" : "100; 220; 470", help: "Separe por ponto e vírgula." },
    ],
    compute: (inp) => guard(() => {
      const vals = list(inp, "vals", isCap ? "capacitância" : "resistência", quantity);
      const unit = inp.units.vals || (isCap ? "µF" : "Ω");
      const sumDirect = (inp.values.mode === "series") !== isCap;
      const eq = sumDirect ? vals.reduce((s, x) => s + x, 0) : 1 / vals.reduce((s, x) => s + 1 / x, 0);
      const out = fromSI(eq, quantity, unit);
      const s = fmt(out, true);
      const shown = vals.map((x) => texNumber(fromSI(x, quantity, unit)));
      const step = sumDirect
        ? `$${symbol}_{eq} = ${shown.join(" + ")} ${s.tex}${texUnit(unit)}$`
        : `$\\frac{1}{${symbol}_{eq}} = ${shown.map((x) => `\\frac{1}{${x}}`).join(" + ")} \\Rightarrow ${symbol}_{eq} ${s.tex}${texUnit(unit)}$`;
      return ok([{ label: `${symbol} equivalente`, value: s.text, unit }], s.exact, [step], { exactNote: s.fraction ? `Forma exata: ${s.fraction} ${unit}` : undefined });
    }),
  };
}

const COLORS = ["preto", "marrom", "vermelho", "laranja", "amarelo", "verde", "azul", "violeta", "cinza", "branco"];
const MULT: Record<string, number> = { ...Object.fromEntries(COLORS.map((c, i) => [c, 10 ** i])), ouro: 0.1, prata: 0.01 };
const TOL: Record<string, number> = { marrom: 1, vermelho: 2, verde: 0.5, azul: 0.25, violeta: 0.1, cinza: 0.05, ouro: 5, prata: 10, nenhuma: 20 };
const colorOpts = COLORS.map((c) => ({ value: c, label: c }));

const colorCode: CustomCalc = {
  kind: "custom", id: "color-code", categories: ["eletronica"], name: "Código de cores de resistores",
  description: "Valor nominal e tolerância a partir das faixas (4 ou 5 faixas).",
  formula: "R = (\\text{dígitos}) \\times \\text{multiplicador}", keywords: ["código de cores", "faixas", "resistor", "tolerância"],
  fields: [
    { id: "bands", label: "Faixas", type: "select", default: "4", options: [{ value: "4", label: "4 faixas" }, { value: "5", label: "5 faixas" }] },
    { id: "c1", label: "1ª faixa", type: "select", default: "marrom", options: colorOpts.filter((c) => c.value !== "preto") },
    { id: "c2", label: "2ª faixa", type: "select", default: "preto", options: colorOpts },
    { id: "c3", label: "3ª faixa", type: "select", default: "preto", options: colorOpts, visible: (v) => v.bands === "5" },
    { id: "mult", label: "Multiplicador", type: "select", default: "vermelho", options: Object.keys(MULT).map((c) => ({ value: c, label: `${c} (×${formatNumber(MULT[c])})` })) },
    { id: "tol", label: "Tolerância", type: "select", default: "ouro", options: Object.keys(TOL).map((c) => ({ value: c, label: `${c} (±${formatNumber(TOL[c])}%)` })) },
  ],
  compute: (inp) => guard(() => {
    const digits = [inp.values.c1 || "marrom", inp.values.c2 || "preto", ...(inp.values.bands === "5" ? [inp.values.c3 || "preto"] : [])].map((c) => COLORS.indexOf(c));
    if (digits.some((d) => d < 0)) throw new InputError("Cor de faixa inválida.");
    const base = Number(digits.join(""));
    const mult = MULT[inp.values.mult || "vermelho"];
    const tol = TOL[inp.values.tol || "ouro"];
    const r = base * mult;
    const pretty = r >= 1e6 ? `${formatNumber(r / 1e6)} MΩ` : r >= 1e3 ? `${formatNumber(r / 1e3)} kΩ` : `${formatNumber(r)} Ω`;
    return ok(
      [
        { label: "Resistência nominal", value: pretty },
        { label: "Tolerância", value: `±${formatNumber(tol)}%` },
        { label: "Faixa real", value: `${formatNumber(r * (1 - tol / 100))} Ω a ${formatNumber(r * (1 + tol / 100))} Ω` },
      ],
      true,
      [`Dígitos: ${digits.join(" ")} → ${base}`, `Multiplicador ×${formatNumber(mult)} → $${texNumber(r)}\\,\\Omega$`, `Tolerância ±${formatNumber(tol)}%`],
    );
  }),
};

// ---- Eletricidade ---------------------------------------------------------------------------

const kwhCost: CustomCalc = {
  kind: "custom", id: "kwh-cost", categories: ["eletricidade"], name: "Consumo em kWh e custo",
  description: "Energia consumida por um aparelho e o valor na conta de luz.",
  formula: "E = \\frac{P \\cdot h \\cdot d}{1000}\\ \\mathrm{kWh}", keywords: ["kWh", "consumo", "conta de luz", "tarifa", "custo"],
  fields: [
    { id: "P", label: "Potência do aparelho", type: "number", quantity: "power", default: "1000" },
    { id: "h", label: "Horas de uso por dia", type: "number", default: "2" },
    { id: "d", label: "Dias", type: "number", default: "30" },
    { id: "tar", label: "Tarifa (R$/kWh, opcional)", type: "number", placeholder: "0,80", optional: true },
  ],
  conditions: ["Potência nominal constante; tarifa sem impostos e bandeiras, a não ser que já estejam incluídos."],
  compute: (inp) => guard(() => {
    const P = num(inp, "P", "a potência", { quantity: "power", constraint: "nonnegative" });
    const h = num(inp, "h", "as horas por dia", { constraint: "nonnegative" });
    if (h > 24) throw new InputError("Um dia tem no máximo 24 horas.");
    const d = num(inp, "d", "os dias", { constraint: "nonnegative" });
    const kwh = (P * h * d) / 1000;
    const s = fmt(kwh, true);
    const lines: ResultLine[] = [{ label: "Consumo", value: s.text, unit: "kWh" }];
    const steps = [`$E = \\frac{${texNumber(P)}\\,\\mathrm{W} \\cdot ${texNumber(h)}\\,\\mathrm{h/dia} \\cdot ${texNumber(d)}\\,\\mathrm{dias}}{1000} = ${texNumber(kwh)}\\,\\mathrm{kWh}$`];
    if ((inp.values.tar ?? "").trim()) {
      const tar = num(inp, "tar", "a tarifa", { constraint: "nonnegative" });
      const cost = kwh * tar;
      lines.push({ label: "Custo", value: `R$ ${cost.toFixed(2).replace(".", ",")}` });
      steps.push(`Custo $= ${texNumber(kwh)}\\,\\mathrm{kWh} \\cdot ${texNumber(tar)}\\,\\text{R\\$/kWh} = \\text{R\\$}\\,${cost.toFixed(2).replace(".", "{,}")}$`);
    }
    return ok(lines, s.exact, steps);
  }),
};

const acPower: CustomCalc = {
  kind: "custom", id: "ac-power", categories: ["eletricidade"], name: "Potência em corrente alternada",
  description: "Potência ativa, aparente e reativa a partir de tensão, corrente e fator de potência.",
  formula: "P = V_{rms} I_{rms} \\cos\\varphi \\quad S = V_{rms} I_{rms} \\quad Q = S \\sin\\varphi",
  keywords: ["CA", "corrente alternada", "fator de potência", "potência ativa", "aparente", "reativa", "AC"],
  fields: [
    { id: "V", label: "Tensão eficaz (RMS)", type: "number", quantity: "voltage", default: "220" },
    { id: "I", label: "Corrente eficaz (RMS)", type: "number", quantity: "current", default: "5" },
    { id: "fp", label: "Fator de potência (cos φ)", type: "number", default: "0,92" },
  ],
  conditions: ["Regime senoidal permanente, monofásico, com valores eficazes (RMS).", "fp entre 0 e 1; o sinal de Q (indutivo/capacitivo) não é determinado só pelo fp."],
  compute: (inp) => guard(() => {
    const V = num(inp, "V", "a tensão", { quantity: "voltage", constraint: "nonnegative" });
    const I = num(inp, "I", "a corrente", { quantity: "current", constraint: "nonnegative" });
    const fp = num(inp, "fp", "o fator de potência");
    if (fp < 0 || fp > 1) throw new InputError("O fator de potência vai de 0 a 1.");
    const S = V * I, P = S * fp, Q = S * Math.sqrt(1 - fp * fp);
    const phi = (Math.acos(fp) * 180) / Math.PI;
    const sp = fmt(P, true);
    return ok(
      [
        { label: "Potência ativa P", value: sp.text, unit: "W" },
        { label: "Potência aparente S", value: formatNumber(S), unit: "VA" },
        { label: "Potência reativa |Q|", value: `≈ ${formatNumber(Q)}`, unit: "var" },
        { label: "Ângulo φ", value: `≈ ${formatNumber(phi)}`, unit: "°" },
      ],
      sp.exact,
      [
        `$S = ${texNumber(V)} \\cdot ${texNumber(I)} = ${texNumber(S)}\\,\\mathrm{VA}$`,
        `$P = S \\cdot \\cos\\varphi = ${texNumber(S)} \\cdot ${texNumber(fp)} = ${texNumber(P)}\\,\\mathrm{W}$`,
        `$|Q| = S\\sqrt{1 - \\cos^2\\varphi} = ${texNumber(Q)}\\,\\mathrm{var}$`,
      ],
    );
  }),
};

// ---- Química --------------------------------------------------------------------------------

const molar: CustomCalc = {
  kind: "custom", id: "molar-mass", categories: ["quimica"], name: "Massa molar",
  description: "Soma das massas atômicas da fórmula química (aceita parênteses e hidratos).",
  formula: "M = \\sum n_i \\cdot A_i", keywords: ["massa molar", "fórmula química", "g/mol", "massa atômica"],
  fields: [{ id: "f", label: "Fórmula", type: "expr", placeholder: "H2SO4, Ca(OH)2, CuSO4·5H2O", default: "H2SO4" }],
  conditions: [`Massas atômicas padrão (IUPAC, arredondadas). Elementos disponíveis: ${Object.keys(ATOMIC_MASS).length}.`],
  compute: (inp) => guard(() => {
    const r = molarMass(inp.values.f ?? "");
    return ok([{ label: "Massa molar", value: `≈ ${formatNumber(r.total, 7)}`, unit: "g/mol" }], false, [
      ...r.parts.map((p) => `${p.el}: $${p.n} \\times ${texNumber(ATOMIC_MASS[p.el], 6)} = ${texNumber(p.mass, 7)}$`),
      `Soma: $M = ${texNumber(r.total, 7)}\\,\\mathrm{g/mol}$`,
    ], { exactNote: "As massas atômicas são valores médios tabelados (aproximados)." });
  }),
};

const ph: CustomCalc = {
  kind: "custom", id: "ph", categories: ["quimica"], name: "pH e pOH",
  description: "pH, pOH, [H⁺] e [OH⁻] a partir de qualquer um deles.",
  formula: "pH = -\\log[H^+] \\quad pH + pOH = 14", keywords: ["pH", "pOH", "ácido", "base", "H+", "OH-", "acidez"],
  fields: [
    { id: "from", label: "Tenho", type: "select", default: "H", options: [{ value: "H", label: "[H⁺] (mol/L)" }, { value: "OH", label: "[OH⁻] (mol/L)" }, { value: "pH", label: "pH" }, { value: "pOH", label: "pOH" }] },
    { id: "x", label: "Valor", type: "number", default: "1e-3" },
  ],
  conditions: ["Solução aquosa a 25 °C (Kw = 1,0 × 10⁻¹⁴).", "Para ácidos/bases fortes, [H⁺] ou [OH⁻] ≈ concentração do ácido/base; fracos exigem a constante de ionização."],
  compute: (inp) => guard(() => {
    const from = inp.values.from || "H";
    const x = num(inp, "x", "o valor");
    let p: number;
    if (from === "H" || from === "OH") {
      if (!(x > 0)) throw new InputError("A concentração deve ser maior que zero.");
      const pX = -Math.log10(x);
      p = from === "H" ? pX : 14 - pX;
    } else {
      p = from === "pH" ? x : 14 - x;
    }
    const pOH = 14 - p;
    const nature = Math.abs(p - 7) < 1e-9 ? "neutra" : p < 7 ? "ácida" : "básica";
    const warn = p < 0 || p > 14 ? ["Fora da faixa usual 0–14: soluções muito concentradas não seguem bem esta aproximação."] : undefined;
    const sp = fmt(p, false);
    return ok(
      [
        { label: "pH", value: sp.text },
        { label: "pOH", value: fmt(pOH, false).text },
        { label: "[H⁺]", value: formatNumber(10 ** -p), unit: "mol/L" },
        { label: "[OH⁻]", value: formatNumber(10 ** -pOH), unit: "mol/L" },
        { label: "Solução", value: nature },
      ],
      sp.exact,
      [
        from === "H" ? `$pH = -\\log(${texNumber(x)}) = ${texNumber(p)}$` : from === "OH" ? `$pOH = -\\log(${texNumber(x)}) = ${texNumber(pOH)}$, $pH = 14 - pOH = ${texNumber(p)}$` : from === "pH" ? `$pOH = 14 - ${texNumber(x)} = ${texNumber(pOH)}$` : `$pH = 14 - ${texNumber(x)} = ${texNumber(p)}$`,
        `$[H^+] = 10^{-pH} = ${texNumber(10 ** -p)}\\,\\mathrm{mol/L}$`,
      ],
      { warnings: warn },
    );
  }),
};

// ---- Conversões -----------------------------------------------------------------------------

const unitCategories = Object.keys(CATEGORY_LABELS) as UnitCategory[];
const unitOpts = (v: Record<string, string>) => (UNITS[(v.cat as UnitCategory) || "length"] ?? []).map((u) => ({ value: u.id, label: u.label }));

const unitConvert: CustomCalc = {
  kind: "custom", id: "unit-convert", categories: ["conversoes"], name: "Conversão de unidades",
  description: "Comprimento, área, volume, massa, tempo, temperatura, pressão, energia, potência, frequência e unidades elétricas.",
  formula: "x_{destino} = x_{origem} \\cdot \\frac{f_{origem}}{f_{destino}}", keywords: ["conversão", "unidades", "converter", ...unitCategories.map((c) => CATEGORY_LABELS[c])],
  fields: [
    { id: "cat", label: "Grandeza", type: "select", default: "length", options: unitCategories.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })) },
    { id: "x", label: "Valor", type: "number", default: "1" },
    { id: "from", label: "De", type: "select", options: unitOpts, default: "m" },
    { id: "to", label: "Para", type: "select", options: unitOpts, default: "cm" },
  ],
  compute: (inp) => guard(() => {
    const cat = (inp.values.cat as UnitCategory) || "length";
    const x = num(inp, "x", "o valor");
    const opts = UNITS[cat];
    const from = opts.find((u) => u.id === inp.values.from) ?? opts[0];
    const to = opts.find((u) => u.id === inp.values.to) ?? opts[Math.min(1, opts.length - 1)];
    if (cat === "temperature" && convert(cat, x, from.id, "K") < 0) throw new InputError("Temperatura abaixo do zero absoluto (0 K).");
    const r = convert(cat, x, from.id, to.id);
    const s = fmt(r, cat !== "temperature" && cat !== "angle");
    return ok([{ label: `${formatNumber(x)} ${from.label} em ${to.label}`, value: s.text, unit: to.label }], s.exact, [
      cat === "temperature"
        ? `Temperatura: conversão afim (com deslocamento), via kelvin.`
        : `Fator: 1 ${from.label} = ${formatNumber(from.toBase / to.toBase, 10)} ${to.label}`,
      `$${texNumber(x)}\\ \\mathrm{${from.label}} = ${texNumber(r, 10)}\\ \\mathrm{${to.label}}$`.replace(/µ/g, "\\mu ").replace(/Ω/g, "\\Omega ").replace(/°/g, "^{\\circ}").replace(/²/g, "^2").replace(/³/g, "^3"),
    ]);
  }),
};

const PREFIXES: [string, string, number][] = [
  ["T", "tera", 1e12], ["G", "giga", 1e9], ["M", "mega", 1e6], ["k", "quilo", 1e3], ["", "(nenhum)", 1],
  ["c", "centi", 1e-2], ["m", "mili", 1e-3], ["µ", "micro", 1e-6], ["n", "nano", 1e-9], ["p", "pico", 1e-12],
];

const siPrefix: CustomCalc = {
  kind: "custom", id: "si-prefix", categories: ["conversoes"], name: "Prefixos SI",
  description: "Troca de prefixo (kilo, mili, micro…) para qualquer unidade.",
  formula: "x \\cdot 10^{a} = y \\cdot 10^{b}", keywords: ["prefixo", "SI", "mili", "micro", "kilo", "quilo", "nano", "mega"],
  fields: [
    { id: "x", label: "Valor", type: "number", default: "4,7" },
    { id: "from", label: "Prefixo de origem", type: "select", default: "k", options: PREFIXES.map(([s, n, f]) => ({ value: s || "-", label: `${s || "—"} ${n} (10^${Math.round(Math.log10(f))})` })) },
    { id: "to", label: "Prefixo de destino", type: "select", default: "-", options: PREFIXES.map(([s, n, f]) => ({ value: s || "-", label: `${s || "—"} ${n} (10^${Math.round(Math.log10(f))})` })) },
  ],
  compute: (inp) => guard(() => {
    const x = num(inp, "x", "o valor");
    const find = (id: string) => PREFIXES.find(([s]) => (s || "-") === (id || "-")) ?? PREFIXES[4];
    const a = find(inp.values.from), b = find(inp.values.to);
    const r = (x * a[2]) / b[2];
    const s = fmt(r, true);
    return ok([{ label: `${formatNumber(x)} ${a[0]}… em ${b[0] || "unidade base"}`, value: s.text }], s.exact, [
      `$${texNumber(x)} \\times 10^{${Math.round(Math.log10(a[2]))}} = ${texNumber(r)} \\times 10^{${Math.round(Math.log10(b[2]))}}$`,
    ]);
  }),
};

export const CUSTOM_CALCS: CustomCalc[] = [
  integralIndef, integralDef, derivative, sum, percent, powerRoot, logarithm, trig, distance, areas,
  seriesParallel("resistors", "Resistores em série e paralelo", "resistance", "Ω", "R"),
  seriesParallel("capacitors", "Capacitores em série e paralelo", "capacitance", "F", "C"),
  colorCode, kwhCost, acPower, molar, ph, unitConvert, siPrefix,
];
