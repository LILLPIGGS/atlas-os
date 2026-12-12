import { describe, expect, it } from "vitest";
import type { Content } from "@/types/models";
import {
  applySelectionToRaw,
  contentsInScope,
  describeMultiContentRequest,
  distributeExercises,
  effectiveSelection,
  parseQuantity,
  selectionRefs,
  toggleSelection,
  totalOf,
} from "./exerciseSelection";
import { buildAtlasPrompt } from "./atlasContract";
import { parseAtlasPayload } from "./atlasFormat";
import { pruneDanglingRefs, validateAtlasRefs } from "./atlasRefs";
import type { AiDestination } from "./aiDestination";

const content = (id: string, unitId: string | null, position: number, extra: Partial<Content> = {}): Content => ({
  id,
  subjectId: "s",
  unitId,
  title: `Conteúdo ${id}`,
  difficulty: 3,
  priority: 3,
  position,
  mastery: "not_started",
  createdAt: "1",
  ...extra,
} as Content);

// Disciplina com duas unidades e um conteúdo sem unidade.
const SUBJECT = [
  content("b", "u1", 1),
  content("a", "u1", 0, { summaryMd: "Resumo de A com fórmula $x^2$." }),
  content("c", "u2", 0, { notesMd: "Anotações de C." }),
  content("d", null, 5),
  content("x", "u1", 2, { deletedAt: "2" }),
];

