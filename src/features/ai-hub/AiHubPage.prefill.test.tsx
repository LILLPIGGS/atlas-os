/**
 * 0.5.2.6 — "Perguntar ao IATLAS" a partir de uma dúvida: a mensagem chega pronta e editável
 * no campo, numa conversa nova, com o escopo da disciplina — e nunca é enviada sozinha.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { iatlasDraftState } from "@/domain/doubtActions";

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  listSubjects: vi.fn(),
  listUnits: vi.fn(),
  listAiConversations: vi.fn(),
  createAiConversation: vi.fn(),
  appendAiMessage: vi.fn(),
  listAiMessages: vi.fn(),
  updateAiConversation: vi.fn(),
  deleteAiConversation: vi.fn(),
  logAiError: vi.fn(),
}));
const orchestrator = vi.hoisted(() => ({ runAssistantTurn: vi.fn() }));

vi.mock("@/services/api", () => ({ api }));
vi.mock("@/ai/orchestrator", () => orchestrator);
vi.mock("./AiImportPanel", () => ({ AiImportPanel: () => null }));

import { AiHubPage } from "./AiHubPage";

let lastState: unknown = "unset";
function StateProbe() {
  lastState = useLocation().state;
  return null;
}

const draft = iatlasDraftState(
  {
    selectedText: "tendência periódica",
    courseId: "co",
    subjectId: "quim",
    contentId: "c1",
    subjectName: "Química",
    contentTitle: "Eletronegatividade",
  },
  "d1",
);

function renderHub(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/ai", state }]}>
      <ToastProvider>
        <Routes>
          <Route
            path="/ai"
            element={
              <>
                <AiHubPage />
                <StateProbe />
              </>
            }
          />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  for (const fn of Object.values(api)) fn.mockReset();
  orchestrator.runAssistantTurn.mockReset();
  api.listCourses.mockResolvedValue([{ id: "co", name: "Engenharia" }]);
  api.listSubjects.mockResolvedValue([{ id: "quim", courseId: "co", name: "Química" }]);
  api.listUnits.mockResolvedValue([]);
  // Já existe uma conversa antiga: o rascunho não pode cair dentro dela.
  api.listAiConversations.mockResolvedValue([
    { id: "old", assistant: "iatlas", title: "Conversa antiga", titleLocked: false },
  ]);
  api.listAiMessages.mockResolvedValue([]);
  api.createAiConversation.mockResolvedValue({
    id: "conv-new",
    assistant: "iatlas",
    title: "Nova conversa",
    titleLocked: false,
  });
  api.appendAiMessage.mockResolvedValue({});
  api.updateAiConversation.mockResolvedValue({});
  orchestrator.runAssistantTurn.mockResolvedValue({ content: "ok", sources: [] });
});

describe("Perguntar ao IATLAS — mensagem preenchida", () => {
  it("preenche o campo, não envia sozinho e começa conversa nova", async () => {
    renderHub(draft);
    const box = (await screen.findByPlaceholderText(
      /Pergunte sobre seus materiais/i,
    )) as HTMLTextAreaElement;
    expect(box.value).toBe(
      "Estou com dúvida sobre tendência periódica. Você pode me explicar esse conceito de forma didática?",
    );
    await waitFor(() => expect(api.listAiConversations).toHaveBeenCalled());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    // Nada foi enviado nem gravado; a conversa antiga não foi aberta.
    expect(orchestrator.runAssistantTurn).not.toHaveBeenCalled();
    expect(api.appendAiMessage).not.toHaveBeenCalled();
    expect(api.createAiConversation).not.toHaveBeenCalled();
    expect(api.listAiMessages).not.toHaveBeenCalledWith("old");
    expect(screen.getByRole("status").textContent).toMatch(/Eletronegatividade/);
    // O estado da navegação é limpo: voltar/recarregar não repreenche.
    await waitFor(() => expect(lastState).toBeNull());
  });

  it("a mensagem é editável e só sai quando o aluno envia", async () => {
    renderHub(draft);
    const box = (await screen.findByPlaceholderText(
      /Pergunte sobre seus materiais/i,
    )) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Explique tendência periódica com exemplos." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    });
    await waitFor(() => expect(orchestrator.runAssistantTurn).toHaveBeenCalledTimes(1));
    const call = JSON.stringify(orchestrator.runAssistantTurn.mock.calls[0]);
    expect(call).toContain("Explique tendência periódica com exemplos.");
    // Escopo acadêmico interno aplicado (disciplina da dúvida).
    expect(call).toContain('"subjectId":"quim"');
    expect(api.createAiConversation).toHaveBeenCalledTimes(1);
  });

  it("sem rascunho: comportamento normal (abre a conversa mais recente, campo vazio)", async () => {
    renderHub(undefined);
    const box = (await screen.findByPlaceholderText(
      /Pergunte sobre seus materiais/i,
    )) as HTMLTextAreaElement;
    await waitFor(() => expect(api.listAiMessages).toHaveBeenCalledWith("old"));
    expect(box.value).toBe("");
  });
});

/** 0.6.0 (Mini Atlas): a aba da Central de IA fica montada; um novo "Explicar com a IA" chega por
 *  navegação com a página já aberta e precisa preencher o campo (sem enviar). */
describe("Explicar com a IA com a Central já aberta", () => {
  let go: ReturnType<typeof useNavigate> | null = null;
  function Nav() {
    go = useNavigate();
    return null;
  }

  it("um rascunho novo substitui o campo; nada é enviado", async () => {
    render(
      <MemoryRouter initialEntries={["/ai"]}>
        <ToastProvider>
          <Nav />
          <Routes>
            <Route path="/ai" element={<AiHubPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );
    const first = (await screen.findByPlaceholderText(/Pergunte sobre seus materiais/i)) as HTMLTextAreaElement;
    expect(first.value).toBe("");
    await act(async () => {
      go!("/ai", { state: draft });
    });
    await waitFor(() =>
      expect((screen.getByPlaceholderText(/Pergunte sobre seus materiais/i) as HTMLTextAreaElement).value).toBe(
        "Estou com dúvida sobre tendência periódica. Você pode me explicar esse conceito de forma didática?",
      ),
    );
    expect(orchestrator.runAssistantTurn).not.toHaveBeenCalled();
    expect(api.appendAiMessage).not.toHaveBeenCalled();
  });
});
