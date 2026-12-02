import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ reviewFlashcard: vi.fn(), recordAttempt: vi.fn() }));
vi.mock("@/services/api", () => ({ api }));

import { browserSessionBackend as b } from "./studySessionBackend";

beforeEach(() => {
  api.reviewFlashcard.mockReset().mockResolvedValue({});
  api.recordAttempt.mockReset().mockResolvedValue({});
});

describe("sessão no modo navegador (sem host)", () => {
  it("registra revisões, não duplica e nunca diz que concedeu Dominado", async () => {
    expect(b.appliesMastery).toBe(false);
    const s = await b.start("flashcards", "c1", ["f1", "f1", "f2"]);
    expect(s.itemIds).toEqual(["f1", "f2"]);
    expect((await b.answer({ sessionId: s.id, itemId: "f1", rating: "good" })).outcome).toBe("correct");
    expect((await b.answer({ sessionId: s.id, itemId: "f1", rating: "again" })).duplicate).toBe(true);
    expect(api.reviewFlashcard).toHaveBeenCalledTimes(1);
    await b.answer({ sessionId: s.id, itemId: "f2", rating: "easy" });
    const sum = await b.finish(s.id, false);
    expect(sum).toMatchObject({ correct: 2, wrong: 0, skipped: 0, grantedMastery: false, status: "completed" });
    await expect(b.answer({ sessionId: s.id, itemId: "f2", rating: "good" })).rejects.toThrow(/encerrada/);
    expect(await b.finish(s.id, true)).toBe(sum); // encerrar de novo não muda nada
  });

  it("exercícios exigem acerto/erro; item fora da sessão é recusado; sessão vazia não abre", async () => {
    const s = await b.start("exercises", "c1", ["e1"]);
    await expect(b.answer({ sessionId: s.id, itemId: "e1" })).rejects.toThrow();
    await expect(b.answer({ sessionId: s.id, itemId: "zz", isCorrect: true })).rejects.toThrow(/não faz parte/);
    expect((await b.answer({ sessionId: s.id, itemId: "e1", isCorrect: false })).outcome).toBe("wrong");
    expect(api.recordAttempt).toHaveBeenCalledWith({ exerciseId: "e1", answerGiven: undefined, isCorrect: false });
    await expect(b.start("exercises", "c1", [])).rejects.toThrow(/Não há materiais/);
  });
});
