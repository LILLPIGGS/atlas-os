/**
 * Expressões matemáticas seguras para a ferramenta Cálculos.
 *
 * Nunca usa eval/new Function. O texto é lido pelo parser do mathjs e a árvore só é aceita se
 * todos os nós estiverem numa lista fechada: números, a variável declarada, pi/e, operadores
 * aritméticos e funções matemáticas conhecidas. Atribuições, acesso a propriedades, matrizes,
 * import/evaluate/parse e qualquer outro símbolo são recusados.
 *
 * Convenção pt-BR: vírgula é separador decimal; ";" separa argumentos — log(8; 2).
 */
import { all, create, type MathNode } from "mathjs";

export const math = create(all, { number: "number" });

export const ALLOWED_FUNCTIONS = [
  "sin", "cos", "tan", "sec", "csc", "cot",
  "asin", "acos", "atan",
  "sinh", "cosh", "tanh",
  "sqrt", "cbrt", "nthRoot", "exp", "log", "log10", "log2", "abs",
] as const;
const FN_SET = new Set<string>(ALLOWED_FUNCTIONS);
const CONSTANTS = new Set(["pi", "e"]);
const OPS = new Set(["add", "subtract", "multiply", "divide", "pow", "unaryMinus", "unaryPlus"]);
const MAX_LEN = 300;

export class ExpressionError extends Error {}

export function normalizeExpression(raw: string): string {
  return raw
    .trim()
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/\bln\s*\(/g, "log(")
    .replace(/,/g, ".")
    .replace(/;/g, ",");
}

/** Lê e valida. `variables` são os únicos nomes livres permitidos (além de pi e e). */
export function parseSafe(raw: string, variables: string[] = []): MathNode {
  const text = normalizeExpression(raw);
  if (!text) throw new ExpressionError("Digite uma expressão.");
  if (text.length > MAX_LEN) throw new ExpressionError(`Expressão longa demais (máximo ${MAX_LEN} caracteres).`);
  let node: MathNode;
  try {
    node = math.parse(text);
  } catch (e) {
    throw new ExpressionError(`Não entendi a expressão: ${(e as Error).message}`);
  }
  const vars = new Set(variables);
  node.traverse((n: MathNode, _path: string, parent: MathNode | null) => {
    switch (n.type) {
      case "ConstantNode": {
        const v = (n as unknown as { value: unknown }).value;
        if (typeof v !== "number") throw new ExpressionError("Só números são aceitos como constantes.");
        return;
      }
      case "ParenthesisNode":
        return;
      case "OperatorNode": {
        const fn = (n as unknown as { fn: string }).fn;
        if (!OPS.has(fn)) throw new ExpressionError(`Operador não suportado: ${(n as unknown as { op: string }).op}`);
        return;
      }
      case "FunctionNode": {
        const name = (n as unknown as { fn: { name?: string } }).fn?.name ?? "";
        if (!FN_SET.has(name)) throw new ExpressionError(`Função não suportada: ${name || "?"}`);
        return;
      }
      case "SymbolNode": {
        const name = (n as unknown as { name: string }).name;
        // o nome da função dentro de um FunctionNode também é um SymbolNode
        if (parent?.type === "FunctionNode" && (parent as unknown as { fn: MathNode }).fn === n) return;
        if (vars.has(name) || CONSTANTS.has(name)) return;
        throw new ExpressionError(
          variables.length
            ? `Símbolo desconhecido "${name}". Use apenas ${variables.join(", ")}, pi e e.`
            : `Símbolo desconhecido "${name}".`,
        );
      }
      default:
        throw new ExpressionError("Esse tipo de expressão não é aceito aqui.");
    }
  });
  return node;
}

/** Avalia uma árvore já validada. */
export function evaluateNode(node: MathNode, scope: Record<string, number> = {}): number {
  const v = node.compile().evaluate({ ...scope });
  if (typeof v !== "number") throw new ExpressionError("O resultado não é um número real.");
  return v;
}

export function dependsOn(node: MathNode, variable: string): boolean {
  // A variável nunca tem nome de função (x, t, k…), então o símbolo que nomeia uma função
  // não é confundido com ela.
  return (
    node.filter(
      (n: MathNode) => n.type === "SymbolNode" && (n as unknown as { name: string }).name === variable,
    ).length > 0
  );
}

/** Só + − × ÷ e potências inteiras, sem pi/e/funções: o resultado é racional. */
export function isRationalExpression(node: MathNode): boolean {
  let ok = true;
  node.traverse((n: MathNode) => {
    if (n.type === "FunctionNode") ok = false;
    if (n.type === "SymbolNode" && CONSTANTS.has((n as unknown as { name: string }).name)) ok = false;
    if (n.type === "OperatorNode" && (n as unknown as { fn: string }).fn === "pow") {
      const exp = (n as unknown as { args: MathNode[] }).args[1];
      try {
        const v = evaluateNode(exp);
        if (!Number.isInteger(v)) ok = false;
      } catch {
        ok = false;
      }
    }
  });
  return ok;
}

export function toTex(node: MathNode): string {
  return node.toTex({ parenthesis: "auto", implicit: "hide" });
}
