import { describe, expect, it } from "vitest";
import { parseAtlasPayload, summarizeAtlasPayload } from "./atlasFormat";

describe("parseAtlasPayload", () => {
  it("aceita payload válido", () => {
    const result = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      exercises: [
        {
          title: "Q1",
          stemMd: "Calcule $2+2$",
          kind: "calculation",
          difficulty: 2,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(summarizeAtlasPayload(result.data).exercises).toBe(1);
    }
  });

  it("rejeita formato inválido", () => {
    const result = parseAtlasPayload({ format: "outro", version: 1 });
    expect(result.ok).toBe(false);
  });
});
