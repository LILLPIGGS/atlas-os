import { parsePastedAtlasJson } from "./atlasPaste";

// ATL-062: o importador procurava "```" em qualquer lugar do texto colado. Um JSON válido com
// exemplo de código no Markdown (```python dentro de uma string) era recortado no meio e
// recusado como "JSON inválido".
const payload = {
  format: "atlas-ai-v1",
  version: 1,
  contents: [
    {
      ref: "c-py",
      title: "Variáveis em Python",
      examplesMd: "```python\ntensao = 12.0\nprint(tensao)\n```\n\nO resultado é 12.",
    },
    {
      ref: "c-for",
      title: "Laços",
      examplesMd: "```python\nfor i in range(3):\n    print(i)\n```",
      formulasMd: "$$\\frac{1}{2}$$",
    },
  ],
};
const json = JSON.stringify(payload, null, 2);

describe("parsePastedAtlasJson", () => {
  it("lê JSON puro que contém blocos de código dentro das strings", () => {
    expect(parsePastedAtlasJson(json)).toEqual({ value: payload, repaired: false });
  });

  it("lê JSON embrulhado em ```json mesmo com ``` dentro das strings", () => {
    expect(parsePastedAtlasJson("```json\n" + json + "\n```")).toEqual({ value: payload, repaired: false });
  });

  it("aceita texto da IA antes e depois do bloco cercado", () => {
    const text = "Aqui está o pacote:\n\n```json\n" + json + "\n```\n\nBons estudos!";
    expect(parsePastedAtlasJson(text).value).toEqual(payload);
  });

  it("aceita cerca sem linguagem", () => {
    expect(parsePastedAtlasJson("```\n" + json + "\n```").value).toEqual(payload);
  });

  it("continua reparando LaTeX com barra única", () => {
    const raw = String.raw`{"format":"atlas-ai-v1","version":1,"notes":"$\sqrt{2}$"}`;
    const { value, repaired } = parsePastedAtlasJson(raw);
    expect(repaired).toBe(true);
    expect(value).toEqual({ format: "atlas-ai-v1", version: 1, notes: String.raw`$\sqrt{2}$` });
  });

  it("recusa texto que não é JSON", () => {
    expect(() => parsePastedAtlasJson("isso não é json")).toThrow();
    expect(() => parsePastedAtlasJson("```python\nprint(1)\n```")).toThrow();
  });
});
