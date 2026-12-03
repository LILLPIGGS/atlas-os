/**
 * Regressão ATL-003 / ATL-005 — o chat nunca pode ficar preso em "busy"
 * nem gerar rejeição não tratada após uma falha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";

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

import { ChatPanel } from "./ChatPanel";

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);

function renderChat() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <ChatPanel />
      </ToastProvider>
    </MemoryRouter>,
  );
}

async function typeAndSend(text: string) {
  const box = screen.getByPlaceholderText(/Pergunte sobre seus materiais/i);
  fireEvent.change(box, { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  });
  return box as HTMLTextAreaElement;
}

beforeEach(() => {
  unhandled.length = 0;
  process.on("unhandledRejection", onUnhandled);
  Element.prototype.scrollIntoView = vi.fn();
  for (const fn of Object.values(api)) fn.mockReset();
  orchestrator.runAssistantTurn.mockReset();
  api.listCourses.mockResolvedValue([]);
  api.listSubjects.mockResolvedValue([]);
  api.listUnits.mockResolvedValue([]);
  api.listAiConversations.mockResolvedValue([]);
  api.createAiConversation.mockResolvedValue({
    id: "conv-1",
    assistant: "iatlas",
    title: "Nova conversa",
    titleLocked: false,
  });
  api.listAiMessages.mockResolvedValue([]);
  api.updateAiConversation.mockResolvedValue({});
  api.logAiError.mockResolvedValue(undefined);
});

afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
});

describe("ChatPanel — recuperação após falhas", () => {
  it("não entrega o histórico do IATLAS a outro assistente durante a troca", async () => {
    const privateText = "Marcador sintético do histórico IATLAS";
    let resolveGpt!: (rows: unknown[]) => void;
    const gptRows = new Promise<unknown[]>((resolve) => { resolveGpt = resolve; });
    api.listAiConversations.mockImplementation((assistant) =>
      assistant === "iatlas"
        ? Promise.resolve([{ id: "local", assistant: "iatlas", title: "Local", titleLocked: true }])
        : gptRows,
    );
    api.listAiMessages.mockImplementation(async (id) =>
      id === "local" ? [{ id: "m1", conversationId: "local", role: "user", content: privateText }] : [],
    );
    api.appendAiMessage.mockResolvedValue({});
    orchestrator.runAssistantTurn.mockResolvedValue({ content: "Resposta simulada", sources: [] });
    try {
      renderChat();
      await screen.findByText(privateText);
      fireEvent.click(screen.getByRole("button", { name: /^GPT/ }));
      fireEvent.change(screen.getByPlaceholderText(/Mensagem para o assistente externo/i), {
        target: { value: "Pergunta sintética para GPT" },
      });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })); });
      for (const [turn] of orchestrator.runAssistantTurn.mock.calls) {
        expect(turn.history).not.toContainEqual({ role: "user", content: privateText });
      }
      expect(api.appendAiMessage).not.toHaveBeenCalledWith(expect.objectContaining({ conversationId: "local" }));
    } finally {
      await act(async () => { resolveGpt([]); });
    }
  });

  it("libera o envio mesmo quando a releitura do histórico após falha fica pendente", async () => {
    let resolveHistory!: (rows: unknown[]) => void;
    const pendingHistory = new Promise<unknown[]>((resolve) => { resolveHistory = resolve; });
    const initial = [{ id: "m1", conversationId: "conv-1", role: "user", content: "Mensagem anterior" }];
    api.listAiConversations.mockResolvedValue([{ id: "conv-1", assistant: "iatlas", title: "Conversa" }]);
    api.listAiMessages.mockResolvedValueOnce(initial).mockReturnValue(pendingHistory);
    api.appendAiMessage.mockResolvedValue({});
    orchestrator.runAssistantTurn.mockRejectedValue(new Error("Falha simulada de provedor"));
    try {
      renderChat();
      await screen.findByText("Mensagem anterior");
      const box = await typeAndSend("Nova mensagem");
      expect(await screen.findByText("Falha simulada de provedor")).toBeInTheDocument();
      expect(box).not.toBeDisabled();
    } finally {
      await act(async () => { resolveHistory(initial); });
    }
  });

  it("ignora a criação de uma conversa local que termina após a troca para GPT", async () => {
    const localText = "Marcador sintético de uma conversa local";
    let finishCreation!: (conversation: unknown) => void;
    const pendingCreation = new Promise<unknown>((resolve) => { finishCreation = resolve; });
    const local = { id: "local", assistant: "iatlas", title: "Conversa local", titleLocked: true };
    const external = { id: "external", assistant: "openai", title: "Conversa GPT", titleLocked: true };
    api.createAiConversation.mockReturnValue(pendingCreation);
    api.listAiConversations.mockImplementation(async (assistant) => assistant === "iatlas" ? [local] : [external]);
    api.listAiMessages.mockImplementation(async (id) => id === "local"
      ? [{ id: "m1", conversationId: "local", role: "user", content: localText }]
      : []);
    api.appendAiMessage.mockResolvedValue({});
    orchestrator.runAssistantTurn.mockResolvedValue({ content: "Resposta simulada", sources: [] });

    renderChat();
    await screen.findByText(localText);
    fireEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
    fireEvent.click(screen.getByRole("button", { name: /^GPT/ }));
    await screen.findByText(external.title);
    await act(async () => { finishCreation({ ...local, id: "local-late" }); });

    expect(screen.queryByText(localText)).not.toBeInTheDocument();
    expect(screen.queryByText(local.title)).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Mensagem para o assistente externo/i), {
      target: { value: "Pergunta sintética" },
    });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })); });
    expect(api.appendAiMessage).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "external" }));
    expect(orchestrator.runAssistantTurn).toHaveBeenCalledWith(expect.objectContaining({ assistant: "openai", history: [] }));
  });

  it("ATL-005: falha ao gravar a mensagem do usuário não deixa o chat travado", async () => {
    api.appendAiMessage.mockRejectedValueOnce("poisoned lock: another task failed inside");
    renderChat();
    const box = await typeAndSend("Olá, ação e reação");
    await waitFor(() => expect(box).not.toBeDisabled());
    expect(await screen.findByText(/poisoned lock|não foi possível/i)).toBeInTheDocument();
    expect(orchestrator.runAssistantTurn).not.toHaveBeenCalled();
  });

  it("ATL-005: falha ao criar a conversa não deixa o chat travado", async () => {
    api.createAiConversation.mockRejectedValueOnce(new Error("Falha ao criar conversa"));
    renderChat();
    const box = await typeAndSend("Olá");
    await waitFor(() => expect(box).not.toBeDisabled());
  });

  it("ATL-003: erro do provedor com acentos e falha do log não geram rejeição não tratada", async () => {
    api.appendAiMessage.mockResolvedValue({});
    orchestrator.runAssistantTurn.mockRejectedValueOnce(
      new Error("GPT requer chave da API OpenAI. Assinatura ChatGPT web não inclui créditos."),
    );
    api.logAiError.mockRejectedValueOnce("falha ao registrar erro");
    renderChat();
    const box = await typeAndSend("Explique a ligação covalente 💧");
    await waitFor(() => expect(box).not.toBeDisabled());
    await new Promise((r) => setTimeout(r, 20));
    expect(unhandled).toEqual([]);
    expect(api.logAiError).toHaveBeenCalled();
  });

  it("recupera a conversa: após um erro, a próxima mensagem funciona e o histórico é recarregado", async () => {
    api.appendAiMessage.mockRejectedValueOnce("erro transitório").mockResolvedValue({});
    orchestrator.runAssistantTurn.mockResolvedValue({
      content: "Resposta sobre termodinâmica ✓",
      sources: [],
      model: "iatlas-local",
      grounded: false,
    });
    api.listAiMessages.mockResolvedValue([
      { id: "m1", conversationId: "conv-1", role: "user", content: "Segunda tentativa", createdAt: "1" },
      {
        id: "m2",
        conversationId: "conv-1",
        role: "assistant",
        content: "Resposta sobre termodinâmica ✓",
        createdAt: "2",
      },
    ]);
    renderChat();
    const box = await typeAndSend("Primeira tentativa");
    await waitFor(() => expect(box).not.toBeDisabled());
    await typeAndSend("Segunda tentativa");
    expect(await screen.findByText("Resposta sobre termodinâmica ✓")).toBeInTheDocument();
    await waitFor(() => expect(box).not.toBeDisabled());
  });
});

describe("ChatPanel — experiência da conversa (0.5.2.5)", () => {
  it("ATL-023: a pergunta aparece imediatamente e há indicador enquanto a IATLAS consulta", async () => {
    api.appendAiMessage.mockResolvedValue({ id: "u1", createdAt: "1" });
    let finish: (v: unknown) => void = () => undefined;
    orchestrator.runAssistantTurn.mockReturnValue(new Promise((r) => (finish = r)));
    renderChat();
    await typeAndSend("O que é eletronegatividade?");
    expect(await screen.findByText("O que é eletronegatividade?")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Consultando seus materiais/);
    await act(async () => {
      finish({ content: "ok", sources: [], model: "iatlas-local", grounded: false });
    });
  });

  it("ATL-035: resposta antiga com HTML literal é exibida formatada", async () => {
    api.listAiConversations.mockResolvedValue([
      { id: "conv-old", assistant: "iatlas", title: "Antiga", createdAt: "1", updatedAt: "1" },
    ]);
    api.listAiMessages.mockResolvedValue([
      {
        id: "a1",
        conversationId: "conv-old",
        role: "assistant",
        content: "<h2>Uso da vírgula</h2><p>A vírgula separa termos.</p>",
        createdAt: "1",
      },
    ]);
    const { container } = renderChat();
    fireEvent.click(await screen.findByText("Antiga"));
    expect(await screen.findByRole("heading", { name: "Uso da vírgula" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/<h2>|<\/p>/);
  });

  it("fontes aparecem de forma discreta abaixo da resposta", async () => {
    api.listAiConversations.mockResolvedValue([
      { id: "conv-old", assistant: "iatlas", title: "Com fontes", createdAt: "1", updatedAt: "1" },
    ]);
    api.listAiMessages.mockResolvedValue([
      {
        id: "a1",
        conversationId: "conv-old",
        role: "assistant",
        content: "A eletronegatividade é…",
        sourcesJson: JSON.stringify([
          {
            type: "content",
            id: "c1",
            title: "Eletronegatividade",
            subjectName: "Química",
            unitName: "Ligações químicas",
            href: "#/study/c1",
          },
        ]),
        createdAt: "1",
      },
    ]);
    renderChat();
    fireEvent.click(await screen.findByText("Com fontes"));
    const links = await screen.findAllByText("Química › Ligações químicas › Eletronegatividade");
    expect(links.length).toBeGreaterThan(0);
  });
});
