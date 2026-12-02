/**
 * 0.5.2.6 — atlas-ai-v1 com referências locais e relações: validação, compatibilidade com
 * JSON antigo, remoção segura ao desmarcar seções e o que o prompt pede à IA externa.
 * A gravação real (IDs, transação, destino) é testada no host: import_relations_tests.rs.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseAtlasPayload, summarizeAtlasPayload, buildImportTree, type AtlasAiPayload } from "./atlasFormat";
import { pruneDanglingRefs } from "./atlasRefs";
import { buildAtlasPrompt } from "./atlasContract";
import { buildDoubtMaterialPrompt } from "./studyDoubts";

const example = JSON.parse(
  readFileSync(resolve(__dirname, "../../docs/examples/atlas-ai-v1-relacoes.json"), "utf8"),
);

function parsed(raw: unknown): AtlasAiPayload {
  const r = parseAtlasPayload(raw);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

function errorOf(raw: unknown): string {
  const r = parseAtlasPayload(raw);
  if (r.ok) throw new Error("deveria ter sido recusado");
  return r.error;
}

const clone = () => JSON.parse(JSON.stringify(example));

describe("atlas-ai-v1 — referências locais", () => {
  it("o exemplo documentado é válido e a prévia mostra mapas e relações", () => {
    const data = parsed(example);
    const s = summarizeAtlasPayload(data);
    expect(s).toMatchObject({ contents: 2, exercises: 2, flashcards: 1, mindMaps: 1, relations: 2 });
    expect(buildImportTree(data)).toEqual(
      expect.arrayContaining(["Mapas mentais: 1", "Relações entre materiais: 2"]),
    );
  });

  it("JSON antigo, sem nenhuma referência, continua válido", () => {
    const data = parsed({
      format: "atlas-ai-v1",
      version: 1,
      contents: [{ title: "Geometria" }],
      exercises: [{ title: "Q", stemMd: "?", kind: "discursive", contentTitle: "Geometria" }],
    });
    expect(summarizeAtlasPayload(data)).toMatchObject({ mindMaps: 0, relations: 0 });
  });

  it("contentRef desconhecido é recusado com o caminho do problema", () => {
    const bad = clone();
    bad.exercises[1].contentRef = "c-nao-existe";
    expect(errorOf(bad)).toMatch(/exercises\[1\].*c-nao-existe/);
  });

  it("referência repetida é recusada", () => {
    const bad = clone();
    bad.flashcards[0].ref = "e-tendencia";
    expect(errorOf(bad)).toMatch(/duplicada "e-tendencia"/);
  });

  it("relação: ponta inexistente, auto-relação ou tipo inventado são recusados", () => {
    const a = clone();
    a.relations[0].to = "x";
    expect(errorOf(a)).toMatch(/relations\[0\].*"x"/);
    const b = clone();
    b.relations[0].to = "c-eletroneg";
    expect(errorOf(b)).toMatch(/ele mesmo/);
    const c = clone();
    c.relations[0].relation = "inventada";
    expect(errorOf(c)).toMatch(/não é suportado/);
  });

  it("mapa mental sem rótulo ou fundo demais é recusado", () => {
    const a = clone();
    a.mindMaps[0].branches[0].label = " ";
    expect(errorOf(a)).toMatch(/label/);
    const deep: Record<string, unknown> = { label: "6" };
    let node = deep;
    for (let i = 5; i >= 1; i--) node = { label: String(i), children: [node] };
    const b = clone();
    b.mindMaps[0].branches = [node];
    expect(errorOf(b)).toMatch(/profundidade/);
  });

  it("referência local nunca é tratada como ID: o pacote não recebe ids inventados", () => {
    const data = parsed(example);
    expect(JSON.stringify(data)).not.toMatch(/"contentId"/);
  });
});

describe("atlas-ai-v1 — desmarcar seções na prévia", () => {
  it("sem os conteúdos, os materiais perdem o contentRef e as relações com eles saem", () => {
    const data = parsed(example);
    const pruned = pruneDanglingRefs({ ...data, contents: undefined });
    expect(pruned.exercises?.every((e) => !("contentRef" in e) && !("contentRefs" in e))).toBe(true);
    expect(pruned.mindMaps?.[0]).not.toHaveProperty("contentRef");
    // a relação entre exercício e flashcard continua; a de pré-requisito entre conteúdos sai
    expect(pruned.relations).toEqual([{ from: "e-tendencia", to: "f-pauling", relation: "review" }]);
    expect(parseAtlasPayload(pruned).ok).toBe(true);
  });

  it("sem os flashcards, a relação com o flashcard sai e o resto fica intacto", () => {
    const data = parsed(example);
    const pruned = pruneDanglingRefs({ ...data, flashcards: undefined });
    expect(pruned.relations?.map((r) => r.relation)).toEqual(["prerequisite"]);
    expect(pruned.exercises?.[0].contentRef).toBe("c-eletroneg");
  });

  it("contentRefs parcialmente válidos mantêm só os existentes, sem redirecionar", () => {
    const data = parsed(example);
    const one = pruneDanglingRefs({
      ...data,
      contents: data.contents?.filter((c) => c.ref === "c-polaridade"),
      relations: [],
    });
    expect(one.flashcards?.[0].contentRef).toBe("c-polaridade");
    expect(one.flashcards?.[0]).not.toHaveProperty("contentRefs");
    expect(one.exercises?.[0]).not.toHaveProperty("contentRef");
  });
});

describe("prompt para IA externa (ChatGPT/Claude)", () => {
  const dest = { placement: "existing_unit" as const, courseId: "co", subjectId: "quim", unitId: "u1", subjectName: "Química", unitName: "Polaridade" };

  it("modalidades de material pedem materiais relacionados com referências locais", () => {
    const p = buildAtlasPrompt({ mode: "unit", vars: {}, destination: dest });
    expect(p).toMatch(/NUNCA invente IDs do banco de dados/);
    expect(p).toMatch(/contentRef/);
    expect(p).toMatch(/Materiais relacionados/);
    expect(p).toMatch(/"relations"/);
    expect(p).toMatch(/mindMaps/);
  });

  it("modalidade só de resumo não recebe o guia de materiais", () => {
    const p = buildAtlasPrompt({ mode: "summaries_only", vars: {}, destination: dest });
    expect(p).not.toMatch(/Materiais relacionados \(obrigatório/);
    expect(p).toMatch(/NUNCA invente IDs/); // a regra geral vale sempre
  });

  it("material para uma dúvida pede âncora no trecho", () => {
    const p = buildDoubtMaterialPrompt(
      { id: "d", section: "notes", selectedText: "tendência periódica", priority: 2, status: "pending", createdAt: "1", updatedAt: "1", contentId: "c1", subjectId: "quim" },
      { contentTitle: "Eletronegatividade" },
    );
    expect(p).toContain('"anchor": { "section": "notes", "text": "tendência periódica" }');
    expect(p).toMatch(/Não invente outros IDs/);
  });
});
