import { describe, expect, it } from "vitest";
import {
  answer,
  checkChoice,
  choicesOf,
  initialItemStates,
  nextUnanswered,
  progressOf,
  ratingOutcome,
  resultActions,
  visit,
} from "./sessionRunner";

const ids = ["a", "b", "c"];

describe("executor de sessão — progresso", () => {
  it("visitados, respondidos e pulados são contados separadamente", () => {
    let st = initialItemStates(ids);
    st = visit(st, "a");
    st = answer(st, "a", "correct");
    st = visit(st, "b"); // visto e deixado sem resposta = pulado
    st = visit(st, "c");
    const p = progressOf(ids, st, "c");
    expect(p).toMatchObject({ total: 3, visited: 3, answered: 1, skipped: 1, correct: 1, wrong: 0, remaining: 2 });
  });

  it("pular não é erro; pular tudo não é acerto", () => {
    let st = initialItemStates(ids);
    for (const id of ids) st = visit(st, id);
    const p = progressOf(ids, st);
    expect(p.wrong).toBe(0);
    expect(p.correct).toBe(0);
    expect(p.skipped).toBe(3);
  });

  it("voltar a um item respondido não permite avaliar de novo", () => {
    let st = initialItemStates(ids);
    st = answer(st, "a", "wrong", "again");
    const again = answer(st, "a", "correct", "easy");
    expect(again).toBe(st);
    expect(again.a).toMatchObject({ outcome: "wrong", rating: "again" });
  });

  it("retomar após recarregar usa as respostas gravadas", () => {
    const st = initialItemStates(ids, [{ itemId: "b", outcome: "wrong", rating: "again" }, { itemId: "zz", outcome: "correct" }]);
    expect(st.b).toMatchObject({ visited: true, outcome: "wrong" });
    expect(st).not.toHaveProperty("zz");
    expect(nextUnanswered(ids, st, 1)).toBe(2);
    expect(nextUnanswered(ids, answer(answer(st, "a", "correct"), "c", "correct"), 0)).toBe(-1);
  });

  it("Errei é erro; Difícil, Bom e Fácil são acerto", () => {
    expect(ratingOutcome("again")).toBe("wrong");
    expect(["hard", "good", "easy"].map((r) => ratingOutcome(r as "hard"))).toEqual(["correct", "correct", "correct"]);
  });
});

describe("executor de sessão — correção de exercícios", () => {
  it("múltipla escolha usa o gabarito das alternativas", () => {
    const e = {
      kind: "multiple_choice",
      optionsJson: JSON.stringify([
        { id: "A", text: "1", correct: false },
        { id: "B", text: "2", correct: true },
      ]),
      answerMd: null,
    };
    expect(checkChoice(e, "B")).toBe(true);
    expect(checkChoice(e, "A")).toBe(false);
  });

  it("verdadeiro/falso lê a resposta cadastrada", () => {
    const e = { kind: "true_false", optionsJson: null, answerMd: "Falso — o raio diminui." };
    expect(choicesOf(e).map((o) => o.correct)).toEqual([false, true]);
    expect(checkChoice(e, "F")).toBe(true);
  });

  it("sem gabarito não inventa correção (autoavaliação)", () => {
    expect(checkChoice({ kind: "multiple_choice", optionsJson: "[{\"id\":\"A\",\"text\":\"x\"}]", answerMd: null }, "A")).toBeNull();
    expect(checkChoice({ kind: "multiple_choice", optionsJson: "{quebrado", answerMd: null }, "A")).toBeNull();
  });
});

describe("executor de sessão — opções ao final", () => {
  const base = { relatedExercises: 2, relatedFlashcards: 3, hasNextContent: true };

  it("exercícios com erro: revisar flashcards em destaque, rever o conteúdo, continuar e voltar", () => {
    const a = resultActions({ ...base, summary: { kind: "exercises", contentId: "c1", wrong: 1, answered: 3 } });
    expect(a.map((x) => x.id)).toEqual(["review_flashcards", "review_mistakes", "next_content", "back_to_notes"]);
    expect(a.find((x) => x.primary)?.id).toBe("review_flashcards");
  });

  it("sem erros: continuar para o próximo conteúdo é o destaque", () => {
    const a = resultActions({ ...base, summary: { kind: "exercises", contentId: "c1", wrong: 0, answered: 3 } });
    expect(a.find((x) => x.primary)?.id).toBe("next_content");
    expect(a.map((x) => x.id)).not.toContain("review_mistakes");
  });

  it("não cria ida-e-volta infinita entre exercícios e flashcards", () => {
    const a = resultActions({ ...base, after: "exercises", summary: { kind: "flashcards", contentId: "c1", wrong: 0, answered: 3 } });
    expect(a.map((x) => x.id)).not.toContain("practice_exercises");
  });

  it("último conteúdo da unidade: sem 'próximo'", () => {
    const a = resultActions({ ...base, hasNextContent: false, summary: { kind: "flashcards", contentId: "c1", wrong: 0, answered: 1 } });
    expect(a.map((x) => x.id)).toEqual(["practice_exercises", "back_to_notes"]);
  });

  it("revisão geral (sem conteúdo): só volta à lista", () => {
    const a = resultActions({ ...base, summary: { kind: "flashcards", contentId: null, wrong: 2, answered: 5 } });
    expect(a.map((x) => x.id)).toEqual(["back_to_list"]);
  });
});
