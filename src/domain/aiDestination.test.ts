import { describe, expect, it } from "vitest";
import {
  describeDestinationForPrompt,
  describePackMaterials,
  destinationLevelsForMode,
  formatDestinationPath,
  type AiDestination,
} from "./aiDestination";
import { buildAtlasPrompt } from "./atlasContract";
import { parseAtlasPayload } from "./atlasFormat";

describe("destinationLevelsForMode", () => {
  it("exige curso para disciplina completa", () => {
    const levels = destinationLevelsForMode("full_subject");
    expect(levels.placements).toContain("existing_course");
    expect(levels.needsCourse).toBe(true);
    expect(levels.needsContent).toBe(false);
  });

  it("exige conteúdo para fórmulas", () => {
    const levels = destinationLevelsForMode("formulas_only");
    expect(levels.placements).toEqual(["existing_content"]);
    expect(levels.needsContent).toBe(true);
  });

  it("permite pacote com checkboxes de materiais", () => {
    expect(describePackMaterials(["notes", "formulas"])).toContain("Anotações");
    expect(describePackMaterials(["notes", "formulas"])).toContain("Fórmulas");
  });
});

describe("destination prompt", () => {
  const dest: AiDestination = {
    placement: "existing_course",
    courseId: "c1",
    courseName: "Estudo simulado",
    subjectId: undefined,
    subjectName: undefined,
  };

  it("formata caminho visual", () => {
    expect(
      formatDestinationPath({
        placement: "existing_content",
        courseName: "Estudo simulado",
        subjectName: "Química",
        unitName: "Geometria molecular",
        contentTitle: "Polaridade",
      }),
    ).toBe("Estudo simulado → Química → Geometria molecular → Polaridade");
  });

  it("inclui destino e IDs no prompt de disciplina", () => {
    const prompt = buildAtlasPrompt({
      mode: "full_subject",
      vars: { assuntos: "Química", nivel: "intermediário", quantidade: "5" },
      destination: dest,
    });
    expect(prompt).toContain("Estudo simulado");
    expect(prompt).toContain('courseId="c1"');
    expect(prompt).toContain("Não crie outro curso");
    expect(prompt).toContain('"courseId": "c1"');
  });

  it("instruções de fórmulas amarram contentId", () => {
    const text = describeDestinationForPrompt(
      {
        placement: "existing_content",
        courseName: "Estudo simulado",
        subjectName: "Química",
        unitName: "Geometria molecular",
        contentTitle: "Polaridade",
        contentId: "ct-polar",
        subjectId: "sub-quim",
      },
      "formulas_only",
    );
    expect(text).toContain("Polaridade");
    expect(text).toContain("contentId=ct-polar");
    expect(text).toContain("Não crie novos conteúdos");
  });
});

describe("atlas-ai-v1 destination field", () => {
  it("aceita destination e IDs nos subjects/contents", () => {
    const result = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      destination: {
        courseId: "c1",
        subjectId: "s1",
        placement: "existing_course",
      },
      subjects: [
        {
          name: "Química",
          subjectId: "s1",
          contents: [{ title: "Polaridade", contentId: "ct1", formulasMd: "$\\mu$" }],
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.destination?.courseId).toBe("c1");
      expect(result.data.subjects?.[0].subjectId).toBe("s1");
      expect(result.data.subjects?.[0].contents?.[0].contentId).toBe("ct1");
    }
  });

  it("mantém compatibilidade com JSON antigo sem destination", () => {
    const result = parseAtlasPayload({
      format: "atlas-ai-v1",
      version: 1,
      subjects: [{ name: "Física", contents: [{ title: "MRU", notesMd: "v = Δs/Δt" }] }],
    });
    expect(result.ok).toBe(true);
  });
});
