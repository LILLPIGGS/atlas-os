/**
 * 0.5.3 — renderização matemática real (KaTeX) do renderizador único do Atlas: conteúdos de
 * Pré-Cálculo, Cálculo I, Álgebra Linear e Circuitos, dinheiro, código, fórmulas inválidas,
 * fórmulas longas, respostas de assistentes, segurança e desempenho.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MathText, SafeMarkdown } from "./SafeMarkdown";
import { Markdown } from "./Markdown";
import { ALGEBRA_LINEAR, ALL_SUBJECTS, CALCULO_I, CIRCUITOS, PRE_CALCULO } from "@/test/mathFixtures";

function renderMd(content: string) {
  return render(<SafeMarkdown content={content} />).container;
}

/** Texto visível sem o MathML de acessibilidade do KaTeX (que repete o LaTeX de propósito). */
function visibleText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
  return clone.textContent ?? "";
}

/** Nenhum delimitador ou comando LaTeX cru sobrou na tela. */
function expectNoRawLatex(el: Element) {
  const text = visibleText(el);
  expect(text).not.toMatch(/\\(frac|sqrt|lim|int|sum|prod|begin|end|theta|alpha|cdot|vec|det|text|Omega|left|right)\b/);
  expect(text).not.toMatch(/\$\$/);
  expect(text).not.toMatch(/\\\(|\\\)|\\\[|\\\]/);
}

