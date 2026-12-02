import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DoubtMarkMenu } from "./DoubtMarkMenu";

const anchor = { top: 100, left: 40, bottom: 120 };

describe("menu da marcação de dúvida", () => {
  it("tem as três opções reais e foca a primeira", () => {
    render(<DoubtMarkMenu anchor={anchor} onAction={() => {}} onClose={() => {}} />);
    const items = screen.getAllByRole("menuitem").map((b) => b.textContent?.trim());
    expect(items).toEqual(["Abrir dúvida", "Perguntar ao IATLAS", "Remover marcação"]);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /Abrir dúvida/ }));
  });

  it("cada opção dispara a ação correspondente", () => {
    const onAction = vi.fn();
    render(<DoubtMarkMenu anchor={anchor} onAction={onAction} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("menuitem", { name: /Perguntar ao IATLAS/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Remover marcação/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Abrir dúvida/ }));
    expect(onAction.mock.calls.map((c) => c[0])).toEqual(["ask", "remove", "open"]);
  });

  it("teclado: setas navegam em ciclo e Esc fecha", () => {
    const onClose = vi.fn();
    render(<DoubtMarkMenu anchor={anchor} onAction={() => {}} onClose={onClose} />);
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toMatch(/Perguntar ao IATLAS/);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement?.textContent).toMatch(/Remover marcação/);
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("clique fora fecha", () => {
    const onClose = vi.fn();
    render(<DoubtMarkMenu anchor={anchor} onAction={() => {}} onClose={onClose} />);
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalled();
  });
});
