/**
 * Mini Atlas — a mesma anotação aberta no Atlas principal e no Mini Atlas: uma fila só, edições
 * propagadas, gravação em ordem, gravação periódica e alteração externa sem perda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNoteSaveQueue, pickNoteFields, type NoteFields } from "./noteSaveQueue";
import { attachNoteSave, flushPendingSaves, resetPendingSavesForTests } from "@/lib/pendingSaves";

const fields = (notesMd: string): NoteFields => pickNoteFields({ notesMd });

beforeEach(() => {
  vi.useFakeTimers();
  resetPendingSavesForTests();
});
afterEach(() => vi.useRealTimers());

describe("duas interfaces, uma fila", () => {
  it("o principal e o Mini recebem a mesma fila e veem as edições um do outro", () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const make = () => createNoteSaveQueue({ contentId: "c1", initial: fields("<p>a</p>"), save });
    const main = attachNoteSave("c1", "Nota", make);
    const mini = attachNoteSave("c1", "Nota", make);
    expect(mini.reused).toBe(true);
    expect(mini.queue).toBe(main.queue);
    const seenByMain: string[] = [];
    main.queue.subscribeFields((f) => seenByMain.push(f.notesMd ?? ""));
    mini.queue.update({ notesMd: "<p>a b</p>" });
    expect(seenByMain).toEqual(["<p>a b</p>"]);
    main.release();
    mini.release();
  });

  it("gravações nunca saem fora de ordem: a última edição é a que fica", async () => {
    const order: string[] = [];
    let resolveFirst!: () => void;
    const save = vi.fn((_: string, f: NoteFields) => {
      order.push(f.notesMd ?? "");
      return order.length === 1 ? new Promise<void>((r) => (resolveFirst = r)) : Promise.resolve();
    });
    const q = createNoteSaveQueue({ contentId: "c1", initial: fields(""), save, delayMs: 10 });
    q.update({ notesMd: "v1" });
    await vi.advanceTimersByTimeAsync(10);
    q.update({ notesMd: "v2 (Mini)" });
    q.update({ notesMd: "v3 (principal)" });
    await vi.advanceTimersByTimeAsync(10);
    expect(save).toHaveBeenCalledTimes(1);
    resolveFirst();
    await q.flush();
    expect(order).toEqual(["v1", "v3 (principal)"]);
    expect(q.state().status).toBe("saved");
  });

  it("digitação contínua grava periodicamente (maxWait), sem uma gravação por tecla", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "c1", initial: fields(""), save, delayMs: 700, maxWaitMs: 3000 });
    for (let i = 1; i <= 40; i++) {
      q.update({ notesMd: "x".repeat(i) });
      await vi.advanceTimersByTimeAsync(200); // nunca para 700 ms
    }
    // 8 s digitando: gravou algumas vezes (a cada ~3 s), não 40.
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(save.mock.calls.length).toBeLessThanOrEqual(4);
    await q.flush();
    expect(save.mock.calls.at(-1)?.[1].notesMd).toBe("x".repeat(40));
  });

  it("fechar o Mini com texto pendente: flushPendingSaves grava antes", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { queue, release } = attachNoteSave("c9", "Nota", () =>
      createNoteSaveQueue({ contentId: "c9", initial: fields(""), save, delayMs: 5000 }),
    );
    queue.update({ notesMd: "pendente" });
    release();
    const r = await flushPendingSaves();
    expect(r.ok).toBe(true);
    expect(save).toHaveBeenCalledWith("c9", expect.objectContaining({ notesMd: "pendente" }));
  });

  it("falha de gravação: o texto continua, o estado avisa e a próxima tentativa grava", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("disco cheio")).mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "c1", initial: fields(""), save, delayMs: 10 });
    q.update({ notesMd: "importante" });
    await vi.advanceTimersByTimeAsync(10);
    expect(q.state()).toMatchObject({ status: "error", dirty: true });
    expect(q.current().notesMd).toBe("importante");
    await q.flush();
    expect(q.state()).toMatchObject({ status: "saved", dirty: false });
  });
});

describe("rebase (texto gravado por outro caminho)", () => {
  it("sem edição pendente aplica; eco da própria gravação é ignorado", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "c1", initial: fields("a"), save });
    const seen: string[] = [];
    q.subscribeFields((f) => seen.push(f.notesMd ?? ""));
    expect(q.rebase(fields("a"))).toBe("same");
    expect(q.rebase(fields("importado"))).toBe("updated");
    expect(q.current().notesMd).toBe("importado");
    expect(seen).toEqual(["importado"]);
    q.update({ notesMd: "meu" });
    await q.flush();
    expect(q.rebase(fields("meu"))).toBe("same");
  });

  it("com edição pendente devolve conflict e NÃO descarta a versão local", () => {
    const q = createNoteSaveQueue({ contentId: "c1", initial: fields("a"), save: vi.fn().mockResolvedValue(undefined), delayMs: 5000 });
    q.update({ notesMd: "texto ainda não salvo" });
    expect(q.rebase(fields("versão importada"))).toBe("conflict");
    expect(q.current().notesMd).toBe("texto ainda não salvo");
    expect(q.isDirty()).toBe(true);
    // Repetir a mesma versão externa não gera um segundo conflito.
    expect(q.rebase(fields("versão importada"))).toBe("same");
  });

  it("leitura feita durante a própria gravação não é conflito", async () => {
    let finish!: () => void;
    const q = createNoteSaveQueue({
      contentId: "c1",
      initial: fields("a"),
      save: () => new Promise<void>((r) => (finish = r)),
      delayMs: 1,
    });
    q.update({ notesMd: "b" });
    await vi.advanceTimersByTimeAsync(1);
    expect(q.rebase(fields("b"))).toBe("same");
    finish();
    await q.flush();
  });
});
