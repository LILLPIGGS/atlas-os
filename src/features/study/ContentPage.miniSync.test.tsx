/**
 * Mini Atlas — a mesma anotação aberta no Atlas principal e no Mini Atlas (dois roteadores, duas
 * ContentPage reais). Editor rico substituído por campo de texto, como em ContentPage.autosave.test.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { resetPendingSavesForTests } from "@/lib/pendingSaves";
import { emitDataChange } from "@/lib/dataEvents";

const api = vi.hoisted(() => ({
  getContent: vi.fn(),
  getSubject: vi.fn(),
  getUnit: vi.fn(),
  listContents: vi.fn(),
  listRelatedMaterials: vi.fn(),
  listDoubts: vi.fn(),
  markContentStarted: vi.fn(),
  saveContentNotes: vi.fn(),
  updateContentMastery: vi.fn(),
  updateContent: vi.fn(),
  updateContentPriority: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));
vi.mock("@/components/VisualEditor", () => ({
  VisualEditor: (p: { value: string; onChange: (html: string) => void }) => (
    <textarea aria-label="Editor" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));

import { ContentPage } from "./ContentPage";

let server = { notesMd: "<p>início</p>", title: "Minhas anotações pessoais" };
const content = () => ({
  id: "c2",
  subjectId: "s2",
  unitId: "u2",
  title: server.title,
  position: 0,
  mastery: "studying",
  difficulty: 3,
  priority: 3,
  notesMd: server.notesMd,
  summaryMd: null,
  formulasMd: null,
  examplesMd: null,
});

function Pane({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <MemoryRouter initialEntries={["/study/c2"]}>
        <Routes>
          <Route path="/study/:id" element={<ContentPage />} />
        </Routes>
      </MemoryRouter>
    </section>
  );
}

function renderBoth() {
  return render(
    <ToastProvider>
      <Pane label="principal" />
      <Pane label="mini" />
    </ToastProvider>,
  );
}

const editorIn = (label: string) => within(screen.getByRole("region", { name: label })).getByRole("textbox", { name: "Editor" }) as HTMLTextAreaElement;
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  resetPendingSavesForTests();
  localStorage.clear();
  server = { notesMd: "<p>início</p>", title: "Minhas anotações pessoais" };
  api.getContent.mockImplementation(async () => content());
  api.getSubject.mockResolvedValue({ id: "s2", name: "Pré-Cálculo", courseId: "k2" });
  api.getUnit.mockResolvedValue({ id: "u2", subjectId: "s2", name: "Funções", position: 0 });
  api.listContents.mockImplementation(async () => [content()]);
  api.listRelatedMaterials.mockResolvedValue({ exerciseIds: [], flashcardIds: [], mindMaps: [] });
  api.listDoubts.mockResolvedValue([]);
  api.markContentStarted.mockResolvedValue({});
  api.saveContentNotes.mockImplementation(async (_id: string, f: { notesMd: string }) => {
    server.notesMd = f.notesMd;
  });
});

describe("mesma anotação no principal e no Mini Atlas", () => {
  it("edição em uma aparece na outra na hora e é gravada uma vez, na ordem", async () => {
    renderBoth();
    await settle();
    await settle();
    fireEvent.change(editorIn("mini"), { target: { value: "<p>início</p><p>do Mini</p>" } });
    expect(editorIn("principal").value).toBe("<p>início</p><p>do Mini</p>");
    fireEvent.change(editorIn("principal"), { target: { value: "<p>início</p><p>do Mini</p><p>do principal</p>" } });
    expect(editorIn("mini").value).toBe("<p>início</p><p>do Mini</p><p>do principal</p>");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(server.notesMd).toBe("<p>início</p><p>do Mini</p><p>do principal</p>");
    // Uma fila só: nenhuma gravação de versão antiga depois da nova.
    const saved = api.saveContentNotes.mock.calls.map(([, f]) => (f as { notesMd: string }).notesMd);
    expect(saved.at(-1)).toBe(server.notesMd);
    expect(new Set(saved).size).toBe(saved.length);
  });

  it("título alterado na outra interface aparece sem recarregar", async () => {
    renderBoth();
    await settle();
    server.title = "Renomeada no principal";
    emitDataChange("updateContent");
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(within(screen.getByRole("region", { name: "mini" })).getAllByText("Renomeada no principal").length).toBeGreaterThan(0);
  });

  it("alteração externa com texto não salvo: aviso de conflito, nada perdido, usuário decide", async () => {
    renderBoth();
    await settle();
    await settle();
    fireEvent.change(editorIn("mini"), { target: { value: "<p>meu texto não salvo</p>" } });
    // Outro caminho (ex.: importação) grava enquanto a edição está pendente.
    server.notesMd = "<p>versão importada</p>";
    api.saveContentNotes.mockImplementationOnce(async () => {
      throw new Error("ainda não");
    });
    emitDataChange("importAtlasPayload");
    await act(() => vi.advanceTimersByTimeAsync(300));
    // O aviso aparece nas DUAS interfaces (a outra versão fica guardada na fila compartilhada).
    for (const label of ["principal", "mini"])
      expect(within(screen.getByRole("region", { name: label })).getByText(/Esta anotação foi alterada fora deste editor/)).toBeTruthy();
    expect(editorIn("mini").value).toBe("<p>meu texto não salvo</p>");
    fireEvent.click(within(screen.getByRole("region", { name: "mini" })).getByRole("button", { name: "Juntar as duas" }));
    expect(editorIn("mini").value).toContain("meu texto não salvo");
    expect(editorIn("mini").value).toContain("versão importada");
    expect(editorIn("principal").value).toBe(editorIn("mini").value);
    // Decidido em uma, o aviso some nas duas.
    expect(screen.queryAllByText(/Esta anotação foi alterada fora deste editor/)).toHaveLength(0);
  });
});
