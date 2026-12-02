import { describe, expect, it } from "vitest";
import { reasonLocally } from "./localReasoner";
import type { RetrievedBundle } from "./knowledgeEngine";
import { classifyIntent } from "./conversationEngine";

function bundle(partial: Partial<RetrievedBundle> & { query: string }): RetrievedBundle {
  const intent = partial.intent ?? classifyIntent(partial.query);
  return {
    intent,
    courses: [],
    subjects: [],
    studyingSubjects: [],
    units: [],
    contents: [],
    studyingContents: [],
    documentHits: [],
    hybridHits: [],
    systemHits: [],
    sources: [],
    contextText: "",
    listedTitles: [],
    versionLabel: "ATLAS 0.5.2 — Knowledge Engine & System Awareness",
    ...partial,
  };
}

describe("IATLAS localReasoner 0.5.1", () => {
  it("responde cumprimento sem fontes", () => {
    const ans = reasonLocally(bundle({ query: "Olá" }));
    expect(ans.grounded).toBe(false);
    expect(ans.content.toLowerCase()).toContain("olá");
    expect(ans.content).not.toMatch(/#[0-9a-f-]{8}/i);
  });

  it("lista disciplinas sem IDs", () => {
    const ans = reasonLocally(
      bundle({
        query: "Quais disciplinas estão cadastradas?",
        subjects: [
          {
            id: "s1",
            courseId: "c1",
            name: "Cálculo",
            status: "active",
            createdAt: "",
            updatedAt: "",
          },
        ],
        sources: [{ type: "subject", id: "s1", title: "Cálculo" }],
      }),
    );
    expect(ans.grounded).toBe(true);
    expect(ans.content).toContain("Cálculo");
    expect(ans.content).not.toContain("s1");
    expect(ans.content).not.toContain("`");
  });

  it("separa em estudo de cadastradas", () => {
    const ans = reasonLocally(
      bundle({
        query: "Quais disciplinas estou estudando?",
        subjects: [
          {
            id: "s1",
            courseId: "c1",
            name: "Química",
            status: "active",
            createdAt: "",
            updatedAt: "",
          },
        ],
        studyingSubjects: [],
        studyingContents: [],
        sources: [{ type: "subject", id: "s1", title: "Química" }],
      }),
    );
    expect(ans.content.toLowerCase()).toMatch(/não há conteúdos marcados|cadastradas/);
  });

  it("recusa quando não há material acadêmico", () => {
    const ans = reasonLocally(bundle({ query: "explique quarks coloridos" }));
    expect(ans.grounded).toBe(false);
    expect(ans.content.toLowerCase()).toContain("não encontrei");
  });
});
