/**
 * Regressão ATL-006 / ATL-007 — remover/processar anexos após falhas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";

const api = vi.hoisted(() => ({
  listLibrary: vi.fn(),
  listCourses: vi.fn(),
  listSubjects: vi.fn(),
  listDocumentStatus: vi.fn(),
  deleteLibraryItem: vi.fn(),
  clearDocumentIndex: vi.fn(),
  updateLibraryItem: vi.fn(),
  createLibraryItem: vi.fn(),
}));
const docEngine = vi.hoisted(() => ({ processDocumentForIatlas: vi.fn() }));

vi.mock("@/services/api", () => ({ api }));
vi.mock("@/ai/iatlas/documentEngine", () => docEngine);
vi.mock("./libraryFiles", async (orig) => ({
  ...(await orig<typeof import("./libraryFiles")>()),
  deleteLibraryBlob: vi.fn().mockResolvedValue(undefined),
  loadLibraryBlob: vi.fn().mockResolvedValue(null),
  saveLibraryBlob: vi.fn().mockResolvedValue(undefined),
}));

import { LibraryPage } from "./LibraryPage";

const PDF_ITEM = {
  id: "lib-1",
  title: "Apostila de Química — Ligações",
  kind: "pdf",
  path: "C:\\atlas\\library\\lib-1.pdf",
  url: null,
  subjectId: null,
  contentId: null,
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
};

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);

function renderLibrary() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <LibraryPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

function deleteButton() {
  return screen.getAllByRole("button").find((b) => b.querySelector("svg.lucide-trash-2"))!;
}

beforeEach(() => {
  unhandled.length = 0;
  process.on("unhandledRejection", onUnhandled);
  for (const fn of Object.values(api)) fn.mockReset();
  docEngine.processDocumentForIatlas.mockReset();
  api.listLibrary.mockResolvedValue([PDF_ITEM]);
  api.listCourses.mockResolvedValue([]);
  api.listSubjects.mockResolvedValue([]);
  api.listDocumentStatus.mockResolvedValue([
    { libraryItemId: "lib-1", title: PDF_ITEM.title, status: "processing", progress: 0.2, pagesIndexed: 0 },
  ]);
  api.clearDocumentIndex.mockResolvedValue(undefined);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
  vi.restoreAllMocks();
});

describe("LibraryPage — anexos após falhas", () => {
  it("ATL-006: falha ao remover mostra erro, não gera rejeição não tratada e permite tentar de novo", async () => {
    api.deleteLibraryItem
      .mockRejectedValueOnce("poisoned lock: another task failed inside")
      .mockResolvedValueOnce(undefined);
    renderLibrary();
    await screen.findByText(PDF_ITEM.title);

    await act(async () => {
      fireEvent.click(deleteButton());
    });
    expect(await screen.findByText(/não foi possível remover/i)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(unhandled).toEqual([]);

    api.listLibrary.mockResolvedValue([]);
    await act(async () => {
      fireEvent.click(deleteButton());
    });
    await waitFor(() => expect(screen.queryByText(PDF_ITEM.title)).not.toBeInTheDocument());
    expect(api.deleteLibraryItem).toHaveBeenCalledTimes(2);
  });

  it("ATL-006: remover vai para a Lixeira sem apagar o índice processado (restauração possível)", async () => {
    api.deleteLibraryItem.mockResolvedValue(undefined);
    renderLibrary();
    await screen.findByText(PDF_ITEM.title);
    await act(async () => {
      fireEvent.click(deleteButton());
    });
    await waitFor(() => expect(api.deleteLibraryItem).toHaveBeenCalledWith("lib-1"));
    expect(api.clearDocumentIndex).not.toHaveBeenCalled();
  });

  it("ATL-007: falha no processamento libera o botão para nova tentativa", async () => {
    docEngine.processDocumentForIatlas.mockRejectedValueOnce("Falha interna no Processar IATLAS");
    renderLibrary();
    const btn = await screen.findByRole("button", { name: /Processar IATLAS/i });
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Processar IATLAS/i })).not.toBeDisabled(),
    );
    expect(await screen.findByText(/Falha interna no Processar IATLAS/i)).toBeInTheDocument();
  });
});
