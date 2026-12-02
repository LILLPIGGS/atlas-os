/** Catálogo único das calculadoras e busca por nome, grandeza ou fórmula. */
import { QUANTITIES } from "../units";
import { CATEGORY_NAMES, type CalcCategory, type CalculatorDef } from "../types";
import { CUSTOM_CALCS } from "./custom";
import { FORMULA_CALCS } from "./formulas";

export const CALCULATORS: CalculatorDef[] = [...CUSTOM_CALCS, ...FORMULA_CALCS];

export function calculatorById(id: string): CalculatorDef | undefined {
  return CALCULATORS.find((c) => c.id === id);
}

export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Texto pesquisável: nome, descrição, palavras-chave, fórmula, grandezas e categorias. */
function haystack(c: CalculatorDef): { name: string; rest: string } {
  const parts = [c.description, ...c.keywords, c.formula ?? "", ...c.categories.map((k) => CATEGORY_NAMES[k])];
  if (c.kind === "formula") {
    for (const v of c.vars) parts.push(v.label, v.symbol, QUANTITIES[v.quantity].label);
  } else {
    for (const f of c.fields) {
      parts.push(f.label);
      if (f.quantity) parts.push(QUANTITIES[f.quantity].label);
    }
  }
  // Fórmulas em TeX: "V = R \\cdot I" também casa com "v=ri" e "v = r i".
  const formulaPlain = (c.formula ?? "").replace(/\\[a-zA-Z]+/g, " ").replace(/[{}_^\\]/g, "");
  parts.push(formulaPlain, formulaPlain.replace(/\s+/g, ""));
  return { name: fold(c.name), rest: fold(parts.join(" | ")) };
}

const INDEX = new Map(CALCULATORS.map((c) => [c.id, haystack(c)]));

export function searchCalculators(query: string, category?: CalcCategory | null): CalculatorDef[] {
  const pool = category ? CALCULATORS.filter((c) => c.categories.includes(category)) : CALCULATORS;
  const q = fold(query);
  if (!q) return pool;
  const terms = q.split(" ");
  const compact = q.replace(/\s+/g, "");
  const scored: { c: CalculatorDef; score: number }[] = [];
  for (const c of pool) {
    const h = INDEX.get(c.id)!;
    const all = `${h.name} | ${h.rest}`;
    const allTerms = terms.every((t) => all.includes(t));
    const compactHit = compact.length >= 3 && h.rest.includes(compact);
    if (!allTerms && !compactHit) continue;
    let score = 0;
    if (h.name === q) score += 100;
    if (h.name.startsWith(q)) score += 50;
    score += terms.filter((t) => h.name.includes(t)).length * 10;
    if (compactHit) score += 5;
    scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name, "pt-BR")).map((x) => x.c);
}
