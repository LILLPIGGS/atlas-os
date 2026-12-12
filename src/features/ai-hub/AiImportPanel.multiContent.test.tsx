/**
 * 0.6.0 — gerar exercícios a partir de vários conteúdos (Central de IA › Somente exercícios).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { AiImportPanel } from "./AiImportPanel";

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  listSubjects: vi.fn(),
  listSemesters: vi.fn(),
  listUnits: vi.fn(),
  listContents: vi.fn(),
  importAtlasPayload: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

/** O componente Field não liga o rótulo ao controle: localiza o controle dentro do mesmo bloco. */
function control(label: string): HTMLSelectElement | HTMLInputElement {
  const el = screen.getByText(label, { selector: "label" }).parentElement?.querySelector("select, input");
  if (!el) throw new Error(`Controle não encontrado: ${label}`);
  return el as HTMLSelectElement | HTMLInputElement;
}

async function findControl(label: string) {
  await screen.findByText(label, { selector: "label" });
  return control(label);
}

const c = (id: string, title: string, unitId: string | null, position: number, subjectId = "quim") => ({
  id,
  subjectId,
  unitId,
  title,
  position,
  difficulty: 3,
  priority: 3,
  mastery: "not_started",
  createdAt: "1",
});

beforeEach(() => {
  vi.clearAllMocks();
  api.listCourses.mockResolvedValue([{ id: "co", name: "Engenharia" }]);
  api.listSemesters.mockResolvedValue([
    { id: "sem1", courseId: "co", name: "1º semestre", archived: false },
    { id: "sem2", courseId: "co", name: "2º semestre", archived: false },
  ]);
  api.listSubjects.mockResolvedValue([
    { id: "quim", courseId: "co", semesterId: "sem1", name: "Química" },
    { id: "vazia", courseId: "co", semesterId: "sem2", name: "Disciplina vazia" },
  ]);
  api.listUnits.mockImplementation(async (sid: string) =>
    sid === "quim" ? [{ id: "u1", name: "Ligações" }, { id: "u2", name: "Soluções" }] : [],
  );
  api.listContents.mockImplementation(async (sid: string) =>
    sid === "quim"
      ? [c("c1", "Iônica", "u1", 0), c("c2", "Covalente", "u1", 1), c("c3", "Concentração", "u2", 0)]
      : [],
  );
  api.importAtlasPayload.mockResolvedValue({ created: { exercises: 3 } });
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});

async function openExercises(subject = "Química") {
  render(
    <MemoryRouter>
      <ToastProvider>
        <AiImportPanel />
      </ToastProvider>
    </MemoryRouter>,
  );
  fireEvent.change(control("O que você quer produzir?"), { target: { value: "exercises_only" } });
  const course = await findControl("Curso");
  await screen.findByRole("option", { name: "Engenharia" });
  fireEvent.change(course, { target: { value: "co" } });
  await screen.findByRole("option", { name: subject });
  fireEvent.change(control("Disciplina"), { target: { value: subject === "Química" ? "quim" : "vazia" } });
  await waitFor(() => expect(api.listContents).toHaveBeenCalled());
}

const prompt = () => (screen.getByDisplayValue(/Você está produzindo material/) as HTMLTextAreaElement).value;