describe("conteúdos acadêmicos reais", () => {
  it.each(Object.entries(ALL_SUBJECTS))("%s: fórmulas renderizadas, sem LaTeX cru", (_name, md) => {
    const c = renderMd(md);
    expect(c.querySelectorAll(".katex").length).toBeGreaterThan(4);
    expect(c.querySelectorAll(".katex-display").length).toBeGreaterThanOrEqual(1);
    expect(c.querySelector(".katex-error")).toBeNull();
    expectNoRawLatex(c);
  });

  it("Pré-Cálculo: dinheiro continua texto e a lista continua lista", () => {
    const c = renderMd(PRE_CALCULO);
    expect(visibleText(c)).toContain("R$ 25,00 e a meia-entrada R$ 12,50");
    expect(c.querySelectorAll("ul li")).toHaveLength(3);
    expect(c.querySelector("h2")?.textContent).toBe("Função quadrática");
  });

  it("Cálculo I: \\[…\\] vira bloco; limites, integrais, somatórios e produtórios", () => {
    const c = renderMd(CALCULO_I);
    const ann = Array.from(c.querySelectorAll("annotation")).map((a) => a.textContent ?? "");
    expect(ann.some((t) => t.includes(String.raw`\lim_{h \to 0}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\int_a^b f(x)\,dx`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\sum_{n=0}^{\infty}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\prod_{k=1}^{n}`))).toBe(true);
    expect(c.querySelectorAll(".katex-display").length).toBe(2);
  });

  it("Álgebra Linear: matrizes, determinante e sistema", () => {
    const c = renderMd(ALGEBRA_LINEAR);
    const ann = Array.from(c.querySelectorAll("annotation")).map((a) => a.textContent ?? "");
    expect(ann.some((t) => t.includes(String.raw`\begin{pmatrix}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\begin{vmatrix}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\begin{cases}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\vec{u}`))).toBe(true);
    expect(c.querySelector(".katex-error")).toBeNull();
  });

  it("Circuitos: unidades, letras gregas e equações em várias linhas", () => {
    const c = renderMd(CIRCUITOS);
    const ann = Array.from(c.querySelectorAll("annotation")).map((a) => a.textContent ?? "");
    expect(ann.some((t) => t.includes(String.raw`\begin{aligned}`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`220\,\Omega`))).toBe(true);
    expect(ann.some((t) => t.includes(String.raw`\text{Hz}`))).toBe(true);
    expect(visibleText(c)).toContain("Ω");
  });
});

describe("casos de borda", () => {
  it("fórmula inválida mostra o código em vermelho e não derruba o resto", () => {
    const c = renderMd(String.raw`Antes $\frac{1}{$ meio $\comandoinexistente{x}$ e $x^2$ depois.`);
    expect(visibleText(c)).toContain("Antes");
    expect(visibleText(c)).toContain("depois.");
    expect(c.querySelector(".katex-error")).not.toBeNull();
    expect(c.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(1);
  });

  it("ambiente sem \\end não derruba a tela", () => {
    const c = renderMd(String.raw`$$\begin{pmatrix} 1 & 2$$ e texto final`);
    expect(visibleText(c)).toContain("texto final");
  });

  it("blocos de código com cifrões ficam como código", () => {
    const c = renderMd("Veja:\n\n```js\nconst preco = `R$ ${valor}`; // $x$\n```\n\nE `$y$` inline.");
    expect(c.querySelector("pre code")?.textContent).toContain("const preco = `R$ ${valor}`; // $x$");
    expect(Array.from(c.querySelectorAll("code")).some((n) => n.textContent === "$y$")).toBe(true);
    expect(c.querySelector(".katex")).toBeNull();
  });

  it("dinheiro: R$, US$ e $5 e $10 nunca viram fórmula", () => {
    const c = renderMd("Gastei R$ 10,00 e R$ 20,00. Em dólar, US$5 e US$ 7. Entre $5 e $10.");
    expect(c.querySelector(".katex")).toBeNull();
    expect(visibleText(c)).toBe("Gastei R$ 10,00 e R$ 20,00. Em dólar, US$5 e US$ 7. Entre $5 e $10.");
  });

  it("fórmula longa fica num bloco próprio (rolagem horizontal pelo CSS)", () => {
    const long = Array.from({ length: 60 }, (_, i) => `a_{${i}}x^{${i}}`).join(" + ");
    const c = renderMd(`$$\n${long}\n$$`);
    expect(c.querySelector(".katex-display")).not.toBeNull();
  });

  it("LaTeX com escape duplo (\\\\frac) é exibido corretamente", () => {
    const c = renderMd(String.raw`$\\frac{1}{2}$`);
    expect(c.querySelector(".katex-error")).toBeNull();
    expect(c.querySelector(".mfrac")).not.toBeNull();
  });

  it("não fixa cores: a fórmula herda a cor do tema (claro/escuro)", () => {
    const c = renderMd(CIRCUITOS);
    const styled = Array.from(c.querySelectorAll(".katex [style]")).filter((n) =>
      /(^|;)\s*color\s*:/.test(n.getAttribute("style") ?? ""),
    );
    expect(styled).toHaveLength(0);
  });
});

describe("respostas de assistentes (IATLAS, ChatGPT, Claude)", () => {
  it("formato típico do ChatGPT com \\( \\) e \\[ \\]", () => {
    const answer = String.raw`Claro! A derivada de \( f(x) = x^3 \) é:

\[
f'(x) = 3x^2
\]

**Resumo:** use a regra do tombo, \( \frac{d}{dx} x^n = n x^{n-1} \).`;
    const c = renderMd(answer);
    expect(c.querySelectorAll(".katex").length).toBe(3);
    expect(c.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(c.querySelector("strong")?.textContent).toBe("Resumo:");
    expectNoRawLatex(c);
  });

  it("formato típico do Claude com $ e $$", () => {
    const answer = "A integral vale:\n\n$$\n\\int_0^2 x\\,dx = 2\n$$\n\nOu seja, $A = 2$ unidades de área.";
    const c = renderMd(answer);
    expect(c.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(c.querySelectorAll(".katex").length).toBe(2);
  });
});

describe("segurança", () => {
  it("\\href, \\url e HTML no material importado não geram links nem scripts", () => {
    const c = renderMd(
      String.raw`$\href{javascript:alert(1)}{clique}$ $\url{javascript:alert(2)}$ $\htmlId{x}{y}$ <img src=x onerror="window.__p=1"> <script>window.__p=2</script>`,
    );
    for (const a of Array.from(c.querySelectorAll("a"))) {
      expect(a.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    }
    expect(c.querySelector("script, img[onerror], #x")).toBeNull();
    expect((window as unknown as { __p?: number }).__p).toBeUndefined();
  });

  it("macros recursivas não travam a renderização", () => {
    const start = performance.now();
    const c = renderMd(String.raw`$\def\a{\a\a}\a$ fim`);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(visibleText(c)).toContain("fim");
  });
});

describe("componentes de exibição", () => {
  it("MathText: alternativa com fórmula fica em linha (sem <p>)", () => {
    const { container } = render(
      <button type="button">
        <MathText text={String.raw`$x = \frac{-b}{2a}$`} />
      </button>,
    );
    expect(container.querySelector("button .katex")).not.toBeNull();
    expect(container.querySelector("button p, button div")).toBeNull();
  });

  it("MathText: texto simples é exibido sem passar pelo Markdown", () => {
    const { container } = render(<MathText text="Alternativa simples" />);
    expect(container.innerHTML).toBe("<span>Alternativa simples</span>");
  });

  it("Markdown (enunciados, gabaritos, flashcards) usa o mesmo renderizador", () => {
    const { container } = render(<Markdown content={CALCULO_I} />);
    expect(container.querySelector(".atlas-md.atlas-md-full")).not.toBeNull();
    expect(container.querySelectorAll(".katex").length).toBeGreaterThan(4);
  });
});

describe("desempenho", () => {
  it("documento com centenas de fórmulas renderiza em tempo aceitável", () => {
    const parts: string[] = [];
    for (let i = 0; i < 100; i++) {
      parts.push(String.raw`Item ${i}: $x_{${i}} = \frac{${i}}{${i + 1}}$, $\sqrt{${i}}$ e $\int_0^{${i}} t\,dt$.`);
      if (i % 10 === 0) parts.push(String.raw`$$\sum_{k=0}^{${i}} k^2 = \frac{n(n+1)(2n+1)}{6}$$`);
    }
    const md = parts.join("\n\n");
    const start = performance.now();
    const c = renderMd(md);
    const ms = performance.now() - start;
    expect(c.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(300);
    expect(ms).toBeLessThan(8000);
  });
});
