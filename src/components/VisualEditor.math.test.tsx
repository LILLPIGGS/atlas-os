/**
 * 0.5.3 — achado na validação do Atlas Test b4: no editor de anotações a fórmula em bloco era
 * desenhada no estilo de texto (frações pequenas), porque o `Mathematics` repassava as mesmas
 * opções do KaTeX ao bloco, sem `displayMode`.
 */
import { describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { VisualEditor } from "./VisualEditor";

describe("VisualEditor — fórmulas", () => {
  it("bloco em modo de destaque; fórmula em linha no estilo de texto", async () => {
    const md = "Em linha $\\frac{a}{b}$ e em bloco:\n\n$$\n\\frac{-b \\pm \\sqrt{\\Delta}}{2a}\n$$";
    const { container } = render(<VisualEditor value={md} onChange={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-type='block-math'] .katex-display")).not.toBeNull());
    expect(container.querySelector("[data-type='inline-math'] .katex")).not.toBeNull();
    expect(container.querySelector("[data-type='inline-math'] .katex-display")).toBeNull();
    expect(container.textContent).not.toContain("$$");
  });
});
