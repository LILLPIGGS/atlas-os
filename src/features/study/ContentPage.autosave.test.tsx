/**
 * ATL-050 — salvamento das anotações na página do conteúdo.
 * Dados sintéticos; o editor rico é substituído por um campo de texto (o que importa aqui é o fluxo de gravação).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { flushPendingSaves, resetPendingSavesForTests } from "@/lib/pendingSaves";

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

type Row = { id: string; title: string; notesMd: string; position: number };
const rows: Record<string, Row> = {
  c1: { id: "c1", title: "Eletronegatividade", notesMd: "<p>original c1</p>", position: 0 },
  c2: { id: "c2", title: "Polaridade", notesMd: "<p>original c2</p>", position: 1 },
};
const asContent = (r: Row, extra: Record<string, unknown> = {}) => ({
  id: r.id,
  subjectId: "quim",
  unitId: "u1",
  title: r.title,
  position: r.position,
  mastery: "studying",
  difficulty: 3,
  priority: 3,
  notesMd: r.notesMd,
  summaryMd: null,
  formulasMd: null,
  examplesMd: null,
  ...extra,
});

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderAt(path = "/study/c1") {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Link to="/study/c2">ir para outro</Link>
        <Link to="/study/c1">voltar à primeira anotação</Link>
        <Link to="/units/u1">menu lateral</Link>
        <Where />
        <Routes>
          <Route path="/study/:id" element={<ContentPage />} />
          <Route path="/units/:id" element={<div>Página da unidade</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

const editor = () => screen.getByRole("textbox", { name: "Editor" }) as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(editor(), { target: { value: text } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const notesSaved = () =>
  api.saveContentNotes.mock.calls.map(([id, f]) => [id, (f as { notesMd: string }).notesMd]);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  resetPendingSavesForTests();
  localStorage.clear();
  api.getContent.mockImplementation(async (id: string) => (rows[id] ? asContent(rows[id]) : null));
  api.getSubject.mockResolvedValue({ id: "quim", name: "Química", courseId: "k" });
  api.getUnit.mockResolvedValue({ id: "u1", subjectId: "quim", name: "Polaridade", position: 0 });
  api.listContents.mockResolvedValue(Object.values(rows).map((r) => asContent(r)));
  api.listRelatedMaterials.mockResolvedValue({ exerciseIds: [], flashcardIds: [], mindMaps: [] });
  api.listDoubts.mockResolvedValue([]);
  api.saveContentNotes.mockImplementation(async (id: string) => asContent(rows[id]));
  api.updateContentPriority.mockImplementation(async (id: string, priority: number) => asContent(rows[id], { priority }));
});
afterEach(() => vi.useRealTimers());

async function openC1() {
  renderAt();
  await screen.findByRole("heading", { name: "Eletronegatividade" });
  await settle();
}

describe("ContentPage — salvamento das anotações (ATL-050)", () => {
  it("mudar a prioridade não regrava anotações de uma revisão anterior", async () => {
    let release!: () => void;
    const firstWrite = new Promise<void>((resolve) => { release = resolve; });
    api.saveContentNotes.mockImplementationOnce(() => firstWrite);
    api.updateContent.mockResolvedValue(asContent(rows.c1));
    await openC1();
    type("<p>primeira edição</p>");
    await act(() => vi.advanceTimersByTimeAsync(700));
    fireEvent.change(screen.getAllByRole("spinbutton")[1], { target: { value: "5" } });
    await settle();
    type("<p>edição durante a mudança de prioridade</p>");
    release();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(api.updateContentPriority).toHaveBeenCalledWith("c1", 5);
    expect(api.updateContent).not.toHaveBeenCalled();
    expect(notesSaved().at(-1)).toEqual(["c1", "<p>edição durante a mudança de prioridade</p>"]);
  });

  it("uma mudança tardia de domínio não substitui o conteúdo de destino", async () => {
    let release!: (content: unknown) => void;
    api.updateContentMastery.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    await openC1();
    fireEvent.change(screen.getByDisplayValue("Em estudo"), { target: { value: "understood" } });
    fireEvent.click(screen.getByRole("link", { name: "ir para outro" }));
    await screen.findByRole("heading", { name: "Polaridade" });
    await act(async () => { release(asContent(rows.c1, { mastery: "understood" })); });
    expect(screen.getByRole("heading", { name: "Polaridade" })).toBeInTheDocument();
    expect(editor().value).toBe("<p>original c2</p>");
  });

  it("reusa a fila se a mesma anotação for reaberta durante uma gravação", async () => {
    let release!: () => void;
    const firstWrite = new Promise<void>((resolve) => { release = resolve; });
    api.saveContentNotes.mockImplementationOnce(() => firstWrite);
    await openC1();
    type("<p>primeira revisão</p>");
    fireEvent.click(screen.getByRole("link", { name: "menu lateral" }));
    await settle();
    fireEvent.click(screen.getByRole("link", { name: "voltar à primeira anotação" }));
    await screen.findByRole("heading", { name: "Eletronegatividade" });
    const restoredText = editor().value;
    type("<p>segunda revisão</p>");
    await act(() => vi.advanceTimersByTimeAsync(700));
    const beforeRelease = notesSaved();
    release();
    await settle();
    expect(restoredText).toBe("<p>primeira revisão</p>");
    expect(beforeRelease).toEqual([["c1", "<p>primeira revisão</p>"]]);
    expect(notesSaved()).toEqual([["c1", "<p>primeira revisão</p>"], ["c1", "<p>segunda revisão</p>"]]);
  });

  it("falha na gravação automática mostra o erro e 'Tentar novamente' grava", async () => {
    api.saveContentNotes.mockRejectedValueOnce(new Error("disk I/O error"));
    await openC1();
    type("<p>nova ideia</p>");
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(screen.getByText(/Não foi possível salvar/)).toBeInTheDocument();
    expect(screen.queryByText(/^Salvo/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await settle();
    expect(screen.getByText(/^Salvo/)).toBeInTheDocument();
    expect(notesSaved().at(-1)).toEqual(["c1", "<p>nova ideia</p>"]);
  });

  it("mudar o estado de aprendizado durante a edição não reverte a anotação", async () => {
    await openC1();
    type("<p>edição recente</p>");
    // O host devolve o conteúdo com a anotação antiga (ainda não gravada).
    api.updateContentMastery.mockResolvedValue(asContent(rows.c1, { mastery: "understood" }));
    fireEvent.change(screen.getByDisplayValue("Em estudo"), { target: { value: "understood" } });
    await settle();
    expect(editor().value).toBe("<p>edição recente</p>");
    fireEvent.click(screen.getByRole("button", { name: /Próxima aula/ }));
    await settle();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(notesSaved().at(-1)).toEqual(["c1", "<p>edição recente</p>"]);
    expect(notesSaved()).not.toContainEqual(["c1", "<p>original c1</p>"]);
  });

  it("navegar por um link antes dos 700 ms grava no conteúdo de origem", async () => {
    await openC1();
    type("<p>texto de c1</p>");
    fireEvent.click(screen.getByRole("link", { name: "ir para outro" }));
    await screen.findByRole("heading", { name: "Polaridade" });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(notesSaved()).toContainEqual(["c1", "<p>texto de c1</p>"]);
    expect(notesSaved().filter(([id]) => id === "c2")).toEqual([]);
  });

  it("sair pelo menu (desmontar a página) grava antes dos 700 ms", async () => {
    await openC1();
    type("<p>antes de sair</p>");
    fireEvent.click(screen.getByRole("link", { name: "menu lateral" }));
    await settle();
    expect(notesSaved()).toContainEqual(["c1", "<p>antes de sair</p>"]);
  });

  it("fechar a janela logo após editar: a gravação pendente é concluída", async () => {
    await openC1();
    type("<p>fechei logo</p>");
    const result = await act(() => flushPendingSaves());
    expect(result.ok).toBe(true);
    expect(notesSaved()).toContainEqual(["c1", "<p>fechei logo</p>"]);
  });

  it("falha persistente: rascunho é oferecido ao reabrir e pode ser restaurado", async () => {
    api.saveContentNotes.mockRejectedValue(new Error("disk full"));
    const first = renderAt();
    await screen.findByRole("heading", { name: "Eletronegatividade" });
    await settle();
    type("<p>não perca isto</p>");
    const result = await act(() => flushPendingSaves());
    expect(result.ok).toBe(false);
    first.unmount();
    resetPendingSavesForTests();

    // "Reinício": o host ainda tem a anotação antiga e a gravação volta a funcionar.
    api.saveContentNotes.mockImplementation(async (id: string) => asContent(rows[id]));
    renderAt();
    await screen.findByRole("heading", { name: "Eletronegatividade" });
    await settle();
    expect(editor().value).toBe("<p>original c1</p>");
    expect(screen.getByText(/alterações que não foram salvas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    await settle();
    expect(editor().value).toBe("<p>não perca isto</p>");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(notesSaved().at(-1)).toEqual(["c1", "<p>não perca isto</p>"]);
    expect(localStorage.getItem("atlas.noteDraft.c1")).toBeNull();
  });

  it("rascunho igual ao que já está salvo é descartado sem perguntar", async () => {
    localStorage.setItem(
      "atlas.noteDraft.c1",
      JSON.stringify({
        contentId: "c1",
        fields: { notesMd: "<p>original c1</p>", summaryMd: null, formulasMd: null, examplesMd: null },
        editedAt: "2026-12-03T10:00:00Z",
      }),
    );
    await openC1();
    expect(screen.queryByText(/alterações que não foram salvas/)).not.toBeInTheDocument();
    expect(localStorage.getItem("atlas.noteDraft.c1")).toBeNull();
  });
});
