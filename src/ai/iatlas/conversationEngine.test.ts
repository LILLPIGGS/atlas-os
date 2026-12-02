import { describe, expect, it } from "vitest";
import {
  classifyIntent,
  parseListedItems,
  socialReply,
} from "./conversationEngine";

describe("conversationEngine", () => {
  it("classifica cumprimentos sem retrieval", () => {
    const i = classifyIntent("Olá!");
    expect(i.kind).toBe("greeting");
    expect(i.social).toBe(true);
    expect(i.needsRetrieval).toBe(false);
    expect(socialReply("greeting").toLowerCase()).toContain("olá");
  });

  it("diferencia estudar vs listar disciplinas", () => {
    expect(classifyIntent("Quais disciplinas estou estudando?").kind).toBe("list_studying");
    expect(classifyIntent("Quais disciplinas estão cadastradas?").kind).toBe("list_subjects");
  });

  it("detecta follow-up ordinal", () => {
    const i = classifyIntent("Resuma o segundo");
    expect(i.kind).toBe("follow_up");
    expect(i.ordinal).toBe(2);
  });

  it("parseia itens listados", () => {
    const items = parseListedItems("- Química.\n- Física.\n- Cálculo.");
    expect(items).toEqual(["Química", "Física", "Cálculo"]);
  });

  it("classifica system awareness e validação", () => {
    expect(classifyIntent("O que você consegue fazer?").kind).toBe("meta");
    expect(classifyIntent("Como adiciono um PDF?").kind).toBe("system_help");
    expect(classifyIntent("O que mudou na versão 0.5.2?").kind).toBe("version_info");
    expect(classifyIntent("Como testo a leitura de PDFs?").kind).toBe("validation_help");
  });
});
