import { describe, expect, it } from "vitest";
import { buildDoubtClarifyPrompt, buildDoubtMaterialPrompt } from "./studyDoubts";

const sample = {
  id: "d1",
  section: "notes",
  selectedText: "oração subordinada adverbial",
  question: "Quando usar a vírgula?",
  priority: 3,
  status: "pending",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

describe("studyDoubts prompts", () => {
  it("gera prompt de esclarecimento sem JSON", () => {
    const p = buildDoubtClarifyPrompt(sample, {
      subjectName: "Português",
      contentTitle: "Orações",
    });
    expect(p).toContain("NÃO produza JSON");
    expect(p).toContain("oração subordinada adverbial");
    expect(p).toContain("Português");
  });

  it("gera prompt de material atlas-ai-v1 com contentId", () => {
    const p = buildDoubtMaterialPrompt(
      { ...sample, contentId: "c1", subjectId: "s1" },
      { contentId: "c1", subjectId: "s1", contentTitle: "Orações" },
    );
    expect(p).toContain("atlas-ai-v1");
    expect(p).toContain("contentId=c1");
  });
});
