/**
 * Cálculo simbólico determinístico: derivadas (mathjs), integrais indefinidas por regras
 * conhecidas (com verificação por derivação), integrais definidas e somatórios.
 *
 * Se nenhuma regra se aplica, ou a primitiva não passa na verificação, o motor diz que a
 * expressão não é suportada — nunca devolve um resultado inventado.
 */
import type { MathNode } from "mathjs";
import { ExpressionError, dependsOn, evaluateNode, isRationalExpression, math, parseSafe, toTex } from "./expression";

export class UnsupportedError extends Error {}

/**
 * ATL-052 — limites computacionais. Tudo aqui roda na thread da interface, então cada operação tem
 * um orçamento determinístico (contagem de avaliações / nós) e um teto de tempo como garantia extra.
 * Estourar um limite sempre gera uma mensagem; nunca um resultado truncado em silêncio.
 */
export const LIMITS = {
  /** Avaliações da função na integração numérica (Simpson adaptativo + amostragem). */
  integrandEvaluations: 200_000,
  /** Termos × nós da expressão no somatório (~100 ns por nó). */
  summationWork: 10_000_000,
  /** Acima disto a simplificação completa do mathjs pode levar segundos: usa a simplificação parcial. */
  fullSimplifyNodes: 300,
  /** Resultado simbólico maior que isto não é mostrado. */
  maxResultNodes: 3_000,
  /** Teto de tempo (ms) de integração e somatório. */
  timeBudgetMs: 4_000,
};

export function nodeCount(n: MathNode): number {
  let c = 0;
  n.traverse(() => {
    c++;
  });
  return c;
}

