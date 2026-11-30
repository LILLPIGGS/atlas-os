import { describe, expect, it } from "vitest";
import { scoreReviewPriority, suggestReviews, weightedAverage } from "./mastery";
import type { Content } from "@/types/models";

const base = (over: Partial<Content> = {}): Content => ({
  id: "1",
  subjectId: "s",
  title: "Derivadas",
  difficulty: 3,
  priority: 3,
  mastery: "needs_review",
  createdAt: "",
  updatedAt: "",
  ...over,
});

describe("scoreReviewPriority", () => {
  it("prioriza needs_review e baixa confiança", () => {
    const a = scoreReviewPriority(base({ confidence: 1 }), { daysSinceReview: 20 });
    const b = scoreReviewPriority(
      base({ mastery: "mastered", confidence: 5, difficulty: 1, priority: 1 }),
      { daysSinceReview: 1 },
    );
    expect(a.score).toBeGreaterThan(b.score);
    expect(a.reasons.length).toBeGreaterThan(0);
  });

  it("aumenta score perto de avaliação", () => {
    const far = scoreReviewPriority(base({ mastery: "understood" }), { daysToAssessment: 30 });
    const near = scoreReviewPriority(base({ mastery: "understood" }), { daysToAssessment: 2 });
    expect(near.score).toBeGreaterThan(far.score);
  });
});

describe("suggestReviews", () => {
  it("ordena e limita", () => {
    const list = suggestReviews(
      [
        base({ id: "a", mastery: "mastered", priority: 1 }),
        base({ id: "b", mastery: "needs_review", priority: 5 }),
        base({ id: "c", mastery: "not_started" }),
      ],
      {},
      2,
    );
    expect(list).toHaveLength(2);
    expect(list[0].contentId).toBe("b");
  });
});

describe("weightedAverage", () => {
  it("calcula média ponderada em escala 0-10", () => {
    const avg = weightedAverage([
      { score: 8, weight: 2, maxScore: 10 },
      { score: 6, weight: 1, maxScore: 10 },
    ]);
    expect(avg).toBeCloseTo((16 + 6) / 3, 5);
  });

  it("retorna null sem notas", () => {
    expect(weightedAverage([])).toBeNull();
  });
});
