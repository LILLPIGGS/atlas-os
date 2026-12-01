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
});
