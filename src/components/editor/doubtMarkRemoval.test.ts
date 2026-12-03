/**
 * 0.5.2.6 — "Remover marcação": sai só o destaque da dúvida escolhida; o texto da anotação
 * e outras dúvidas sobrepostas ficam intactos.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { DoubtMark } from "./DoubtMark";
import { doubtMarkRanges, removeDoubtMarkById } from "@/components/VisualEditor";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function make(html: string) {
  editor = new Editor({ extensions: [StarterKit, Highlight, DoubtMark], content: html });
  return editor;
}

describe("remoção da marcação de dúvida", () => {
  it("reabre dúvidas sobrepostas sem confundir suas marcas com um destaque comum", () => {
    const ed = make(
      '<p><mark>realce comum</mark> e <mark data-doubt-id="d1"><mark data-doubt-id="d2">dúvidas</mark></mark></p>',
    );
    expect(doubtMarkRanges(ed, "d1")).toHaveLength(1);
    expect(doubtMarkRanges(ed, "d2")).toHaveLength(1);
    expect(ed.getHTML()).toContain("<mark>realce comum</mark>");
  });

  it("remove só a marca e preserva o texto", () => {
    const ed = make(
      '<p>A <mark data-doubt-id="d1">tendência periódica</mark> explica o raio.</p>',
    );
    expect(doubtMarkRanges(ed, "d1")).toHaveLength(1);
    expect(removeDoubtMarkById(ed, "d1")).toBe(true);
    expect(ed.getHTML()).not.toContain("data-doubt-id");
    expect(ed.getText()).toBe("A tendência periódica explica o raio.");
  });

  it("marca partida por formatação é removida inteira", () => {
    const ed = make('<p><mark data-doubt-id="d1">eletro<strong>negatividade</strong> alta</mark></p>');
    expect(doubtMarkRanges(ed, "d1")).toHaveLength(1);
    removeDoubtMarkById(ed, "d1");
    expect(ed.getHTML()).not.toContain("data-doubt-id");
    expect(ed.getHTML()).toContain("<strong>negatividade</strong>");
  });

  it("não toca em outra dúvida marcada no mesmo parágrafo", () => {
    const ed = make(
      '<p><mark data-doubt-id="d1">raio</mark> e <mark data-doubt-id="d2">carga nuclear</mark></p>',
    );
    removeDoubtMarkById(ed, "d1");
    expect(ed.getHTML()).not.toContain('data-doubt-id="d1"');
    expect(ed.getHTML()).toContain('data-doubt-id="d2"');
  });

  it("dúvidas sobrepostas no mesmo trecho: só a escolhida sai", () => {
    const ed = make(
      '<p><mark data-doubt-id="d1"><mark data-doubt-id="d2">carga nuclear efetiva</mark></mark></p>',
    );
    expect(doubtMarkRanges(ed, "d1")).toHaveLength(1);
    expect(doubtMarkRanges(ed, "d2")).toHaveLength(1);
    removeDoubtMarkById(ed, "d1");
    expect(doubtMarkRanges(ed, "d1")).toHaveLength(0);
    expect(doubtMarkRanges(ed, "d2")).toEqual([{ from: 1, to: 22 }]);
  });

  it("dúvida inexistente: nada muda e retorna false", () => {
    const html = '<p><mark data-doubt-id="d2">x</mark></p>';
    const ed = make(html);
    const before = ed.getHTML();
    expect(removeDoubtMarkById(ed, "nao-existe")).toBe(false);
    expect(ed.getHTML()).toBe(before);
  });
});
