/**
 * 0.5.2.6 — "Abrir dúvida" a partir da marcação: o Caderno mostra a dúvida específica e oferece
 * o caminho de volta para a anotação (só caminhos internos).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  listSubjects: vi.fn(),
  listUnits: vi.fn(),
  listContents: vi.fn(),
  listDoubts: vi.fn(),
  getContent: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

import { DoubtsPage } from "./DoubtsPage";

const doubt = (id: string, text: string) => ({
  id,
  courseId: "co",
  subjectId: "quim",
  unitId: "u1",
  contentId: "c1",
  section: "notes",
  selectedText: text,
  question: null,
  explanation: null,
  priority: 2,
  status: "pending",
  createdAt: "2026-11-01T10:00:00Z",
});

let where = "";
let navState: unknown = null;
function Probe() {
  const loc = useLocation();
  where = loc.pathname + loc.search;
  navState = loc.state;
  return null;
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <Routes>
          <Route path="/study/doubts" element={<DoubtsPage />} />
          <Route path="*" element={<div>outra página</div>} />
        </Routes>
        <Probe />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.listCourses.mockResolvedValue([{ id: "co", name: "Eng" }]);
  api.listSubjects.mockResolvedValue([{ id: "quim", courseId: "co", name: "Química" }]);
  api.listUnits.mockResolvedValue([]);
  api.listContents.mockResolvedValue([]);
  api.getContent.mockResolvedValue({ id: "c1", title: "Eletronegatividade" });
  api.listDoubts.mockResolvedValue([doubt("d1", "raio atômico"), doubt("d2", "tendência periódica")]);
});

describe("Caderno de Dúvidas — dúvida específica", () => {
  it("mostra só a dúvida aberta e volta para a anotação", async () => {
    renderAt("/study/doubts?doubt=d2&from=%2Fstudy%2Fc1%3Fsection%3Dnotes%26doubt%3Dd2");
    expect(await screen.findByText("tendência periódica")).toBeTruthy();
    expect(screen.queryByText("raio atômico")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Voltar à anotação/ }));
    await waitFor(() => expect(where).toBe("/study/c1?section=notes&doubt=d2"));
  });

  it("“Mostrar todas” volta à lista completa", async () => {
    renderAt("/study/doubts?doubt=d2");
    await screen.findByText("tendência periódica");
    fireEvent.click(screen.getByRole("button", { name: /Mostrar todas/ }));
    expect(await screen.findByText("raio atômico")).toBeTruthy();
    expect(where).toBe("/study/doubts");
  });

  it("retorno externo é ignorado (sem botão de voltar)", async () => {
    renderAt("/study/doubts?doubt=d2&from=https%3A%2F%2Fexemplo.com");
    await screen.findByText("tendência periódica");
    expect(screen.queryByRole("button", { name: /Voltar à anotação/ })).toBeNull();
  });

  it("dúvida excluída: aviso claro em vez de lista vazia muda", async () => {
    renderAt("/study/doubts?doubt=sumiu");
    expect(await screen.findByText(/Esta dúvida não existe mais/)).toBeTruthy();
  });

  it("Perguntar ao IATLAS leva o rascunho para a Central de IA", async () => {
    renderAt("/study/doubts?doubt=d2");
    await screen.findByText("tendência periódica");
    fireEvent.click(screen.getByRole("button", { name: /Perguntar ao IATLAS/ }));
    await waitFor(() => expect(where).toBe("/ai"));
    expect((navState as { iatlasDraft: string }).iatlasDraft).toMatch(/tendência periódica/);
  });
});
