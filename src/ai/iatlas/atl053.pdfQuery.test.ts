/**
 * ATL-053 — pergunta em linguagem natural sobre um PDF indexado.
 * Cenário reproduzido pelo Codex no app isolado: um PDF sintético de uma página, sem anotações;
 * "polaridade sintetica" encontra e cita a página 1, mas
 * "Busque no meu PDF a frase sobre polaridade sintetica" respondia que não havia material.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const segments = [
  {
    id: "seg-pdf-1",
    libraryItemId: "lib-sint",
    pageNumber: 1,
    content:
      "Documento de teste do Atlas. A polaridade sintetica ocorre quando dois atomos ficticios dividem eletrons de forma desigual. Este trecho existe apenas para validar a busca local.",
    subjectId: null as string | null,
    documentTitle: "PDF sintetico",
  },
];

const state = { contents: [] as unknown[], segmentQueries: [] as string[] };

vi.mock("@/services/api", () => ({
  api: {
    listCourses: async () => [],
    listSubjects: async () => [],
    listUnits: async () => [],
    listContents: async () => state.contents,
    getContent: async () => null,
    // Mesmo contrato do host (document_search.rs): termos já em radical, casamento por prefixo sem acento.
    searchDocumentSegments: async (input: { query: string }) => {
      state.segmentQueries.push(input.query);
      const terms = input.query.split(/\s+/).filter((t) => t.length >= 3);
      return segments.filter((s) =>
        terms.some((t) =>
          fold(s.content)
            .split(/[^\p{L}\p{N}]+/u)
            .some((w) => w.startsWith(t)),
        ),
      );
    },
    searchKnowledgeVectors: async () => [],
  },
}));

vi.mock("@/ai/credentials", () => ({
  getAiSecrets: async () => ({
    iatlasEngine: "local",
    allowExternalReasoning: false,
    openaiConfigured: false,
    anthropicConfigured: false,
  }),
  streamOpenAiViaHost: async () => {
    throw new Error("rede desligada");
  },
  streamAnthropicViaHost: async () => {
    throw new Error("rede desligada");
  },
}));

import { runAssistantTurn } from "@/ai/orchestrator";
import { topicTerms } from "./text/ptText";

const ask = (q: string) =>
  runAssistantTurn({ assistant: "iatlas", userMessage: q, history: [], scope: { mode: "all" } });

// Trechos de PDF aparecem como fonte "library", com a página citada.
const pdfSources = (r: Awaited<ReturnType<typeof ask>>) =>
  (r.sources ?? []).filter((s) => s.type === "library");
const citesPage1 = (r: Awaited<ReturnType<typeof ask>>) => pdfSources(r).some((s) => s.page === 1);

beforeEach(() => {
  state.contents = [];
  state.segmentQueries = [];
});

describe("ATL-053 — pergunta natural sobre o PDF", () => {
  it("termos isolados encontram e citam a página 1 (linha de base)", async () => {
    const r = await ask("polaridade sintetica");
    expect(citesPage1(r)).toBe(true);
    expect(r.content).toMatch(/polaridade sintetica ocorre/i);
  });

  it.each([
    "Busque no meu PDF a frase sobre polaridade sintetica",
    "Procure no documento o trecho sobre polaridade sintética",
    "encontre no meu pdf a parte que fala de polaridade sintetica",
    "O que o PDF diz sobre polaridade sintética?",
  ])("pergunta completa também encontra o trecho: %s", async (q) => {
    const r = await ask(q);
    expect(citesPage1(r)).toBe(true);
    expect(r.content).toMatch(/polaridade sintetica ocorre/i);
    // A busca no índice do host recebe só o assunto, não as palavras do pedido.
    expect(state.segmentQueries.at(-1)).toBe("polar sintet");
  });

  it("palavras do pedido não viram assunto da busca", () => {
    const stems = topicTerms("Busque no meu PDF a frase sobre polaridade sintetica").map((t) => t.surface);
    expect(stems).toEqual(["polaridade", "sintetica"]);
  });

  it("sem evidência não inventa: assunto ausente do PDF continua sem resposta", async () => {
    const r = await ask("Busque no meu PDF a frase sobre relatividade geral");
    expect(pdfSources(r)).toEqual([]);
    expect(r.content).not.toMatch(/polaridade/i);
  });

  it("'frase' continua sendo assunto quando é o tema (Português)", () => {
    expect(topicTerms("o que é frase nominal").map((t) => t.surface)).toContain("frase");
  });
});
