/**
 * ATL-060 (achado na validação do Atlas Test b4): alternativas importadas sem `id` tinham todas o
 * mesmo identificador vazio — escolher uma destacava todas e a correção comparava com a primeira.
 */
import { describe, expect, it } from "vitest";
import { checkChoice, choicesOf, parseOptions } from "./sessionRunner";

const noIds = JSON.stringify([{ text: "$4$", correct: true }, { text: "$\\frac{1}{2}$" }, { text: "R$ 10,00" }]);

describe("alternativas sem id", () => {
  it("recebem as letras da posição e ids distintos", () => {
    expect(parseOptions(noIds).map((o) => o.id)).toEqual(["A", "B", "C"]);
  });

  it("a correção usa a alternativa escolhida, não a primeira", () => {
    const e = { kind: "multiple_choice" as const, optionsJson: noIds, answerMd: undefined };
    expect(checkChoice(e, "A")).toBe(true);
    expect(checkChoice(e, "B")).toBe(false);
    expect(checkChoice(e, "C")).toBe(false);
  });

  it("ids existentes são mantidos; repetidos ou vazios são substituídos", () => {
    const opts = parseOptions(JSON.stringify([{ id: "a", text: "x" }, { id: "a", text: "y" }, { id: "", text: "z" }, { id: 7, text: "w" }]));
    expect(opts.map((o) => o.id)).toEqual(["a", "B", "C", "7"]);
    expect(new Set(opts.map((o) => o.id)).size).toBe(4);
  });

  it("JSON inválido ou fora do formato não quebra", () => {
    expect(parseOptions("{")).toEqual([]);
    expect(parseOptions('{"a":1}')).toEqual([]);
    expect(parseOptions("[null, 3]")).toEqual([]);
    expect(choicesOf({ kind: "multiple_choice", optionsJson: undefined, answerMd: undefined })).toEqual([]);
  });
});
