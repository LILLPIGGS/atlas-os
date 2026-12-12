/** Mini Atlas — "Enviar para anotação": acrescenta no fim, nunca sobrescreve, respeita texto não salvo. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPendingSavesForTests } from "@/lib/pendingSaves";

const api = vi.hoisted(() => ({ getContent: vi.fn(), saveContentNotes: vi.fn() }));
vi.mock("@/services/api", () => ({ api }));

import { appendToContentNotes, attachContentNotes, quoteHtml } from "./contentNotes";

const row = { id: "c2", title: "Minhas anotações", notesMd: "<p>Texto antigo</p>", summaryMd: null, formulasMd: null, examplesMd: null };

beforeEach(() => {
  vi.clearAllMocks();
  resetPendingSavesForTests();
  localStorage.clear();
  api.getContent.mockResolvedValue({ ...row });
  api.saveContentNotes.mockResolvedValue(undefined);
});

describe("appendToContentNotes", () => {
  it("acrescenta o trecho citado no fim e só resolve depois de gravado", async () => {
    await appendToContentNotes("c2", quoteHtml("Uma função associa…", "Pré-Engenharia › Pré-Cálculo"));
    const [[id, saved]] = api.saveContentNotes.mock.calls;
    expect(id).toBe("c2");
    expect(saved.notesMd).toMatch(/^<p>Texto antigo<\/p><blockquote>/);
    expect(saved.notesMd).toContain("Origem: Pré-Engenharia › Pré-Cálculo");
  });

  it("com a anotação aberta e texto ainda não salvo, o trecho entra DEPOIS desse texto", async () => {
    const open = attachContentNotes(row);
    open.queue.update({ notesMd: "<p>Texto antigo</p><p>digitado agora</p>" });
    await appendToContentNotes("c2", "<p>trecho</p>");
    const last = api.saveContentNotes.mock.calls.at(-1)![1].notesMd as string;
    expect(last).toBe("<p>Texto antigo</p><p>digitado agora</p><p>trecho</p>");
    expect(open.queue.current().notesMd).toBe(last);
    open.release();
  });

  it("destino inexistente: erro claro e nada gravado", async () => {
    api.getContent.mockResolvedValue(null);
    await expect(appendToContentNotes("x", "<p>a</p>")).rejects.toThrow(/não existe/);
    expect(api.saveContentNotes).not.toHaveBeenCalled();
  });

  it("quoteHtml escapa HTML do trecho (nada de marcação injetada)", () => {
    const q = quoteHtml('<img src=x onerror="alert(1)">', "<b>x</b>");
    expect(q).not.toContain("<img");
    expect(q).toContain("&lt;img");
    expect(q).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});
