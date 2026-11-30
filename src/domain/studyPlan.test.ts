import { describe, expect, it } from "vitest";
import { distributeContents, pendingCount } from "./studyPlan";

describe("distributeContents", () => {
  it("distribui entre hoje e a data alvo", () => {
    const start = new Date("2026-03-01T12:00:00");
    const result = distributeContents(["a", "b", "c"], "2026-03-05", start);
    expect(result).toHaveLength(3);
    expect(result[0].scheduledDate).toBe("2026-03-01");
    expect(result[2].scheduledDate).toBe("2026-03-05");
  });

  it("funciona com um único conteúdo", () => {
    const result = distributeContents(["only"], "2026-03-10", new Date("2026-03-01T12:00:00"));
    expect(result[0].scheduledDate).toBe("2026-03-01");
  });
});

describe("pendingCount", () => {
  it("conta status", () => {
    expect(
      pendingCount([{ status: "pending" }, { status: "done" }, { status: "pending" }]),
    ).toEqual({ pending: 2, done: 1, total: 3 });
  });
});
