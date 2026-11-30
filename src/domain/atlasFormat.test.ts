import { describe, expect, it } from "vitest";
import {
  buildImportTree,
  parseAtlasPayload,
  summarizeAtlasPayload,
} from "./atlasFormat";

describe("parseAtlasPayload", () => {
  it("aceita payload válido", () => {
    const result = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      exercises: [
        {
          title: "Q1",
          stemMd: "Calcule $2+2$",
          kind: "calculation",
          difficulty: 2,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(summarizeAtlasPayload(result.data).exercises).toBe(1);
    }
  });

  it("rejeita formato inválido", () => {
    const result = parseAtlasPayload({ format: "outro", version: 1 });
    expect(result.ok).toBe(false);
  });

  it("aceita courses, units e contents aninhados", () => {
    const result = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      courses: [
        {
          name: "Engenharia",
          kind: "formal",
          semesters: [{ name: "2026.1" }],
          subjects: [
            {
              name: "Cálculo II",
              units: [
                {
                  name: "Integrais",
                  description: "Unidade 1",
                  objectivesMd: "Dominar integrais definidas",
                  contents: [
                    {
                      title: "Integrais definidas",
                      summaryMd: "Área sob a curva",
                      formulasMd: "$$\\int_a^b f(x)\\,dx$$",
                    },
                  ],
                },
              ],
              contents: [{ title: "Revisão de limites" }],
            },
          ],
        },
      ],
      subjects: [
        {
          name: "Física I",
          units: [{ name: "Cinemática", contents: [{ title: "MRU" }] }],
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const summary = summarizeAtlasPayload(result.data);
    expect(summary.courses).toBe(1);
    expect(summary.subjects).toBe(2);
    expect(summary.units).toBe(2);
    expect(summary.contents).toBe(3);
  });
});

describe("buildImportTree", () => {
  it("monta linhas hierárquicas com courses e units", () => {
    const parsed = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      courses: [
        {
          name: "Engenharia",
          subjects: [
            {
              name: "Cálculo II",
              units: [
                {
                  name: "Integrais",
                  contents: [{ title: "Definidas" }, { title: "Indefinidas" }],
                },
              ],
            },
          ],
        },
      ],
      subjects: [
        {
          name: "Álgebra",
          contents: [{ title: "Matrizes" }],
          units: [{ name: "Espaços", contents: [{ title: "Base" }] }],
        },
      ],
      exercises: [{ title: "Q1", stemMd: "…", kind: "discursive" }],
      flashcards: [{ frontMd: "a", backMd: "b" }],
      studyPlan: { title: "Plano final" },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const tree = buildImportTree(parsed.data);
    expect(tree).toContain("Curso: Engenharia");
    expect(tree.some((l) => l.includes("Disciplina: Cálculo II"))).toBe(true);
    expect(tree.some((l) => l.includes("Unidade: Integrais (2 conteúdos)"))).toBe(true);
    expect(tree).toContain("Disciplina: Álgebra");
    expect(tree.some((l) => l.includes("Unidade: Espaços (1 conteúdos)"))).toBe(true);
    expect(tree.some((l) => l.includes("Conteúdo: Matrizes"))).toBe(true);
    expect(tree).toContain("Exercícios: 1");
    expect(tree).toContain("Flashcards: 1");
    expect(tree).toContain("Plano: Plano final");
  });
});
