/** Resolução genérica de calculadoras de fórmula: escolher a incógnita, converter, substituir. */
import { displayValue, exactness, parseNumber, texNumber, texValue } from "./number";
import { QUANTITIES, fromSI, texUnit, toSI, unitOf, type Quantity, type QuantityId } from "./units";
import type { CalcResult, Constraint, CustomInput, FormulaCalc, VarDef } from "./types";
import { InputError } from "./types";
import { ExpressionError } from "./expression";
import { UnsupportedError } from "./symbolic";

export function siUnitId(q: QuantityId): string {
  const quantity: Quantity = QUANTITIES[q];
  return (quantity.units.find((x) => x.factor === 1 && !x.offset) ?? quantity.units[0]).id;
}

const CONSTRAINT_MSG: Record<Constraint, string> = {
  positive: "deve ser maior que zero",
  nonzero: "não pode ser zero",
  nonnegative: "não pode ser negativo",
};

function checkConstraint(label: string, x: number, c?: Constraint) {
  if (!c) return;
  const bad = (c === "positive" && !(x > 0)) || (c === "nonzero" && x === 0) || (c === "nonnegative" && x < 0);
  if (bad) throw new InputError(`${label} ${CONSTRAINT_MSG[c]}.`);
}

export interface FormulaInput {
  values: Record<string, string>;
  units: Record<string, string>;
  unknown: string;
  /** Unidade em que o resultado deve ser mostrado. */
  outUnit?: string;
}

/** Valor SI de uma variável de entrada (com a temperatura sempre em kelvin). */
function readVar(v: VarDef, input: FormulaInput): number {
  const raw = input.values[v.id] ?? v.default ?? "";
  if (!raw.trim()) throw new InputError(`Informe ${v.label}.`);
  const n = parseNumber(raw);
  if (n === null) throw new InputError(`${v.label}: "${raw}" não é um número.`);
  const si = toSI(n, v.quantity, input.units[v.id]);
  if (v.quantity === "temperature" && !(si > 0)) throw new InputError(`${v.label}: a temperatura absoluta deve ser maior que 0 K.`);
  checkConstraint(v.label, si, v.constraint);
  return si;
}

function fill(tex: string, by: (id: string) => string): string {
  return tex.replace(/@([A-Za-z0-9_]+)/g, (_, id: string) => by(id));
}

export function solveFormula(def: FormulaCalc, input: FormulaInput): CalcResult {
  const solver = def.solvers[input.unknown];
  const target = def.vars.find((v) => v.id === input.unknown);
  if (!solver || !target) return { ok: false, error: "Escolha o que calcular." };
  try {
    const si: Record<string, number> = {};
    const conversions: string[] = [];
    for (const v of def.vars) {
      if (v.id === input.unknown) continue;
      si[v.id] = readVar(v, input);
      const un = unitOf(v.quantity, input.units[v.id]);
      const siId = siUnitId(v.quantity);
      if (un.id !== siId && v.quantity !== "none" && v.quantity !== "percent") {
        const shown = parseNumber(input.values[v.id] ?? v.default ?? "")!;
        conversions.push(
          `$${v.symbol} = ${texNumber(shown)}${texUnit(un.id)} = ${texNumber(si[v.id])}${texUnit(siId)}$`,
        );
      }
    }
    const domain = solver.check?.(si);
    if (domain) return { ok: false, error: domain };
    const resultSI = solver.compute(si);
    if (!Number.isFinite(resultSI)) {
      return { ok: false, error: "Não há solução real para esses valores (divisão por zero ou raiz de número negativo)." };
    }
    if (target.quantity === "temperature" && !(resultSI > 0)) {
      return { ok: false, error: "O resultado daria uma temperatura absoluta ≤ 0 K: verifique os valores." };
    }
    const outUnit = unitOf(target.quantity, input.outUnit).id;
    const out = fromSI(resultSI, target.quantity, outUnit);
    const ex = exactness(out, !solver.irrational);
    const siId = siUnitId(target.quantity);
    const symbolic = fill(solver.tex, (id) => def.vars.find((v) => v.id === id)?.symbol ?? id);
    const substituted = fill(solver.tex, (id) => {
      const v = def.vars.find((x) => x.id === id);
      const val = si[id];
      if (!v || val === undefined) return id;
      const t = `${texNumber(val)}${texUnit(siUnitId(v.quantity))}`;
      return val < 0 ? `(${t})` : t;
    });
    const steps: string[] = [];
    if (def.formula) steps.push(`Fórmula: $${def.formula}$`);
    steps.push(`Isolando $${target.symbol}$: $${target.symbol} = ${symbolic}$`);
    if (conversions.length) steps.push(`Convertendo para o SI: ${conversions.join(" · ")}`);
    steps.push(`Substituindo: $${target.symbol} = ${substituted}$`);
    // ATL-052: "=" só para valor exato; arredondamento aparece como "≈".
    const siText = `${texValue(resultSI, exactness(resultSI, !solver.irrational), 10)}${texUnit(siId)}`;
    steps.push(
      outUnit !== siId
        ? `Resultado: $${target.symbol} ${siText} ${texValue(out, ex, 10)}${texUnit(outUnit)}$`
        : `Resultado: $${target.symbol} ${siText}$`,
    );
    return {
      ok: true,
      lines: [{ label: target.label, value: displayValue(out, ex), unit: outUnit || undefined }],
      exact: ex.exact,
      exactNote: ex.fraction ? `Forma exata: ${ex.fraction}` : undefined,
      steps,
    };
  } catch (e) {
    if (e instanceof InputError) return { ok: false, error: e.message };
    throw e;
  }
}

// ---- auxiliares para calculadoras personalizadas --------------------------------------------

export function num(input: CustomInput, id: string, label: string, opts: { quantity?: QuantityId; constraint?: Constraint } = {}): number {
  const raw = input.values[id] ?? "";
  if (!raw.trim()) throw new InputError(`Informe ${label}.`);
  const n = parseNumber(raw);
  if (n === null) throw new InputError(`${label}: "${raw}" não é um número.`);
  const v = opts.quantity ? toSI(n, opts.quantity, input.units[id]) : n;
  checkConstraint(label, v, opts.constraint);
  return v;
}

export function list(input: CustomInput, id: string, label: string, quantity?: QuantityId): number[] {
  const raw = (input.values[id] ?? "").trim();
  if (!raw) throw new InputError(`Informe os valores de ${label} (separados por ponto e vírgula).`);
  const parts = raw.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) throw new InputError(`Informe pelo menos dois valores de ${label}, separados por ";".`);
  if (parts.length > 50) throw new InputError("No máximo 50 valores.");
  return parts.map((p, i) => {
    const n = parseNumber(p);
    if (n === null) throw new InputError(`${label} nº ${i + 1}: "${p}" não é um número.`);
    const v = quantity ? toSI(n, quantity, input.units[id]) : n;
    if (!(v > 0)) throw new InputError(`${label} nº ${i + 1} deve ser maior que zero.`);
    return v;
  });
}

/** Executa um compute personalizado transformando InputError em mensagem. */
export function guard(fn: () => CalcResult): CalcResult {
  try {
    return fn();
  } catch (e) {
    // Só erros esperados viram mensagem; um bug de verdade continua estourando (e aparece nos testes).
    if (e instanceof InputError || e instanceof ExpressionError || e instanceof UnsupportedError) {
      return { ok: false, error: e.message };
    }
    throw e;
  }
}
