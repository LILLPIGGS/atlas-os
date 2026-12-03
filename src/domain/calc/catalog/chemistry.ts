/** Massa molar a partir da fórmula química (massas atômicas padrão IUPAC, abreviadas). */
import { InputError } from "../types";

export const ATOMIC_MASS: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18,
  Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078,
  Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38,
  Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Mo: 95.95, Pd: 106.42,
  Ag: 107.87, Cd: 112.41, Sn: 118.71, Sb: 121.76, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33, Pt: 195.08, Au: 196.97,
  Hg: 200.59, Pb: 207.2, Bi: 208.98, U: 238.03,
};

function atomCount(count: number): number {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new InputError("Use índices e coeficientes inteiros positivos dentro do limite numérico.");
  }
  return count;
}

/** "Ca(OH)2", "CuSO4·5H2O" → contagem de átomos. */
export function parseFormula(formula: string): Map<string, number> {
  const text = formula.replace(/\s+/g, "").replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  if (!text) throw new InputError("Digite a fórmula química (ex.: H2SO4, Ca(OH)2, CuSO4·5H2O).");
  if (text.length > 80) throw new InputError("Fórmula longa demais.");
  const total = new Map<string, number>();
  for (const part of text.split(/[·.*]/)) {
    if (!part) throw new InputError("Fórmula incompleta perto de \"·\".");
    const m = /^(\d+)(.*)$/.exec(part);
    const coef = m ? atomCount(Number(m[1])) : 1;
    const body = m ? m[2] : part;
    const counts = parseGroup(body);
    for (const [el, n] of counts) total.set(el, atomCount((total.get(el) ?? 0) + n * coef));
  }
  return total;
}

function parseGroup(s: string): Map<string, number> {
  const stack: Map<string, number>[] = [new Map()];
  const closers: string[] = [];
  let i = 0;
  const readNum = () => {
    const m = /^\d+/.exec(s.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return atomCount(Number(m[0]));
  };
  while (i < s.length) {
    const ch = s[i];
    if (ch === "(" || ch === "[") {
      stack.push(new Map());
      closers.push(ch === "(" ? ")" : "]");
      i++;
    } else if (ch === ")" || ch === "]") {
      if (closers.pop() !== ch) throw new InputError("Parênteses desbalanceados na fórmula.");
      i++;
      const mult = readNum();
      const group = stack.pop()!;
      if (!group.size) throw new InputError("A fórmula contém um grupo sem elementos.");
      const top = stack[stack.length - 1];
      for (const [el, n] of group) top.set(el, atomCount((top.get(el) ?? 0) + n * mult));
    } else {
      const m = /^[A-Z][a-z]?/.exec(s.slice(i));
      if (!m) throw new InputError(`Não entendi "${s.slice(i, i + 3)}" na fórmula (use maiúscula no início de cada elemento).`);
      const el = m[0];
      if (!(el in ATOMIC_MASS)) throw new InputError(`Elemento desconhecido: ${el}.`);
      i += el.length;
      const n = readNum();
      const top = stack[stack.length - 1];
      top.set(el, atomCount((top.get(el) ?? 0) + n));
    }
  }
  if (closers.length) throw new InputError("Parênteses desbalanceados na fórmula.");
  if (!stack[0].size) throw new InputError("A fórmula precisa conter pelo menos um elemento.");
  return stack[0];
}

export function molarMass(formula: string): { total: number; parts: { el: string; n: number; mass: number }[] } {
  const counts = parseFormula(formula);
  const parts = [...counts].map(([el, n]) => ({ el, n, mass: n * ATOMIC_MASS[el] }));
  return { total: parts.reduce((s, p) => s + p.mass, 0), parts };
}