/** Simplifica sem travar a interface: completa em árvores pequenas, parcial nas grandes. */
function simplifyBounded(n: MathNode, what: string): { node: MathNode; full: boolean } {
  const size = nodeCount(n);
  if (size <= LIMITS.fullSimplifyNodes) return { node: math.simplify(n) as MathNode, full: true };
  const core = math.simplifyCore(n) as MathNode;
  if (nodeCount(core) > LIMITS.maxResultNodes) {
    throw new UnsupportedError(
      `${what} ficou grande demais (mais de ${LIMITS.maxResultNodes} operações) para calcular e mostrar com segurança. Simplifique a expressão ou reduza a ordem.`,
    );
  }
  return { node: core, full: false };
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

type N = MathNode & { type: string; args?: MathNode[]; fn?: unknown; op?: string; content?: MathNode; name?: string };

const P = (s: string) => math.parse(s);
const str = (n: MathNode) => n.toString({ parenthesis: "all" });

function constValue(n: MathNode): number {
  const v = evaluateNode(n);
  if (!Number.isFinite(v)) throw new UnsupportedError("constante indefinida");
  return v;
}

/** u = a·x + b → a (0 se não for linear). */
function linearSlope(n: MathNode, v: string): number {
  if (!dependsOn(n, v)) return 0;
  const d = math.derivative(n, v);
  if (dependsOn(d, v)) return 0;
  return constValue(d);
}

function fnName(n: N): string {
  return (n.fn as { name?: string })?.name ?? "";
}

function integrateNode(node: MathNode, v: string, rules: Set<string>): string {
  const n = node as N;
  if (!dependsOn(n, v)) {
    rules.add("Integral de constante: ∫c dx = c·x");
    return `(${str(n)}) * ${v}`;
  }
  switch (n.type) {
    case "ParenthesisNode":
      return integrateNode(n.content as MathNode, v, rules);
    case "SymbolNode":
      rules.add("Regra da potência: ∫xⁿ dx = xⁿ⁺¹/(n+1)");
      return `${v}^2 / 2`;
    case "OperatorNode": {
      const [a, b] = n.args ?? [];
      switch (n.fn as string) {
        case "unaryPlus":
          return integrateNode(a, v, rules);
        case "unaryMinus":
          return `-(${integrateNode(a, v, rules)})`;
        case "add":
          rules.add("Linearidade: ∫(f ± g) = ∫f ± ∫g");
          return `(${integrateNode(a, v, rules)}) + (${integrateNode(b, v, rules)})`;
        case "subtract":
          rules.add("Linearidade: ∫(f ± g) = ∫f ± ∫g");
          return `(${integrateNode(a, v, rules)}) - (${integrateNode(b, v, rules)})`;
        case "multiply":
          if (!dependsOn(a, v)) {
            rules.add("Constante multiplicativa: ∫c·f = c·∫f");
            return `(${str(a)}) * (${integrateNode(b, v, rules)})`;
          }
          if (!dependsOn(b, v)) {
            rules.add("Constante multiplicativa: ∫c·f = c·∫f");
            return `(${str(b)}) * (${integrateNode(a, v, rules)})`;
          }
          return integrateExpanded(n, v, rules);
        case "divide": {
          if (!dependsOn(b, v)) {
            rules.add("Constante multiplicativa: ∫c·f = c·∫f");
            return `(${integrateNode(a, v, rules)}) / (${str(b)})`;
          }
          if (!dependsOn(a, v)) {
            // c / g(x): g linear ou potência de linear
            const g = stripParens(b) as N;
            const slope = linearSlope(g, v);
            if (slope !== 0) {
              rules.add("∫ du/u = ln|u| (substituição linear u = a·x + b)");
              return `(${str(a)}) * log(abs(${str(g)})) / (${slope})`;
            }
            if (g.type === "OperatorNode" && g.fn === "pow") {
              const [base, exp] = g.args ?? [];
              if (!dependsOn(exp, v)) {
                const k = constValue(exp);
                return integrateNode(P(`(${str(a)}) * (${str(base)})^(${-k})`), v, rules);
              }
            }
            if (g.type === "FunctionNode" && fnName(g) === "sqrt") {
              return integrateNode(P(`(${str(a)}) * (${str((g.args ?? [])[0])})^(-1/2)`), v, rules);
            }
          }
          return integrateExpanded(n, v, rules);
        }
        case "pow": {
          const base = stripParens(a);
          if (!dependsOn(b, v)) {
            const k = constValue(b);
            const slope = linearSlope(base, v);
            if (slope !== 0) {
              if (Math.abs(k + 1) < 1e-12) {
                rules.add("∫ du/u = ln|u| (substituição linear u = a·x + b)");
                return `log(abs(${str(base)})) / (${slope})`;
              }
              rules.add(slope === 1 && str(base) === v ? "Regra da potência: ∫xⁿ dx = xⁿ⁺¹/(n+1)" : "Regra da potência com substituição linear u = a·x + b");
              return `(${str(base)})^(${k + 1}) / (${(k + 1) * slope})`;
            }
            if (Number.isInteger(k) && k >= 2 && k <= 12) return integrateExpanded(n, v, rules);
            throw new UnsupportedError(`potência de uma expressão não linear: ${str(n)}`);
          }
          if (!dependsOn(a, v)) {
            const slope = linearSlope(b, v);
            if (slope === 0) throw new UnsupportedError(`expoente não linear: ${str(b)}`);
            const isE = base.type === "SymbolNode" && (base as N).name === "e";
            rules.add("Exponencial: ∫aᵘ du = aᵘ/ln a (substituição linear)");
            if (isE) return `exp(${str(b)}) / (${slope})`;
            const c = constValue(base);
            if (c <= 0 || c === 1) throw new UnsupportedError("base da exponencial deve ser positiva e diferente de 1");
            return `(${str(base)})^(${str(b)}) / ((${slope}) * log(${str(base)}))`;
          }
          throw new UnsupportedError("base e expoente dependem da variável");
        }
      }
      break;
    }
    case "FunctionNode": {
      const name = fnName(n);
      const arg = (n.args ?? [])[0];
      const slope = linearSlope(arg, v);
      if (slope === 0) throw new UnsupportedError(`${name}(…) com argumento não linear`);
      const u = str(arg);
      const sub = slope === 1 && u === v ? "" : " (substituição linear u = a·x + b)";
      const table: Record<string, [string, string]> = {
        sin: [`-cos(${u}) / (${slope})`, "Trigonométrica: ∫sen u du = −cos u"],
        cos: [`sin(${u}) / (${slope})`, "Trigonométrica: ∫cos u du = sen u"],
        tan: [`-log(abs(cos(${u}))) / (${slope})`, "Trigonométrica: ∫tg u du = −ln|cos u|"],
        sinh: [`cosh(${u}) / (${slope})`, "Hiperbólica: ∫senh u du = cosh u"],
        cosh: [`sinh(${u}) / (${slope})`, "Hiperbólica: ∫cosh u du = senh u"],
        exp: [`exp(${u}) / (${slope})`, "Exponencial: ∫eᵘ du = eᵘ"],
        sqrt: [`(2/3) * (${u})^(3/2) / (${slope})`, "Regra da potência: √u = u^(1/2)"],
        log: [`((${u}) * log(${u}) - (${u})) / (${slope})`, "∫ln u du = u·ln u − u"],
      };
      const hit = table[name];
      if (!hit || (n.args ?? []).length !== 1) throw new UnsupportedError(`função ${name} não suportada na integração`);
      rules.add(hit[1] + sub);
      return hit[0];
    }
  }
  throw new UnsupportedError(`não há regra para ${str(n)}`);
}

function stripParens(n: MathNode): MathNode {
  let x = n as N;
  while (x.type === "ParenthesisNode") x = x.content as N;
  return x;
}

/** Produtos/potências de polinômios: expande e integra termo a termo. */
function integrateExpanded(n: MathNode, v: string, rules: Set<string>): string {
  let expanded: MathNode;
  try {
    expanded = math.rationalize(n) as MathNode;
  } catch {
    throw new UnsupportedError(`produto/quociente não suportado: ${str(n)} (tente separar em termos)`);
  }
  const e = expanded as N;
  if (e.type === "OperatorNode" && e.fn === "divide" && dependsOn((e.args ?? [])[1], v)) {
    throw new UnsupportedError(`função racional não suportada: ${str(n)}`);
  }
  if (str(expanded) === str(n)) throw new UnsupportedError(`não há regra para ${str(n)}`);
  rules.add("Expansão polinomial e integração termo a termo");
  return integrateNode(expanded, v, rules);
}

const SAMPLES = [-2.3, -1.1, -0.37, 0.41, 0.9, 1.7, 2.9, 4.2];

function checkAntiderivative(f: MathNode, F: MathNode, v: string): boolean {
  let dF: MathNode;
  try {
    // Só para avaliar em pontos de amostra: a simplificação seria custo sem benefício.
    dF = math.derivative(F, v, { simplify: false }) as MathNode;
  } catch {
    return false;
  }
  let checked = 0;
  for (const x of SAMPLES) {
    let a: number;
    let b: number;
    try {
      a = evaluateNode(f, { [v]: x });
      b = evaluateNode(dF, { [v]: x });
    } catch {
      continue;
    }
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a))) return false;
    checked++;
  }
  return checked >= 3;
}

