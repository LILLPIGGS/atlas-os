/**
 * Renderização real das mensagens (ATL-035): HTML não aparece como texto, Markdown/LaTeX/tabelas
 * são renderizados e nada executável chega ao DOM.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SafeMarkdown } from "./SafeMarkdown";

function renderMd(content: string) {
  const { container } = render(<SafeMarkdown content={content} />);
  return container;
}

describe("SafeMarkdown — renderização das respostas", () => {
  it("HTML do editor vira elementos, sem tags literais na tela", () => {
    const c = renderMd(
      "<h2>Eletronegatividade</h2><p>A <strong>eletronegatividade</strong> é a capacidade de atrair elétrons.</p><ul><li><p>Flúor</p></li><li><p>Oxigênio</p></li></ul>",
    );
    expect(c.textContent).not.toMatch(/<\/?(h2|p|strong|ul|li)>/);
    expect(c.querySelector("h2")?.textContent).toBe("Eletronegatividade");
    expect(c.querySelector("strong")?.textContent).toBe("eletronegatividade");
    expect(c.querySelectorAll("li")).toHaveLength(2);
  });

  it("Markdown: títulos, listas, negrito, itálico, separador, código", () => {
    const c = renderMd(
      "### Polaridade\n\nTexto **forte** e *itálico*.\n\n1. um\n2. dois\n\n---\n\n```js\nconst a = 1;\n```",
    );
    expect(c.querySelector("h3")?.textContent).toBe("Polaridade");
    expect(c.querySelector("em")?.textContent).toBe("itálico");
    expect(c.querySelectorAll("ol li")).toHaveLength(2);
    expect(c.querySelector("hr")).not.toBeNull();
    expect(c.querySelector("pre code")?.textContent).toContain("const a = 1;");
  });

  it("tabelas GFM", () => {
    const c = renderMd("| Ponto | Coord. |\n| --- | --- |\n| A | (1, 2) |");
    expect(c.querySelector("table")).not.toBeNull();
    expect(c.querySelectorAll("td")).toHaveLength(2);
  });

  it("LaTeX inline e em bloco é renderizado pelo KaTeX", () => {
    const c = renderMd("Distância: $d = \\sqrt{x^2 + y^2}$\n\n$$\n\\frac{a}{b}\n$$");
    expect(c.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(2);
    expect(c.querySelector(".katex-display")).not.toBeNull();
  });

  it("exemplo de código HTML pedido pelo usuário continua visível como código", () => {
    const c = renderMd("```html\n<h2>Título</h2>\n```");
    expect(c.querySelector("pre code")?.textContent).toContain("<h2>Título</h2>");
    expect(c.querySelector("h2")).toBeNull();
  });

  it("conteúdo malicioso não gera elementos executáveis", () => {
    const c = renderMd(
      '<p>ok</p><script>window.__pwned = 1</script><img src=x onerror="window.__pwned=2"><a href="javascript:alert(1)">x</a>[y](javascript:alert(2))<iframe src="https://x"></iframe>',
    );
    expect(c.querySelector("script, iframe, img[onerror]")).toBeNull();
    for (const a of Array.from(c.querySelectorAll("a"))) {
      expect(a.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    }
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    expect(c.textContent).toContain("ok");
  });

  it("caracteres especiais e acentos preservados", () => {
    const c = renderMd("Ação, função — “aspas”, H₂O, ΔH = −286 kJ/mol, 化学 🧪");
    expect(c.textContent).toContain("Ação, função — “aspas”, H₂O, ΔH = −286 kJ/mol, 化学 🧪");
  });
});
