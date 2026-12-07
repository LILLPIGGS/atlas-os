/**
 * ATL-059 (achado na validação do Atlas Test b5): a lista de resultados da busca global (Ctrl+K) mostrava o título
 * do exercício com LaTeX cru (`[MAT] Limite $\lim_{x \to 2}$`).
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TopBar } from "./TopBar";

const BS = "\\";

const api = vi.hoisted(() => ({ searchGlobal: vi.fn() }));
vi.mock("@/services/api", () => ({ api }));
vi.mock("@/app/ThemeProvider", () => ({ useTheme: () => ({ theme: "dark", toggle: () => {} }) }));

describe("busca global com fórmulas", () => {
  it("renderiza o título do exercício e mantém dinheiro como texto", async () => {
    api.searchGlobal.mockResolvedValue({
      subjects: [],
      contents: [{ id: "c1", name: "Juros de R$ 10,00 e R$ 20,00", type: "content" }],
      exercises: [{ id: "e1", name: `[MAT] Limite $${BS}lim_{x ${BS}to 2}$`, type: "exercise" }],
    });
    const { container } = render(
      <MemoryRouter>
        <TopBar />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByPlaceholderText(/Pesquisar disciplinas/), { target: { value: "MAT" } });

    await waitFor(() => expect(container.querySelector(".katex")).not.toBeNull());
    const exercise = screen.getByText(/\[MAT\] Limite/).closest("button")!;
    expect(exercise.querySelector(".katex")).not.toBeNull();
    expect(exercise.textContent).not.toContain("$");
    expect(screen.getByText("Juros de R$ 10,00 e R$ 20,00")).toBeTruthy();
  });
});