export interface IndefiniteResult {
  primitive: MathNode;
  tex: string;
  text: string;
  rules: string[];
}

export function integrate(expr: string, v = "x"): IndefiniteResult {
  const f = parseSafe(expr, [v]);
  const rules = new Set<string>();
  let raw: string;
  try {
    raw = integrateNode(f, v, rules);
  } catch (e) {
    if (e instanceof UnsupportedError || e instanceof ExpressionError) {
      throw new UnsupportedError(`Integral não suportada por este motor: ${e.message}.`);
    }
    throw e;
  }
  let F = simplifyBounded(P(raw), "A primitiva").node;
  if (!checkAntiderivative(f, F, v)) {
    const plain = P(raw);
    if (!checkAntiderivative(f, plain, v)) {
      throw new UnsupportedError("Integral não suportada: a primitiva encontrada não passou na verificação por derivação.");
    }
    F = plain;
  }
  return { primitive: F, tex: `${toTex(F)} + C`, text: `${F.toString()} + C`, rules: [...rules] };
}

export function differentiate(
  expr: string,
  v = "x",
  order = 1,
): { node: MathNode; tex: string; text: string; simplified: boolean } {
  const f = parseSafe(expr, [v]);
  if (!Number.isInteger(order) || order < 1 || order > 5) throw new ExpressionError("Ordem da derivada: de 1 a 5.");
  let d: MathNode = f;
  let simplified = true;
  for (let i = 0; i < order; i++) {
    const raw = math.derivative(d, v, { simplify: false }) as MathNode;
    const r = simplifyBounded(raw, order > 1 ? `A derivada de ordem ${i + 1}` : "A derivada");
    d = r.node;
    simplified &&= r.full;
  }
  return { node: d, tex: toTex(d), text: d.toString(), simplified };
}

function simpson(
  f: (x: number) => number,
  a: number,
  b: number,
  budget = LIMITS.integrandEvaluations,
): { value: number; converged: boolean; evaluations: number } {
  let converged = true;
  let evaluations = 0;
  const started = now();
  const eval1 = (x: number) => {
    evaluations += 1;
    if (evaluations > budget || (evaluations % 4096 === 0 && now() - started > LIMITS.timeBudgetMs)) {
      throw new UnsupportedError(
        `A integração numérica passou do limite de ${budget.toLocaleString("pt-BR")} avaliações sem atingir a precisão necessária. ` +
          "O resultado não seria confiável: tente um intervalo menor ou divida a integral em partes.",
      );
    }
    const y = f(x);
    if (!Number.isFinite(y)) throw new UnsupportedError(`a função não está definida em x = ${x}`);
    return y;
  };
  const rec = (a: number, b: number, fa: number, fm: number, fb: number, whole: number, eps: number, depth: number): number => {
    const m = (a + b) / 2;
    const lm = (a + m) / 2;
    const rm = (m + b) / 2;
    const flm = eval1(lm);
    const frm = eval1(rm);
    const left = ((m - a) / 6) * (fa + 4 * flm + fm);
    const right = ((b - m) / 6) * (fm + 4 * frm + fb);
    if (depth <= 0) {
      converged = false;
      return left + right;
    }
    if (Math.abs(left + right - whole) <= 15 * eps) return left + right + (left + right - whole) / 15;
    return rec(a, m, fa, flm, fm, left, eps / 2, depth - 1) + rec(m, b, fm, frm, fb, right, eps / 2, depth - 1);
  };
  const fa = eval1(a);
  const fb = eval1(b);
  const fm = eval1((a + b) / 2);
  const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
  const value = rec(a, b, fa, fm, fb, whole, 1e-10, 40);
  return { value, converged, evaluations };
}

