/**
 * 0.5.2.6 — sessões de estudo na interface: navegação, pular, revelar, avaliação só depois de
 * revelar, encerramento antecipado, resultado e opções ao final, retomada após recarregar.
 * O "host" é um backend falso em memória com a mesma regra de domínio (o host real é testado
 * em `src-tauri/src/commands/study_tests.rs`).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import type { StudySessionBackend } from "@/services/studySessionBackend";
import type { SessionSummary, StudySession } from "@/types/study";

const api = vi.hoisted(() => ({
  listRelatedMaterials: vi.fn(),
  getDueFlashcards: vi.fn(),
  getContent: vi.fn(),
  getExercise: vi.fn(),
  listFlashcards: vi.fn(),
  getContentNeighbors: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

import { StudySessionRoute, StudySessionPage } from "./StudySessionPage";

// ---- backend falso com a regra de domínio ----------------------------------------------------
function fakeBackend(mastery: { value: string }) {
  const sessions = new Map<string, { s: StudySession; answers: { itemId: string; outcome: "correct" | "wrong"; rating: string | null }[]; done?: SessionSummary }>();
  let n = 0;
  const calls = { start: 0, answers: [] as unknown[] };
  const backend: StudySessionBackend = {
    appliesMastery: true,
    async start(kind, contentId, itemIds) {
      calls.start++;
      const s: StudySession = { id: `s${++n}`, kind, contentId, itemIds, status: "active", masteryBefore: mastery.value, startedAt: "t" };
      sessions.set(s.id, { s, answers: [] });
      return s;
    },
    async detail(id) {
      const x = sessions.get(id)!;
      return { session: x.s, answers: [...x.answers] };
    },
    async answer(input) {
      calls.answers.push(input);
      const x = sessions.get(input.sessionId)!;
      if (x.answers.some((a) => a.itemId === input.itemId)) return { outcome: "correct", duplicate: true, masteryAfter: mastery.value };
      const outcome = input.rating ? (input.rating === "again" ? "wrong" : "correct") : input.isCorrect ? "correct" : "wrong";
      x.answers.push({ itemId: input.itemId, outcome, rating: input.rating ?? null });
      if (outcome === "wrong") mastery.value = "understood"; // erro rebaixa na hora
      return { outcome, duplicate: false, masteryAfter: mastery.value };
    },
    async finish(id, endedEarly) {
      const x = sessions.get(id)!;
      if (x.done) return x.done;
      const correct = x.answers.filter((a) => a.outcome === "correct").length;
      const wrong = x.answers.length - correct;
      const total = x.s.itemIds.length;
      const granted = !endedEarly && wrong === 0 && correct === total && total > 0 && !!x.s.contentId;
      if (granted) mastery.value = "mastered";
      x.s = { ...x.s, status: endedEarly ? "ended_early" : "completed" };
      x.done = {
        sessionId: id, kind: x.s.kind, contentId: x.s.contentId, status: x.s.status, total,
        answered: x.answers.length, correct, wrong, skipped: total - x.answers.length,
        masteryBefore: x.s.masteryBefore, masteryAfter: mastery.value, grantedMastery: granted,
      };
      return x.done;
    },
  };
  return { backend, calls };
}

const card = (id: string, front: string) => ({
  id, deckId: "d1", frontMd: front, backMd: `verso ${front}`, easeFactor: 2.5, intervalDays: 0,
  repetitions: 0, lapses: 0, createdAt: "1", updatedAt: "1",
});

let where = "";
function Probe() {
  const l = useLocation();
  where = l.pathname + l.search;
  return null;
}

function renderSession(url: string, backend: StudySessionBackend) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <Routes>
          <Route path="/study/session" element={<StudySessionPage backend={backend} />} />
          <Route path="*" element={<div>fora da sessão</div>} />
        </Routes>
        <Probe />
      </ToastProvider>
    </MemoryRouter>,
  );
}

const reveal = () => fireEvent.click(screen.getByRole("button", { name: "Mostrar resposta" }));
const rate = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.listRelatedMaterials.mockResolvedValue({ contentId: "c1", exerciseIds: ["e1"], flashcardIds: ["f1", "f2", "f3"], mindMaps: [], doubtIds: [] });
  api.getContent.mockResolvedValue({ id: "c1", title: "Eletronegatividade" });
  api.listFlashcards.mockResolvedValue([card("f1", "Frente 1"), card("f2", "Frente 2"), card("f3", "Frente 3")]);
  api.getContentNeighbors.mockResolvedValue({ subjectId: "q", unitId: "u", index: 0, total: 2, previous: null, next: { id: "c2", title: "Polaridade" } });
  api.getExercise.mockImplementation(async (id: string) => ({
    id, title: `Questão ${id}`, stemMd: "Quanto é 1+1?", kind: "multiple_choice",
    optionsJson: JSON.stringify([{ id: "A", text: "1", correct: false }, { id: "B", text: "2", correct: true }]),
    answerMd: "2", solutionMd: null, difficulty: 1, createdAt: "1", updatedAt: "1",
  }));
});

describe("sessão de flashcards", () => {
  it("avaliação só aparece depois de revelar; sessão completa e limpa concede Dominado", async () => {
    const m = { value: "understood" };
    const { backend, calls } = fakeBackend(m);
    renderSession("/study/session?kind=flashcards&content=c1", backend);
    expect(await screen.findByText("Frente 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bom" })).toBeNull();
    // a URL ganha o id da sessão (recarregar retoma a mesma)
    await waitFor(() => expect(where).toContain("session=s1"));
    for (const front of ["Frente 1", "Frente 2", "Frente 3"]) {
      await screen.findByText(front);
      reveal();
      await act(async () => rate("Bom"));
    }
    expect(await screen.findByText("Resultado da sessão")).toBeTruthy();
    expect(screen.getByText(/o conteúdo está Dominado/)).toBeTruthy();
    expect(calls.start).toBe(1);
    expect(calls.answers).toHaveLength(3);
  });

  it("anterior/próximo sem revelar; pular não é erro; voltar não permite avaliar de novo", async () => {
    const { backend, calls } = fakeBackend({ value: "studying" });
    renderSession("/study/session?kind=flashcards&content=c1", backend);
    await screen.findByText("Frente 1");
    fireEvent.click(screen.getByRole("button", { name: /Pular/ }));
    await screen.findByText("Frente 2");
    expect(screen.getByText(/1 pulado/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    await screen.findByText("Frente 1");
    reveal();
    await act(async () => rate("Errei"));
    // avança para o próximo sem resposta (Frente 2); volta ao 1: já avaliado, sem botões
    await screen.findByText("Frente 2");
    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    expect(await screen.findByText(/Avaliado: Errei/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bom" })).toBeNull();
    expect(calls.answers).toHaveLength(1);
  });

  it("encerrar antes do fim pede confirmação, mantém o erro e não concede", async () => {
    const m = { value: "mastered" };
    const { backend } = fakeBackend(m);
    renderSession("/study/session?kind=flashcards&content=c1", backend);
    await screen.findByText("Frente 1");
    reveal();
    await act(async () => rate("Errei"));
    expect(m.value).toBe("understood"); // gravado na hora
    fireEvent.click(screen.getByRole("button", { name: /Encerrar sessão/ }));
    expect(screen.getByRole("alertdialog").textContent).toMatch(/2 item\(ns\) ficam sem resposta/);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Encerrar e ver o resultado/ })));
    expect(await screen.findByText("Resultado da sessão")).toBeTruthy();
    expect(screen.getByText(/ficou como Compreendido/)).toBeTruthy();
    expect(screen.getByText("Sessão encerrada antes do fim.")).toBeTruthy();
    // opções: praticar exercícios (destaque por ter erro), rever o conteúdo, próximo, voltar
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining([
      "Praticar exercícios relacionados",
      "Rever o conteúdo para corrigir os erros",
      "Continuar: próximo conteúdo da unidade",
      "Voltar às anotações",
    ]));
  });

  it("teclado: espaço revela e 1–4 avaliam", async () => {
    const { backend, calls } = fakeBackend({ value: "studying" });
    renderSession("/study/session?kind=flashcards&content=c1", backend);
    await screen.findByText("Frente 1");
    fireEvent.keyDown(window, { key: "3" }); // antes de revelar: ignorado
    expect(calls.answers).toHaveLength(0);
    fireEvent.keyDown(window, { key: " " });
    expect(await screen.findByText("verso Frente 1")).toBeTruthy();
    await act(async () => fireEvent.keyDown(window, { key: "3" }));
    expect(calls.answers).toEqual([expect.objectContaining({ itemId: "f1", rating: "good" })]);
  });

  it("revisão de vencidos de um baralho não tem conteúdo: só volta à lista", async () => {
    api.getDueFlashcards.mockResolvedValue([card("f2", "Frente 2")]);
    const { backend } = fakeBackend({ value: "studying" });
    renderSession("/study/session?kind=flashcards&deck=d1", backend);
    await screen.findByText("Frente 2");
    reveal();
    await act(async () => rate("Fácil"));
    expect(await screen.findByText(/Revisões gerais não concedem Dominado/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos flashcards" }));
    await waitFor(() => expect(where).toBe("/study/flashcards"));
  });
});

describe("sessão de exercícios", () => {
  it("corrige pela alternativa e oferece flashcards relacionados ao errar", async () => {
    const { backend } = fakeBackend({ value: "studying" });
    renderSession("/study/session?kind=exercises&content=c1", backend);
    await screen.findByText("Questão e1");
    fireEvent.click(screen.getByRole("radio", { name: "1" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Verificar" })));
    expect(await screen.findByText("Erro registrado")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Concluir sessão/ })));
    expect(await screen.findByText("Resultado da sessão")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Revisar flashcards relacionados" }));
    await waitFor(() => expect(where).toContain("kind=flashcards&content=c1&after=exercises"));
  });

  it("sem materiais associados: mensagem clara e caminho de volta", async () => {
    api.listRelatedMaterials.mockResolvedValue({ contentId: "c1", exerciseIds: [], flashcardIds: [], mindMaps: [], doubtIds: [] });
    const { backend, calls } = fakeBackend({ value: "studying" });
    renderSession("/study/session?kind=exercises&content=c1", backend);
    expect(await screen.findByText("Não há exercícios associados a este conteúdo.")).toBeTruthy();
    expect(calls.start).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao conteúdo" }));
    await waitFor(() => expect(where).toBe("/study/c1"));
  });
});

describe("retomada", () => {
  it("recarregar com ?session= retoma a mesma sessão, sem abrir outra", async () => {
    const { backend, calls } = fakeBackend({ value: "studying" });
    const s = await backend.start("flashcards", "c1", ["f1", "f2", "f3"]);
    await backend.answer({ sessionId: s.id, itemId: "f1", rating: "good" });
    calls.start = 0;
    render(
      <MemoryRouter initialEntries={[`/study/session?kind=flashcards&content=c1&session=${s.id}`]}>
        <ToastProvider>
          <Routes>
            <Route path="/study/session" element={<StudySessionPage backend={backend} />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );
    // começa no primeiro cartão sem resposta
    expect(await screen.findByText("Frente 2")).toBeTruthy();
    expect(screen.getByText(/1 respondido/)).toBeTruthy();
    expect(calls.start).toBe(0);
  });

  it("do resultado de exercícios para flashcards: nova sessão, sem voltar a oferecer exercícios", async () => {
    const { backend, calls } = fakeBackend({ value: "studying" });
    render(
      <MemoryRouter initialEntries={["/study/session?kind=exercises&content=c1"]}>
        <ToastProvider>
          <Routes>
            <Route path="/study/session" element={<StudySessionRoute backend={backend} />} />
          </Routes>
          <Probe />
        </ToastProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Questão e1");
    fireEvent.click(screen.getByRole("radio", { name: "2" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Verificar" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Concluir sessão/ })));
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Revisar flashcards relacionados" })));
    expect(await screen.findByText("Frente 1")).toBeTruthy();
    expect(calls.start).toBe(2);
    for (const f of ["Frente 1", "Frente 2", "Frente 3"]) {
      await screen.findByText(f);
      reveal();
      await act(async () => rate("Bom"));
    }
    await screen.findByText("Resultado da sessão");
    // já fez exercícios nesta sequência: não oferece de novo (sem ida-e-volta)
    expect(screen.queryByRole("button", { name: "Praticar exercícios relacionados" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar: próximo conteúdo da unidade" })).toBeTruthy();
  });
});
