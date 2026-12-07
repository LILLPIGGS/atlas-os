/**
 * Achado na validação do Atlas Test b6: no Painel, os cartões do WidgetGrid (posicionados, até z-30) eram pintados
 * por cima da lista de resultados da busca global, escondendo a seção "Exercícios". O cabeçalho usa backdrop-blur
 * (contexto de empilhamento próprio) e não tinha z-index. O jsdom não pinta; o teste fixa a regra de camadas.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TopBar } from "./TopBar";

vi.mock("@/services/api", () => ({ api: { searchGlobal: vi.fn() } }));
vi.mock("@/app/ThemeProvider", () => ({ useTheme: () => ({ theme: "dark", toggle: () => {} }) }));

const zOf = (cls: string) => {
  const m = /(?:^|\s)z-(\d+)(?:\s|$)/.exec(cls);
  return m ? Number(m[1]) : null;
};

describe("camada do cabeçalho", () => {
  it("fica acima dos cartões do painel e abaixo de modais", () => {
    const { container } = render(
      <MemoryRouter>
        <TopBar />
      </MemoryRouter>,
    );
    const header = container.querySelector("header")!;
    const headerZ = zOf(header.className);
    expect(headerZ).not.toBeNull();

    const grid = readFileSync(resolve(__dirname, "../../features/dashboard/WidgetGrid.tsx"), "utf8");
    const gridMax = Math.max(...[...grid.matchAll(/\bz-(\d+)\b/g)].map((m) => Number(m[1])));
    expect(headerZ!).toBeGreaterThan(gridMax);

    const modal = readFileSync(resolve(__dirname, "../ui/Modal.tsx"), "utf8");
    const modalZ = Number(/\bz-(\d+)\b/.exec(modal)![1]);
    expect(headerZ!).toBeLessThan(modalZ);
  });
});