describe("geração de exercícios com vários conteúdos", () => {
  it("mostra o semestre quando o curso tem semestres e filtra as disciplinas", async () => {
    await openExercises();
    const sem = await findControl("Semestre (opcional)");
    fireEvent.change(sem, { target: { value: "sem2" } });
    const subjects = within(control("Disciplina") as HTMLElement).getAllByRole("option").map((o) => o.textContent);
    expect(subjects).toEqual(["Selecione…", "Disciplina vazia"]);
  });

  it("conteúdo específico funciona como antes (um conteúdo, prompt sem seleção)", async () => {
    await openExercises();
    expect(await screen.findByRole("radio", { name: "Conteúdo específico" })).toBeChecked();
    fireEvent.change(await findControl("Conteúdo"), { target: { value: "c2" } });
    expect(prompt()).toContain("contentId=c2");
    expect(prompt()).not.toContain("CONTEÚDOS SELECIONADOS (");
  });

  it("vários conteúdos: marcar, selecionar todos e desmarcar todos", async () => {
    await openExercises();
    fireEvent.click(await screen.findByRole("radio", { name: "Selecionar múltiplos conteúdos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Iônica" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Concentração" }));
    expect(screen.getByText("2 de 3 conteúdo(s) selecionado(s)")).toBeInTheDocument();
    expect(prompt()).toContain("CONTEÚDOS SELECIONADOS (2)");
    expect(prompt()).toContain('sel-1 — "Iônica" → 4 exercícios');
    expect(prompt()).toContain('sel-2 — "Concentração" → 4 exercícios');
    expect(prompt()).toContain("8 exercícios NO TOTAL");

    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByText("3 de 3 conteúdo(s) selecionado(s)")).toBeInTheDocument();
    expect(screen.getByText(/Distribuição prevista: 8 exercício/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desmarcar todos" }));
    expect(screen.getByText("0 de 3 conteúdo(s) selecionado(s)")).toBeInTheDocument();
    expect(prompt()).not.toContain("CONTEÚDOS SELECIONADOS (");
  });

  it("todos os conteúdos da disciplina (várias unidades) ou só da unidade", async () => {
    await openExercises();
    fireEvent.click(await screen.findByRole("radio", { name: "Todos os conteúdos" }));
    expect(prompt()).toContain("CONTEÚDOS SELECIONADOS (3)");
    for (const name of ["Iônica", "Covalente", "Concentração"]) {
      const box = screen.getByRole("checkbox", { name });
      expect(box).toBeChecked();
      expect(box).toBeDisabled();
    }
    fireEvent.change(control("Unidade (opcional)"), { target: { value: "u1" } });
    expect(prompt()).toContain("CONTEÚDOS SELECIONADOS (2)");
    expect(prompt()).not.toContain('"Concentração"');
  });

  it("CDX-016: mais de 40 conteúdos em \"Todos os conteúdos\" avisa e bloqueia a cópia do prompt", async () => {
    api.listContents.mockImplementation(async (sid: string) =>
      sid === "quim" ? Array.from({ length: 41 }, (_, i) => c(`c${i}`, `Conteúdo ${i}`, "u1", i)) : [],
    );
    await openExercises();
    fireEvent.click(await screen.findByRole("radio", { name: "Todos os conteúdos" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/limite por geração é 40/);
    expect(screen.getByRole("button", { name: /Copiar prompt completo/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Selecionar múltiplos conteúdos" }));
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByRole("button", { name: /Copiar prompt completo/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Conteúdo 0" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Copiar prompt completo/ })).not.toBeDisabled();
  });

  it("quantidade total × por conteúdo e aviso quando há menos exercícios que conteúdos", async () => {
    await openExercises();
    fireEvent.click(await screen.findByRole("radio", { name: "Todos os conteúdos" }));
    fireEvent.change(control("Quantidade (total da sessão)"), { target: { value: "2" } });
    expect(screen.getByText(/alguns ficarão sem exercício próprio/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Por conteúdo" }));
    expect(prompt()).toContain("2 exercícios POR CONTEÚDO (total 6)");
    expect(screen.queryByText(/alguns ficarão sem exercício próprio/)).not.toBeInTheDocument();
  });

  it("disciplina sem conteúdos: avisa e associa só à disciplina", async () => {
    await openExercises("Disciplina vazia");
    expect(await screen.findByText(/Ainda não há conteúdos aqui/)).toBeInTheDocument();
    expect(prompt()).toContain("Associe à disciplina \"Disciplina vazia\"");
  });

  it("importação envia a seleção com IDs reais e recusa resposta de outra seleção", async () => {
    await openExercises();
    fireEvent.click(await screen.findByRole("radio", { name: "Todos os conteúdos" }));
    const answer = {
      format: "atlas-ai-v1",
      version: 1,
      destination: { contentId: "c9", contents: [{ ref: "sel-1", title: "Iônica" }, { ref: "sel-2", title: "Covalente" }, { ref: "sel-3", title: "Concentração" }] },
      exercises: [
        { title: "Q1", stemMd: "?", kind: "discursive", contentRef: "sel-1" },
        { title: "Q2", stemMd: "?", kind: "discursive", contentRef: "sel-3", contentRefs: ["sel-2"] },
      ],
    };
    const input = screen.getByPlaceholderText(/Cole aqui o pacote/);
    fireEvent.change(input, { target: { value: JSON.stringify(answer) } });
    fireEvent.click(screen.getByRole("button", { name: /Validar e pré-visualizar/ }));
    await screen.findByRole("button", { name: "Confirmar importação" });
    const call = api.importAtlasPayload.mock.calls[0][0];
    expect(call.destination.contents.map((x: { contentId: string }) => x.contentId)).toEqual(["c1", "c2", "c3"]);
    expect(call.payload.destination.contentId).toBeUndefined();
    expect(call.payload.destination.contents[2]).toEqual({ ref: "sel-3", contentId: "c3", title: "Concentração" });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar importação" }));
    await waitFor(() => expect(api.importAtlasPayload).toHaveBeenCalledTimes(2));
    expect(api.importAtlasPayload.mock.calls[1][0].payload.exercises[1]).toMatchObject({ contentRef: "sel-3", contentRefs: ["sel-3", "sel-2"] });

    // A pessoa troca a seleção depois de copiar o prompt: a resposta antiga é recusada.
    fireEvent.change(control("Unidade (opcional)"), { target: { value: "u1" } });
    fireEvent.change(input, { target: { value: JSON.stringify(answer) } });
    fireEvent.click(screen.getByRole("button", { name: /Validar e pré-visualizar/ }));
    expect(await screen.findByText(/mudaram depois que o prompt foi copiado/)).toBeInTheDocument();
    expect(api.importAtlasPayload).toHaveBeenCalledTimes(2);
  });
});
