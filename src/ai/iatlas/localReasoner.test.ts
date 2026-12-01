import { describe, expect, it } from "vitest";
import { reasonLocally } from "./localReasoner";
import type { RetrievedBundle } from "./knowledgeEngine";

function bundle(partial: Partial<RetrievedBundle>): RetrievedBundle {
  return {
    query: "",
    courses: [],
    subjects: [],
    units: [],
    contents: [],
    sources: [],
    contextText: "",
    ...partial,
  };
}

describe("IATLAS localReasoner", () => {
  it("lista disciplinas quando perguntado", () => {
    const ans = reasonLocally(
      bundle({
        query: "Quais disciplinas estou estudando?",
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
  });

  it("recusa quando não há material", () => {
    const ans = reasonLocally(bundle({ query: "explique quarks" }));
    expect(ans.grounded).toBe(false);
    expect(ans.content.toLowerCase()).toContain("não encontrei");
  });
});
