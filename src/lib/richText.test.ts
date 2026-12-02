import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
  htmlToMarkdown,
  looksLikeHtml,
  markdownToPlain,
  normalizeMessageMarkdown,
  richTextToMarkdown,
} from "./richText";

describe("richText — HTML do editor → Markdown (ATL-035)", () => {
  it("títulos, parágrafos, negrito e itálico", () => {
    const md = htmlToMarkdown(
      "<h2>Eletronegatividade</h2><p>A <strong>eletronegatividade</strong> é a <em>capacidade</em> de atrair elétrons.</p><p>Segundo parágrafo.</p>",
    );
    expect(md).toBe(
      "## Eletronegatividade\n\nA **eletronegatividade** é a *capacidade* de atrair elétrons.\n\nSegundo parágrafo.",
    );
  });

  it("listas simples, numeradas e aninhadas (formato TipTap com <p> dentro de <li>)", () => {
    const md = htmlToMarkdown(
      "<ul><li><p>Linear</p></li><li><p>Angular</p><ul><li><p>H2O</p></li></ul></li></ul><ol start=\"3\"><li><p>três</p></li><li><p>quatro</p></li></ol>",
    );
    expect(md).toContain("- Linear\n- Angular\n   - H2O");
    expect(md).toContain("3. três\n4. quatro");
  });

  it("tabelas viram tabelas GFM", () => {
    const md = htmlToMarkdown(
      "<table><tbody><tr><th><p>Ponto</p></th><th><p>Coord.</p></th></tr><tr><td><p>A</p></td><td><p>(1, 2) | x</p></td></tr></tbody></table>",
    );
    expect(md).toBe("| Ponto | Coord. |\n| --- | --- |\n| A | (1, 2) \\| x |");
  });

  it("fórmulas do editor (inline e bloco) viram LaTeX", () => {
    const md = htmlToMarkdown(
      '<p>Área: <span data-type="inline-math" data-latex="A = \\pi r^2"></span>.</p><div data-type="block-math" data-latex="\\frac{a}{b}"></div>',
    );
    expect(md).toContain("Área: $A = \\pi r^2$.");
    expect(md).toContain("$$\n\\frac{a}{b}\n$$");
  });

  it("código e blocos de código preservam o conteúdo literal", () => {
    const md = htmlToMarkdown(
      '<p>Use <code>&lt;h2&gt;</code>.</p><pre><code class="language-html">&lt;p&gt;oi&lt;/p&gt;\n</code></pre>',
    );
    expect(md).toContain("Use `<h2>`.");
    expect(md).toContain("```html\n<p>oi</p>\n```");
  });

  it("entidades e caracteres especiais", () => {
    expect(decodeHtmlEntities("a&nbsp;b &amp; &lt;x&gt; &ccedil;&atilde;o &#8212; &#x3B1; &deg;")).toBe(
      "a b & <x> ção — α °",
    );
    expect(htmlToMarkdown("<p>H<sub>2</sub>O e x<sup>2</sup> e 10<sup>-3</sup></p>")).toBe("H₂O e x² e 10⁻³");
  });

  it("descarta script, estilo, iframe e atributos perigosos", () => {
    const md = htmlToMarkdown(
      '<p onclick="x()">Texto<script>alert(1)</script><style>p{}</style><iframe src="x"></iframe> <img src=x onerror="alert(2)" alt="figura"> <a href="javascript:alert(3)">link</a> <a href="https://exemplo.org">ok</a></p>',
    );
    expect(md).not.toMatch(/alert|script|onerror|onclick|javascript|iframe|style/);
    expect(md).toContain("Texto");
    expect(md).toContain("figura");
    expect(md).toContain("[ok](https://exemplo.org)");
  });

  it("HTML malformado não lança erro", () => {
    expect(() => htmlToMarkdown("<p><b>aberto <i>sem fechar <ul><li>x")).not.toThrow();
    expect(htmlToMarkdown("<<<>>> <p>ok</p> </div></div>")).toContain("ok");
    expect(htmlToMarkdown("")).toBe("");
    expect(htmlToMarkdown(null)).toBe("");
  });

  it("Markdown legado passa intacto; HTML é detectado", () => {
    expect(richTextToMarkdown("## Título\n\n- item")).toBe("## Título\n\n- item");
    expect(looksLikeHtml("2 < 3 e 5 > 4")).toBe(false);
    expect(looksLikeHtml("<p>x</p>")).toBe(true);
  });

  it("símbolos matemáticos não são removidos", () => {
    const md = richTextToMarkdown("<p>Se x &lt; 3 e y &gt; 2, então x + y ≠ 0 e $a<b$.</p>");
    expect(md).toBe("Se x < 3 e y > 2, então x + y ≠ 0 e $a<b$.");
  });
});

describe("normalizeMessageMarkdown — mensagens com HTML vazado", () => {
  it("converte mensagens antigas que exibiam <h2>/<p> literalmente", () => {
    const old = "<h2>Uso da vírgula</h2><p>A vírgula separa termos.</p><ul><li>Vocativo</li></ul>";
    const out = normalizeMessageMarkdown(old);
    expect(out).not.toMatch(/<\/?(h2|p|ul|li)>/);
    expect(out).toContain("## Uso da vírgula");
    expect(out).toContain("- Vocativo");
  });

  it("Markdown com fragmentos HTML mantém as quebras de linha do Markdown", () => {
    const out = normalizeMessageMarkdown("**Título**\n\n- um\n- dois\n\nTexto <strong>forte</strong>.");
    expect(out).toBe("**Título**\n\n- um\n- dois\n\nTexto **forte**.");
  });

  it("exemplos de HTML em blocos de código continuam visíveis", () => {
    const msg = "Exemplo:\n\n```html\n<h2>Olá</h2>\n<p>texto</p>\n```\n\nE inline: `<br>`.";
    expect(normalizeMessageMarkdown(msg)).toBe(msg);
  });

  it("texto sem HTML não é alterado", () => {
    const msg = "Se $x < 2$ e $y > 1$:\n\n| a | b |\n|---|---|\n| 1 | 2 |";
    expect(normalizeMessageMarkdown(msg)).toBe(msg);
  });

  it("markdownToPlain remove marcação e mantém fórmulas", () => {
    expect(markdownToPlain("### T\n\n**A** é *b* com `c` e $x^2$ [link](https://a.b).")).toBe(
      "T\n\nA é b com c e $x^2$ link.",
    );
  });
});
