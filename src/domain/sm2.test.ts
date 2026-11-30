import { describe, expect, it } from "vitest";
import { applySm2, isDue } from "./sm2";

describe("applySm2", () => {
  it("reinicia intervalo ao errar", () => {
    const next = applySm2(
      { easeFactor: 2.5, intervalDays: 10, repetitions: 4, lapses: 0 },
      "again",
      new Date("2026-11-30T12:00:00Z"),
    );
    expect(next.repetitions).toBe(0);
    expect(next.lapses).toBe(1);
    expect(next.intervalDays).toBe(1);
  });

  it("aumenta intervalo em bom", () => {
    const first = applySm2(
      { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 },
      "good",
      new Date("2026-11-30T12:00:00Z"),
    );
    expect(first.repetitions).toBe(1);
    const second = applySm2(first, "good", new Date("2026-12-01T12:00:00Z"));
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBeGreaterThanOrEqual(first.intervalDays);
  });
});

describe("isDue", () => {
  it("considera sem due como vencido", () => {
    expect(isDue(null)).toBe(true);
  });
});
