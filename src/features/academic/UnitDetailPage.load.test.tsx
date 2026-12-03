/**
 * ATL-038 — a página da unidade lista os conteúdos dela e, se o carregamento falhar, explica o erro
 * e oferece tentar de novo (antes ficava vazia ou presa em "Carregando…").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";

const api = vi.hoisted(() => ({
  getUnit: vi.fn(),
  getSubject: vi.fn(),
  listContents: vi.fn(),
  listExercises: vi.fn(),
  listFlashcards: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

import { UnitDetailPage } from "./UnitDetailPage";

const unit = { id: "u1", subjectId: "quim", name: "Polaridade", description: null, objectivesMd: null, position: 0 };
const content = (id: string, title: string, unitId: string | null, position: number) => ({
  id,
  subjectId: "quim",
  unitId,
  title,
  position,
  mastery: "not_started",
  kind: "theory",
});

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/units/u1"]}>
        <Routes>
          <Route path="/units/:id" element={<UnitDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getUnit.mockResolvedValue(unit);
  api.getSubject.mockResolvedValue({ id: "quim", name: "Química" });
  api.listExercises.mockResolvedValue([]);
  api.listFlashcards.mockResolvedValue([]);
});

describe("UnitDetailPage — carregamento", () => {
  it("mostra só os conteúdos da unidade, na ordem acadêmica", async () => {
    api.listContents.mockResolvedValue([
      content("c2", "Geometria molecular", "u1", 1),
      content("c9", "Outra unidade", "u2", 0),
      content("c1", "Eletronegatividade", "u1", 0),
    ]);
    renderPage();
    const first = await screen.findByText("Eletronegatividade");
    const second = screen.getByText("Geometria molecular");
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Outra unidade")).not.toBeInTheDocument();
    expect(api.listContents).toHaveBeenCalledWith("quim");
  });

  it("falha ao listar conteúdos vira mensagem com 'Tentar novamente'", async () => {
    api.listContents.mockRejectedValueOnce("database is locked");
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não foi possível carregar a unidade: database is locked/);
    api.listContents.mockResolvedValue([content("c1", "Eletronegatividade", "u1", 0)]);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Eletronegatividade")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
