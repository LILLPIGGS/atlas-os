import { describe, expect, it } from "vitest";
import { cosineSimilarity, embedText, lexicalScore } from "./embeddings";

describe("embeddings 0.5.2", () => {
  it("produz vetores normalizados próximos para textos similares", () => {
    const a = embedText("geometria molecular e polaridade das moléculas");
    const b = embedText("polaridade molecular geometria VSEPR");
    const c = embedText("receita de bolo de chocolate com cobertura");
    const simAb = cosineSimilarity(a, b);
    const simAc = cosineSimilarity(a, c);
    expect(simAb).toBeGreaterThan(simAc);
    expect(simAb).toBeGreaterThan(0.1);
  });

  it("lexicalScore conta tokens", () => {
    expect(lexicalScore("geometria molecular polaridade", ["molecular", "polaridade"])).toBe(1);
  });
});