describe("seleção de conteúdos", () => {
  it("escopo: unidade ou disciplina inteira, na ordem do Atlas, sem itens da lixeira", () => {
    expect(contentsInScope(SUBJECT, "u1").map((c) => c.id)).toEqual(["a", "b"]);
    expect(contentsInScope(SUBJECT, "u2").map((c) => c.id)).toEqual(["c"]);
    // Ordem das unidades primeiro (u1, u2), conteúdo sem unidade no fim.
    expect(contentsInScope(SUBJECT, undefined, ["u1", "u2"]).map((c) => c.id)).toEqual(["a", "b", "c", "d"]);
    expect(contentsInScope(SUBJECT, undefined, ["u2", "u1"]).map((c) => c.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("um conteúdo específico", () => {
    const scope = contentsInScope(SUBJECT);
    expect(effectiveSelection("single", scope, ["b", "c"], "c")).toEqual(["c"]);
    expect(effectiveSelection("single", scope, [], "fora")).toEqual([]);
  });

  it("vários conteúdos: só os marcados, na ordem do escopo, nunca fora do escopo", () => {
    const scope = contentsInScope(SUBJECT, "u1");
    let picked: string[] = [];
    picked = toggleSelection(picked, "b");
    picked = toggleSelection(picked, "c"); // de outra unidade
    picked = toggleSelection(picked, "a");
    expect(effectiveSelection("multiple", scope, picked)).toEqual(["a", "b"]);
    picked = toggleSelection(picked, "b");
    expect(effectiveSelection("multiple", scope, picked)).toEqual(["a"]);
  });

  it("todos os conteúdos da disciplina (várias unidades) ou da unidade", () => {
    expect(effectiveSelection("all", contentsInScope(SUBJECT), [])).toEqual(["a", "c", "b", "d"]);
    expect(effectiveSelection("all", contentsInScope(SUBJECT, "u2"), [])).toEqual(["c"]);
  });

  it("disciplina sem conteúdos: nada selecionado, sem referências", () => {
    const scope = contentsInScope([]);
    expect(effectiveSelection("all", scope, [])).toEqual([]);
    expect(selectionRefs([], scope)).toEqual([]);
    expect(distributeExercises(8, [], "total").size).toBe(0);
  });

  it("referências sel-N estáveis na ordem da seleção", () => {
    const scope = contentsInScope(SUBJECT);
    expect(selectionRefs(["a", "c"], scope)).toEqual([
      { ref: "sel-1", contentId: "a", title: "Conteúdo a" },
      { ref: "sel-2", contentId: "c", title: "Conteúdo c" },
    ]);
  });
});

describe("distribuição dos exercícios", () => {
  const refs = selectionRefs(["a", "b", "c"], contentsInScope(SUBJECT));

  it("a quantidade é o total da sessão, equilibrada (diferença máxima de 1)", () => {
    for (const q of [1, 2, 3, 7, 8, 10, 31]) {
      const d = distributeExercises(q, refs, "total");
      expect(totalOf(d)).toBe(q);
      const values = [...d.values()];
      expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1);
    }
    expect([...distributeExercises(10, refs, "total").values()]).toEqual([4, 3, 3]);
  });

  it("menos exercícios que conteúdos: os primeiros recebem 1", () => {
    expect([...distributeExercises(2, refs, "total").values()]).toEqual([1, 1, 0]);
  });

  it("por conteúdo só quando escolhido", () => {
    const d = distributeExercises(4, refs, "per_content");
    expect([...d.values()]).toEqual([4, 4, 4]);
    expect(totalOf(d)).toBe(12);
  });

  it("limites: quantidade inválida vira 8; máximo de 200", () => {
    expect(parseQuantity("abc")).toBe(8);
    expect(parseQuantity("0")).toBe(8);
    expect(parseQuantity("12")).toBe(12);
    expect(parseQuantity("999")).toBe(200);
    expect(totalOf(distributeExercises(999, refs, "total"))).toBe(200);
    expect(totalOf(distributeExercises(150, refs, "per_content"))).toBeLessThanOrEqual(200);
  });
});

describe("prompt com vários conteúdos", () => {
  const scope = contentsInScope(SUBJECT);
  const refs = selectionRefs(["a", "c", "d"], scope);
  const dest: AiDestination = {
    placement: "existing_subject",
    courseId: "co",
    courseName: "Engenharia",
    subjectId: "s",
    subjectName: "Química",
    contents: refs,
  };

  it("lista os conteúdos com referências, total da sessão, distribuição e material de referência", () => {
    const prompt = buildAtlasPrompt({
      mode: "exercises_only",
      vars: { nivel: "difícil", quantidade: "7" },
      destination: dest,
      selection: { scope, quantityMode: "total" },
    });
    expect(prompt).toContain("CONTEÚDOS SELECIONADOS (3)");
    expect(prompt).toContain('sel-1 — "Conteúdo a" → 3 exercícios');
    expect(prompt).toContain('sel-2 — "Conteúdo c" → 2 exercícios');
    expect(prompt).toContain("7 exercícios NO TOTAL");
    expect(prompt).toContain("Dificuldade pedida: difícil");
    expect(prompt).toContain("equilibrada");
    expect(prompt).toContain("relacionem conteúdos diferentes");
    expect(prompt).toContain("Resumo de A com fórmula $x^2$.");
    expect(prompt).toContain("Anotações de C.");
    expect(prompt).not.toContain("Quantidade sugerida");
    // IDs reais não vão para a IA no bloco da seleção nem no eco do destino.
    expect(prompt).not.toMatch(/contentId="a"/);
    expect(prompt).toContain('"ref": "sel-1"');
  });

  it("por conteúdo, quando escolhido", () => {
    const prompt = buildAtlasPrompt({
      mode: "exercises_only",
      vars: { quantidade: "4" },
      destination: dest,
      selection: { scope, quantityMode: "per_content" },
    });
    expect(prompt).toContain("4 exercícios POR CONTEÚDO (total 12)");
  });

  it("um conteúdo específico continua com o prompt de antes", () => {
    const single: AiDestination = { ...dest, placement: "existing_content", contentId: "a", contentTitle: "Conteúdo a", contents: undefined };
    const prompt = buildAtlasPrompt({ mode: "exercises_only", vars: { quantidade: "5" }, destination: single, selection: { scope, quantityMode: "total" } });
    expect(prompt).not.toContain("CONTEÚDOS SELECIONADOS (");
    expect(prompt).toContain("Quantidade sugerida: 5");
    expect(prompt).toContain('contentId=a');
  });
});

describe("resposta da IA com a seleção", () => {
  const refs = selectionRefs(["a", "c"], contentsInScope(SUBJECT));
  const answer = {
    format: "atlas-ai-v1",
    version: 1,
    destination: { contents: [{ ref: "sel-1", title: "Conteúdo a" }, { ref: "sel-2", title: "Conteúdo c" }] },
    exercises: [
      { title: "Q1", stemMd: "?", kind: "discursive", contentRef: "sel-1" },
      { title: "Q2", stemMd: "?", kind: "discursive", contentRef: "sel-2", contentRefs: ["sel-1", "sel-2"] },
    ],
  };

  it("a seleção da tela (com IDs reais) entra no destino e as referências validam", () => {
    const r = applySelectionToRaw(answer, refs);
    expect(r.ok).toBe(true);
    const parsed = parseAtlasPayload((r as { value: unknown }).value);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.destination?.contents?.map((c) => c.contentId)).toEqual(["a", "c"]);
    expect(validateAtlasRefs(parsed.data)).toBeNull();
    // Depois de filtrar seções, as referências da seleção são mantidas.
    const pruned = pruneDanglingRefs(parsed.data);
    expect(pruned.exercises?.[1]).toMatchObject({ contentRef: "sel-2", contentRefs: ["sel-2", "sel-1"] });
  });

  it("sem a seleção, sel-N é referência desconhecida (pacote antigo continua recusando)", () => {
    const { destination: _ignored, ...rest } = answer;
    const parsed = parseAtlasPayload(rest);
    expect(parsed.ok).toBe(false);
  });

  it("seleção diferente da que gerou o prompt é recusada", () => {
    const other = selectionRefs(["c", "a"], contentsInScope(SUBJECT));
    const r = applySelectionToRaw(answer, other);
    expect(r.ok).toBe(false);
    expect(applySelectionToRaw(answer, refs.slice(0, 1)).ok).toBe(false);
  });

  it("resposta sem eco da seleção é aceita com a seleção atual", () => {
    const { destination: _ignored, ...rest } = answer;
    const r = applySelectionToRaw(rest, refs);
    expect(r.ok).toBe(true);
  });

  it("referência duplicada entre a seleção e um conteúdo novo é recusada", () => {
    const r = applySelectionToRaw({ ...answer, contents: [{ title: "Novo", ref: "sel-1" }] }, refs);
    const parsed = parseAtlasPayload((r as { value: unknown }).value);
    expect(parsed.ok).toBe(false);
  });

  it("o bloco do prompt sem conteúdos selecionados fica vazio", () => {
    expect(describeMultiContentRequest({ refs: [], scope: [], quantity: 5, quantityMode: "total", material: "exercises" })).toBe("");
  });
});

describe("CDX-016 — limite de conteúdos por geração", () => {
  it("aceita até 40 e recusa a partir de 41 com orientação", async () => {
    const { selectionLimitMessage } = await import("./exerciseSelection");
    expect(selectionLimitMessage(40)).toBeNull();
    expect(selectionLimitMessage(41)).toMatch(/limite por geração é 40/);
  });
});
