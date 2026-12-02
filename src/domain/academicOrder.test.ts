import { describe, expect, it } from "vitest";
import { neighborsOf, sortByAcademicOrder } from "./academicOrder";

const list = [
  { id: "z", title: "A — primeiro em ordem alfabética", position: 2, createdAt: "2026-01-01" },
  { id: "b", title: "Polaridade molecular", position: 1, createdAt: "2026-01-03" },
  { id: "a", title: "Eletronegatividade", position: 0, createdAt: "2026-01-05" },
  { id: "c", title: "Empate de posição, criado antes", position: 1, createdAt: "2026-01-02" },
];

describe("navegação entre conteúdos — ordem acadêmica real", () => {
  it("ordena por posição e data de criação, nunca pelo nome ou id", () => {
    expect(sortByAcademicOrder(list).map((c) => c.id)).toEqual(["a", "c", "b", "z"]);
  });

  it("anterior e próximo, com limites no primeiro e no último", () => {
    const ordered = sortByAcademicOrder(list);
    expect(neighborsOf(ordered, "a")).toMatchObject({ index: 0, previous: null, next: { id: "c" } });
    expect(neighborsOf(ordered, "b")).toMatchObject({ previous: { id: "c" }, next: { id: "z" } });
    expect(neighborsOf(ordered, "z")).toMatchObject({ index: 3, next: null });
    expect(neighborsOf(ordered, "x")).toEqual({ index: -1, previous: null, next: null });
  });

  it("não altera a lista original", () => {
    const copy = [...list];
    sortByAcademicOrder(list);
    expect(list).toEqual(copy);
  });
});