export interface DefiniteResult {
  value: number;
  method: "primitive" | "numeric";
  primitiveTex?: string;
  rules: string[];
}

export function definiteIntegral(expr: string, a: number, b: number, v = "x"): DefiniteResult {
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new ExpressionError("Limites devem ser números finitos.");
  const f = parseSafe(expr, [v]);
  if (a === b) return { value: 0, method: "primitive", rules: ["Limites iguais: a integral é 0"] };
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const sign = a < b ? 1 : -1;
  // Compila uma vez (antes, cada avaliação recompilava a expressão).
  const code = f.compile();
  const fx = (x: number) => {
    const y = code.evaluate({ [v]: x });
    if (typeof y !== "number") throw new ExpressionError("O resultado não é um número real.");
    return y;
  };
  // continuidade no intervalo (amostragem densa) — integrais impróprias não são suportadas
  for (let i = 0; i <= 2000; i++) {
    const x = lo + ((hi - lo) * i) / 2000;
    if (!Number.isFinite(fx(x))) {
      throw new UnsupportedError(
        `A função não está definida em todo o intervalo (problema perto de ${v} = ${Number(x.toPrecision(6))}). Integrais impróprias não são suportadas.`,
      );
    }
  }
  const num = simpson(fx, lo, hi);
  try {
    const ind = integrate(expr, v);
    const F = (x: number) => evaluateNode(ind.primitive, { [v]: x });
    const value = F(b) - F(a);
    if (Number.isFinite(value) && num.converged && Math.abs(value - sign * num.value) <= 1e-6 * Math.max(1, Math.abs(value))) {
      return { value, method: "primitive", primitiveTex: ind.tex.replace(/ \+ C$/, ""), rules: ind.rules };
    }
  } catch (e) {
    if (!(e instanceof UnsupportedError)) throw e;
  }
  if (!num.converged) {
    throw new UnsupportedError("A integração numérica não convergiu: a função pode ter uma descontinuidade no intervalo.");
  }
  return { value: sign * num.value, method: "numeric", rules: ["Integração numérica (Simpson adaptativo)"] };
}

export function summation(expr: string, from: number, to: number, v = "k"): { value: number; terms: number; rational: boolean } {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    throw new ExpressionError("Os limites do somatório devem ser inteiros seguros.");
  }
  if (to < from) return { value: 0, terms: 0, rational: true };
  const terms = to - from + 1;
  if (terms > 1_000_000) throw new ExpressionError("Somatório com mais de 1 000 000 de termos.");
  const node = parseSafe(expr, [v]);
  const size = nodeCount(node);
  if (terms * size > LIMITS.summationWork) {
    const max = Math.floor(LIMITS.summationWork / size);
    throw new ExpressionError(
      `Somatório pesado demais para calcular sem travar o Atlas: ${terms.toLocaleString("pt-BR")} termos de uma expressão com ${size} operações. ` +
        `Para esta expressão, use no máximo ${max.toLocaleString("pt-BR")} termos.`,
    );
  }
  const code = node.compile();
  const started = now();
  let s = 0;
  for (let k = from; k <= to; k++) {
    if ((k - from) % 8192 === 8191 && now() - started > LIMITS.timeBudgetMs) {
      throw new ExpressionError("O somatório levou tempo demais e foi interrompido; reduza o número de termos.");
    }
    const t = code.evaluate({ [v]: k });
    if (typeof t !== "number" || !Number.isFinite(t)) throw new ExpressionError(`Termo indefinido em ${v} = ${k}.`);
    s += t;
    if (!Number.isFinite(s)) throw new ExpressionError("A soma ultrapassa o limite numérico.");
  }
  return { value: s, terms, rational: isRationalExpression(node) };
}
