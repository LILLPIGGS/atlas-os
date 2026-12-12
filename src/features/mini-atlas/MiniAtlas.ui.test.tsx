/**
 * Mini Atlas — janela, atalho, abas, navegação independente, persistência por perfil e ações de
 * seleção. Páginas pesadas (conteúdo, IA, ferramentas…) viram stubs com estado próprio: o que se
 * testa aqui é a janela e a navegação; a sincronização dos dados está em ContentPage.miniSync.test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation, useParams } from "react-router-dom";
import { useState } from "react";
import { ToastProvider } from "@/components/ui/Toast";
import { setStorageProfile } from "@/lib/profileStorage";
import { registerPendingSave, resetPendingSavesForTests } from "@/lib/pendingSaves";

// jsdom não tem PointerEvent: sem ele, `button`/`clientX` não chegam ao handler.
if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as unknown as { PointerEvent: typeof PointerEventPolyfill }).PointerEvent = PointerEventPolyfill;
}

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  listSemesters: vi.fn(),
  listSubjects: vi.fn(),
  listUnits: vi.fn(),
  listContents: vi.fn(),
  createContent: vi.fn(),
  getContent: vi.fn(),
  getSubject: vi.fn(),
  getUnit: vi.fn(),
  searchGlobal: vi.fn(),
  listLibrary: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

function StubContent() {
  const { id } = useParams();
  return <div data-testid="stub-content">conteúdo {id}</div>;
}
function StubAi() {
  const [q, setQ] = useState("");
  return <input aria-label="Pergunta para a IA" value={q} onChange={(e) => setQ(e.target.value)} />;
}
const stub = (name: string) => () => <div>{name}</div>;
vi.mock("@/features/study/ContentPage", () => ({ ContentPage: StubContent }));
vi.mock("@/features/ai-hub/AiHubPage", () => ({ AiHubPage: StubAi }));
vi.mock("@/features/exercises/ExercisesPage", () => ({ ExercisesPage: stub("Exercícios") }));
vi.mock("@/features/exercises/ExerciseDetailPage", () => ({ ExerciseDetailPage: stub("Exercício") }));
vi.mock("@/features/doubts/DoubtsPage", () => ({ DoubtsPage: stub("Dúvidas") }));
vi.mock("@/features/library/LibraryPage", () => ({ LibraryPage: stub("Biblioteca") }));
vi.mock("@/features/tools/ScientificCalculatorPage", () => ({ ScientificCalculatorPage: stub("Calculadora") }));
vi.mock("@/features/tools/CalculationsPage", () => ({ CalculationsPage: stub("Cálculos") }));
vi.mock("@/features/tools/GraphBuilderPage", () => ({ GraphBuilderPage: stub("Gráficos") }));
vi.mock("@/features/tools/UnitConverterPage", () => ({ UnitConverterPage: stub("Conversor") }));
vi.mock("@/features/tools/EngineeringExtrasPage", () => ({ EngineeringExtrasPage: stub("Constantes") }));
vi.mock("@/features/academic/SubjectDetailPage", () => ({ SubjectDetailPage: stub("Disciplina") }));
vi.mock("@/features/academic/UnitDetailPage", () => ({ UnitDetailPage: stub("Unidade") }));

import { MiniAtlasProvider } from "./MiniAtlasContext";
import { MiniAtlasButton, MiniAtlasHost, useMiniAtlasShell } from "./MiniAtlasHost";
import { SelectionActions } from "./SelectionActions";
import { MIN_W } from "./miniAtlasState";

function MainShell() {
  const inset = useMiniAtlasShell();
  const loc = useLocation();
  return (
    <main data-testid="shell" style={{ paddingLeft: inset.left, paddingRight: inset.right }}>
      <MiniAtlasButton />
      <span data-testid="main-path">{loc.pathname}</span>
      <input aria-label="Campo do Atlas principal" />
      <p data-testid="main-text">Uma função associa cada elemento a um único valor.</p>
      <Link to="/academic">ir para Acadêmico</Link>
      <SelectionActions />
    </main>
  );
}

function renderApp() {
  return render(
    <ToastProvider>
      <MiniAtlasProvider>
        <MemoryRouter initialEntries={["/study/k1"]}>
          <MainShell />
        </MemoryRouter>
        <MiniAtlasHost />
      </MiniAtlasProvider>
    </ToastProvider>,
  );
}

const win = () => screen.getByTestId("mini-atlas");
const openWindow = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Abrir o Mini Atlas" }));
  return screen.findByTestId("mini-atlas", {}, { timeout: 5000 });
};
const pointer = (el: Element, type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number) =>
  fireEvent[type](el, { clientX: x, clientY: y, button: 0, pointerId: 1 });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetPendingSavesForTests();
  setStorageProfile(null);
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1400 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  api.listCourses.mockResolvedValue([
    { id: "k1", name: "Pré-Engenharia" },
    { id: "k2", name: "Pré-Engenharia Pessoal" },
  ]);
  api.listSemesters.mockResolvedValue([]);
  api.listSubjects.mockImplementation(async (courseId?: string) =>
    [
      { id: "s1", courseId: "k1", name: "Pré-Cálculo" },
      { id: "s2", courseId: "k2", name: "Pré-Cálculo (pessoal)" },
    ].filter((s) => !courseId || s.courseId === courseId),
  );
  api.listUnits.mockResolvedValue([{ id: "u2", subjectId: "s2", name: "Funções", position: 0 }]);
  api.listContents.mockResolvedValue([{ id: "n2", subjectId: "s2", unitId: "u2", title: "Minhas anotações pessoais", mastery: "studying", position: 0 }]);
  api.searchGlobal.mockResolvedValue({ subjects: [], contents: [{ id: "n2", name: "Minhas anotações pessoais", type: "content" }], exercises: [] });
  api.listLibrary.mockResolvedValue([]);
  api.getContent.mockResolvedValue({ id: "k1c", subjectId: "s1", unitId: null, title: "Conceito de função" });
  api.getSubject.mockResolvedValue({ id: "s1", courseId: "k1", name: "Pré-Cálculo" });
});

afterEach(() => {
  cleanup();
  setStorageProfile(null);
});

describe("abrir, ocultar e fechar", () => {
  it("botão global abre; o mesmo botão e o atalho Ctrl+Shift+M ocultam e mostram sem perder nada", async () => {
    renderApp();
    expect(screen.queryByTestId("mini-atlas")).toBeNull();
    await openWindow();
    expect(win().getAttribute("aria-modal")).toBe("false");
    // Atalho funciona até com o foco num campo do Atlas principal.
    const field = screen.getByLabelText("Campo do Atlas principal");
    field.focus();
    fireEvent.keyDown(field, { key: "M", code: "KeyM", ctrlKey: true, shiftKey: true });
    expect(win().hidden).toBe(true);
    expect(screen.getByRole("region", { name: "Mini Atlas minimizado" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "m", code: "KeyM", ctrlKey: true, shiftKey: true });
    expect(win().hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Ocultar o Mini Atlas" }));
    expect(win().hidden).toBe(true);
  });

  it("não é modal: o Atlas principal continua editável e navegável com a janela aberta", async () => {
    renderApp();
    await openWindow();
    const field = screen.getByLabelText("Campo do Atlas principal") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "digitando no principal" } });
    expect(field.value).toBe("digitando no principal");
    fireEvent.click(screen.getByText("ir para Acadêmico"));
    expect(screen.getByTestId("main-path").textContent).toBe("/academic");
    expect(win()).toBeTruthy();
  });

  it("fechar grava o pendente antes; se a gravação falhar, a janela fica e avisa", async () => {
    renderApp();
    await openWindow();
    const off = registerPendingSave("note:x", {
      label: "Minhas anotações",
      flush: () => Promise.reject(new Error("disco cheio")),
      isDirty: () => true,
      hasRecovery: () => true,
    });
    await act(async () => {
      fireEvent.click(within(win()).getByRole("button", { name: "Fechar" }));
    });
    expect(await within(win()).findByRole("alert")).toBeTruthy();
    expect(within(win()).getByRole("alert").textContent).toMatch(/disco cheio/);
    off();
    await act(async () => {
      fireEvent.click(within(win()).getByRole("button", { name: "Fechar" }));
    });
    await waitFor(() => expect(screen.queryByTestId("mini-atlas")).toBeNull());
  });
});

describe("janela", () => {
  it("move pela barra de título e redimensiona por bordas e cantos, com tamanho mínimo", async () => {
    renderApp();
    await openWindow();
    const start = { left: parseFloat(win().style.left), top: parseFloat(win().style.top), w: parseFloat(win().style.width), h: parseFloat(win().style.height) };
    const title = screen.getByTestId("mini-titlebar");
    pointer(title, "pointerDown", 500, 100);
    pointer(win(), "pointerMove", 400, 160);
    pointer(win(), "pointerUp", 400, 160);
    expect(parseFloat(win().style.left)).toBe(start.left - 100);
    expect(parseFloat(win().style.top)).toBe(start.top + 60);

    const se = screen.getByTestId("mini-resize-se");
    pointer(se, "pointerDown", 0, 0);
    pointer(win(), "pointerMove", 80, 50);
    pointer(win(), "pointerUp", 80, 50);
    expect(parseFloat(win().style.width)).toBe(start.w + 80);
    expect(parseFloat(win().style.height)).toBe(start.h + 50);

    const w = screen.getByTestId("mini-resize-w");
    pointer(w, "pointerDown", 0, 0);
    pointer(win(), "pointerMove", 2000, 0);
    pointer(win(), "pointerUp", 2000, 0);
    expect(parseFloat(win().style.width)).toBe(MIN_W);
    for (const edge of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) expect(screen.getByTestId(`mini-resize-${edge}`)).toBeTruthy();
  });

  it("minimiza, maximiza, restaura e fixa nas laterais (o principal encolhe)", async () => {
    renderApp();
    await openWindow();
    fireEvent.click(within(win()).getByRole("button", { name: "Maximizar" }));
    expect(win().dataset.maximized).toBe("true");
    fireEvent.click(within(win()).getByRole("button", { name: "Restaurar" }));
    expect(win().dataset.maximized).toBe("false");
    fireEvent.click(within(win()).getByRole("button", { name: "Fixar à direita" }));
    expect(win().dataset.docked).toBe("right");
    const width = parseFloat(win().style.width);
    expect(screen.getByTestId("shell").style.paddingRight).toBe(`${width}px`);
    // Só a borda interna redimensiona quando fixada.
    expect(screen.queryByTestId("mini-resize-e")).toBeNull();
    expect(screen.getByTestId("mini-resize-w")).toBeTruthy();
    fireEvent.click(within(win()).getByRole("button", { name: "Soltar da lateral" }));
    expect(win().dataset.docked).toBe("");
    expect(screen.getByTestId("shell").style.paddingRight).toBe("0px");
    fireEvent.click(within(win()).getByRole("button", { name: "Fixar à esquerda" }));
    expect(screen.getByTestId("shell").style.paddingLeft).not.toBe("0px");
    fireEvent.click(within(win()).getByRole("button", { name: "Minimizar" }));
    expect(win().hidden).toBe(true);
    expect(screen.getByTestId("shell").style.paddingLeft).toBe("0px");
    fireEvent.click(screen.getByRole("button", { name: "Restaurar Mini Atlas" }));
    expect(win().hidden).toBe(false);
  });
});

describe("abas e navegação independente", () => {
  it("trocar de aba preserva o que estava sendo digitado; fechar uma aba não afeta as outras", async () => {
    renderApp();
    await openWindow();
    fireEvent.click(within(win()).getByRole("button", { name: "Nova aba" }));
    fireEvent.click(within(win()).getByRole("menuitem", { name: /Central de IA/ }));
    const input = (await within(win()).findByLabelText("Pergunta para a IA")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "o que é domínio?" } });
    fireEvent.click(within(win()).getByRole("tab", { name: /Anotações/ }));
    expect(within(win()).getByLabelText("Pergunta para a IA").closest("[role=tabpanel]")!.hasAttribute("hidden")).toBe(true);
    fireEvent.click(within(win()).getByRole("tab", { name: /Central de IA/ }));
    expect((within(win()).getByLabelText("Pergunta para a IA") as HTMLInputElement).value).toBe("o que é domínio?");
    fireEvent.click(within(win()).getByRole("button", { name: "Fechar aba Anotações" }));
    expect(within(win()).queryByRole("tab", { name: /Anotações/ })).toBeNull();
    expect((within(win()).getByLabelText("Pergunta para a IA") as HTMLInputElement).value).toBe("o que é domínio?");
  });

  it("navegar no Mini não muda a tela principal e vice-versa; voltar funciona na aba", async () => {
    renderApp();
    await openWindow();
    const picker = await within(win()).findByTestId("academic-picker");
    await waitFor(() => expect(within(picker).getAllByRole("option").length).toBeGreaterThan(2));
    fireEvent.change(within(picker).getByLabelText("Curso"), { target: { value: "k2" } });
    await waitFor(() => expect(within(win()).getByLabelText("Disciplina")).toBeTruthy());
    await waitFor(() => expect(within(within(win()).getByLabelText("Disciplina")).getAllByRole("option").length).toBe(2));
    fireEvent.change(within(win()).getByLabelText("Disciplina"), { target: { value: "s2" } });
    fireEvent.click(await within(win()).findByText("Minhas anotações pessoais"));
    expect(await within(win()).findByTestId("stub-content")).toBeTruthy();
    expect(within(win()).getByTestId("mini-path").textContent).toBe("/study/n2");
    expect(screen.getByTestId("main-path").textContent).toBe("/study/k1");
    fireEvent.click(screen.getByText("ir para Acadêmico"));
    expect(within(win()).getByTestId("mini-path").textContent).toBe("/study/n2");
    fireEvent.click(within(win()).getByRole("button", { name: "Voltar" }));
    expect(within(win()).getByTestId("mini-path").textContent).toBe("/");
    expect(screen.getByTestId("main-path").textContent).toBe("/academic");
  });

  it("cria uma anotação em outro curso pelo Mini e abre nela", async () => {
    api.createContent.mockResolvedValue({ id: "novo", subjectId: "s2", unitId: null, title: "Definição de função" });
    renderApp();
    await openWindow();
    const picker = await within(win()).findByTestId("academic-picker");
    await waitFor(() => expect(within(picker).getAllByRole("option").length).toBeGreaterThan(2));
    fireEvent.change(within(picker).getByLabelText("Curso"), { target: { value: "k2" } });
    await waitFor(() => expect(within(within(win()).getByLabelText("Disciplina")).getAllByRole("option").length).toBe(2));
    fireEvent.change(within(win()).getByLabelText("Disciplina"), { target: { value: "s2" } });
    fireEvent.change(await within(win()).findByLabelText("Título da nova anotação"), { target: { value: "Definição de função" } });
    fireEvent.click(within(win()).getByRole("button", { name: /Criar/ }));
    await waitFor(() => expect(api.createContent).toHaveBeenCalledWith({ subjectId: "s2", unitId: null, title: "Definição de função" }));
    expect(await within(win()).findByText("conteúdo novo")).toBeTruthy();
  });
});

describe("persistência e contas", () => {
  it("reabre com as mesmas abas, aba ativa e caminho (reinício)", async () => {
    const first = renderApp();
    await openWindow();
    fireEvent.click(within(win()).getByRole("button", { name: "Nova aba" }));
    fireEvent.click(within(win()).getByRole("menuitem", { name: /Fórmulas/ }));
    await act(() => new Promise((r) => setTimeout(r, 260)));
    first.unmount();
    renderApp();
    const w = await screen.findByTestId("mini-atlas", {}, { timeout: 5000 });
    expect(within(w).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Anotações", "Fórmulas"]);
    expect(within(w).getByRole("tab", { selected: true }).textContent).toBe("Fórmulas");
  });

  it("outra conta não vê as abas nem o estado do Mini Atlas da conta anterior", async () => {
    setStorageProfile("11111111-1111-4111-8111-111111111111");
    const a = renderApp();
    await openWindow();
    await act(() => new Promise((r) => setTimeout(r, 260)));
    a.unmount();
    setStorageProfile("22222222-2222-4222-8222-222222222222");
    renderApp();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByTestId("mini-atlas")).toBeNull();
  });
});

describe("ações sobre o trecho selecionado no Atlas principal", () => {
  function selectMainText() {
    const p = screen.getByTestId("main-text");
    const text = p.firstChild!;
    vi.spyOn(window, "getSelection").mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      anchorNode: text,
      toString: () => "Uma função associa cada elemento",
      getRangeAt: () => ({ getBoundingClientRect: () => ({ top: 200, bottom: 220, left: 100, width: 200, height: 20 }) }),
    } as unknown as Selection);
    fireEvent.mouseUp(p);
  }

  afterEach(() => vi.restoreAllMocks());

  it("Pesquisar abre a pesquisa do Mini com o trecho, sem mudar a tela principal", async () => {
    renderApp();
    selectMainText();
    fireEvent.click(await screen.findByRole("button", { name: "Pesquisar no Mini Atlas" }));
    const w = await screen.findByTestId("mini-atlas", {}, { timeout: 5000 });
    expect(((await within(w).findByLabelText("Pesquisar no Atlas")) as HTMLInputElement).value).toBe("Uma função associa cada elemento");
    expect(screen.getByTestId("main-path").textContent).toBe("/study/k1");
  });

  it("Anotar leva o trecho ao Mini para escolher a anotação de destino (nada é gravado antes)", async () => {
    renderApp();
    selectMainText();
    fireEvent.click(await screen.findByRole("button", { name: /Anotar/ }));
    const w = await screen.findByTestId("mini-atlas", {}, { timeout: 5000 });
    expect(await within(w).findByText("Uma função associa cada elemento")).toBeTruthy();
    expect(within(w).getByRole("button", { name: "Adicionar à anotação" }).hasAttribute("disabled")).toBe(true);
  });

  it("seleção dentro do próprio Mini Atlas não mostra a barra", async () => {
    renderApp();
    await openWindow();
    const inside = within(win()).getByTestId("mini-titlebar");
    vi.spyOn(window, "getSelection").mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      anchorNode: inside,
      toString: () => "Mini Atlas",
      getRangeAt: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 10, left: 0, width: 10, height: 10 }) }),
    } as unknown as Selection);
    fireEvent.mouseUp(inside);
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(screen.queryByRole("toolbar", { name: /Mini Atlas: ações/ })).toBeNull();
  });
});
