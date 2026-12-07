/**
 * 0.5.3 — clique numa fórmula do editor: ver a fórmula, copiar e editar o LaTeX original.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormulaModal } from "./FormulaModal";

vi.mock("mathlive", () => ({}));
vi.mock("mathlive/static.css", () => ({}));

const LATEX = String.raw`\lim_{x \to 0} \frac{\sin x}{x}`;

describe("FormulaModal — fórmula existente", () => {
  it("mostra o LaTeX original e a pré-visualização renderizada", () => {
    render(<FormulaModal open mode="edit" initial={LATEX} onClose={() => {}} onInsert={() => {}} />);
    expect(screen.getByLabelText("Código LaTeX")).toHaveValue(LATEX);
    expect(document.querySelector(".katex-display")).not.toBeNull();
  });

  it("copia o LaTeX original", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<FormulaModal open mode="edit" initial={LATEX} onClose={() => {}} onInsert={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar LaTeX" }));
    expect(writeText).toHaveBeenCalledWith(LATEX);
    await waitFor(() => expect(screen.getByRole("button", { name: "Copiado" })).toBeInTheDocument());
  });

  it("salvar sem mexer devolve exatamente o original; editar o código devolve o novo", () => {
    const onInsert = vi.fn();
    render(<FormulaModal open mode="edit" initial={LATEX} onClose={() => {}} onInsert={onInsert} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar fórmula" }));
    expect(onInsert).toHaveBeenLastCalledWith(LATEX, false);
    fireEvent.change(screen.getByLabelText("Código LaTeX"), { target: { value: "x^2" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar fórmula" }));
    expect(onInsert).toHaveBeenLastCalledWith("x^2", false);
  });

  it("somente leitura: copia, mas não edita nem remove", () => {
    render(<FormulaModal open mode="edit" readOnly initial={LATEX} onClose={() => {}} onInsert={() => {}} onRemove={() => {}} />);
    expect(screen.queryByRole("button", { name: "Salvar fórmula" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover fórmula" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copiar LaTeX" })).toBeInTheDocument();
  });

  it("inserir nova fórmula em destaque (bloco)", () => {
    const onInsert = vi.fn();
    render(<FormulaModal open initial="a^2+b^2" onClose={() => {}} onInsert={onInsert} />);
    fireEvent.click(screen.getByLabelText(/Fórmula em destaque/));
    fireEvent.click(screen.getByRole("button", { name: "Inserir no texto" }));
    expect(onInsert).toHaveBeenCalledWith("a^2+b^2", true);
  });
});
