/**
 * Arquitetura da ferramenta Cálculos (0.5.2.6). Para adicionar uma calculadora, crie um
 * `FormulaCalc` (fórmula com variáveis e "resolver para…") ou um `CustomCalc` (campos e
 * função `compute` próprios) no catálogo da categoria — a interface é gerada a partir disso.
 */
import type { QuantityId } from "./units";

export type CalcCategory = "matematica" | "eletronica" | "eletricidade" | "fisica" | "quimica" | "conversoes";

export const CATEGORY_NAMES: Record<CalcCategory, string> = {
  matematica: "Matemática",
  eletronica: "Eletrônica",
  eletricidade: "Eletricidade",
  fisica: "Física",
  quimica: "Química",
  conversoes: "Conversões",
};

export type Constraint = "positive" | "nonzero" | "nonnegative";

export interface VarDef {
  id: string;
  label: string;
  /** Símbolo em TeX (ex.: "V", "R_{eq}", "\\rho"). */
  symbol: string;
  quantity: QuantityId;
  /** Valor sugerido já preenchido (ex.: g = 9,81). */
  default?: string;
  constraint?: Constraint;
}

export interface Solver {
  /** Lado direito em TeX; @id é trocado pelo símbolo ou pelo valor substituído. */
  tex: string;
  compute: (v: Record<string, number>) => number;
  /** Usa √, π, funções etc. — o resultado só é exato se for um decimal curto. */
  irrational?: boolean;
  /** Mensagem quando não há solução real para os valores dados. */
  check?: (v: Record<string, number>) => string | null;
}

interface CalcBase {
  id: string;
  categories: CalcCategory[];
  name: string;
  description: string;
  /** Fórmula principal em TeX. */
  formula?: string;
  /** Sinônimos e grandezas para a busca. */
  keywords: string[];
  /** Condições de aplicabilidade mostradas junto ao resultado. */
  conditions?: string[];
}

export interface FormulaCalc extends CalcBase {
  kind: "formula";
  vars: VarDef[];
  /** Incógnitas possíveis (as demais variáveis são só de entrada). */
  solvers: Record<string, Solver>;
}

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  id: string;
  label: string;
  type: "number" | "expr" | "select" | "list";
  quantity?: QuantityId;
  options?: FieldOption[] | ((values: Record<string, string>) => FieldOption[]);
  default?: string;
  placeholder?: string;
  help?: string;
  /** Mostra o campo só quando a condição é verdadeira. */
  visible?: (values: Record<string, string>) => boolean;
  /** Rótulo que depende de outros campos (ex.: "raio" quando a figura é círculo). */
  dynamicLabel?: (values: Record<string, string>) => string | undefined;
  /** Pode ficar vazio sem impedir o cálculo. */
  optional?: boolean;
}

export interface CustomInput {
  values: Record<string, string>;
  units: Record<string, string>;
}

export interface CustomCalc extends CalcBase {
  kind: "custom";
  fields: FieldDef[];
  compute: (input: CustomInput) => CalcResult;
}

export type CalculatorDef = FormulaCalc | CustomCalc;

export interface ResultLine {
  label: string;
  /** Valor formatado para leitura. */
  value: string;
  unit?: string;
  /** Opcional: valor em TeX (expressões simbólicas). */
  tex?: string;
}

export type CalcResult =
  | {
      ok: true;
      lines: ResultLine[];
      /** true exato, false aproximado, null não se aplica. */
      exact: boolean | null;
      exactNote?: string;
      steps: string[];
      warnings?: string[];
    }
  | { ok: false; error: string };

export class InputError extends Error {}
