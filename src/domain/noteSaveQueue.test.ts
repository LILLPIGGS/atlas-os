/** ATL-050 — fila de gravação das anotações: ordem, revisões, falhas e rascunho local. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNoteSaveQueue,
  localDraftStore,
  type NoteDraftStore,
  type NoteFields,
  type StoredDraft,
} from "./noteSaveQueue";

const empty: NoteFields = { notesMd: "", summaryMd: null, formulasMd: null, examplesMd: null };

function memoryDrafts(): NoteDraftStore & { map: Map<string, StoredDraft> } {
  const map = new Map<string, StoredDraft>();
  return {
    map,
    read: (id) => map.get(id) ?? null,
    write: (d) => void map.set(d.contentId, d),
    clear: (id) => void map.delete(id),
  };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createNoteSaveQueue", () => {
  it("várias edições rápidas viram uma gravação, com a última versão", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save });
    for (const t of ["a", "ab", "abc", "abcd"]) {
      q.update({ notesMd: t });
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("c1", { ...empty, notesMd: "abcd" });
    expect(q.state()).toMatchObject({ status: "saved", dirty: false });
  });

  it("nunca grava em paralelo e a gravação antiga não sobrescreve a edição nova", async () => {
    const first = deferred();
    const calls: string[] = [];
    let active = 0;
    let maxActive = 0;
    const save = vi.fn(async (_id: string, f: NoteFields) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      calls.push(f.notesMd ?? "");
      if (calls.length === 1) await first.promise;
      active -= 1;
    });
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save });
    q.update({ notesMd: "v1" });
    const p1 = q.flush();
    await vi.advanceTimersByTimeAsync(0);
    q.update({ notesMd: "v2" });
    const p2 = q.flush();
    expect(q.state().status).toBe("saving");
    first.resolve();
    await Promise.all([p1, p2]);
    expect(calls).toEqual(["v1", "v2"]);
    expect(maxActive).toBe(1);
    expect(q.state()).toMatchObject({ status: "saved", dirty: false });
  });

  it("'Salvo' só depois da confirmação da última revisão", async () => {
    const gate = deferred();
    const save = vi.fn(() => gate.promise);
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save });
    q.update({ notesMd: "x" });
    const p = q.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(q.state().status).toBe("saving");
    expect(q.state().savedAt).toBeNull();
    gate.resolve();
    await p;
    expect(q.state().status).toBe("saved");
  });

  it("falha na gravação agendada não gera rejeição solta; nova tentativa grava", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("disk I/O error")).mockResolvedValue(undefined);
    const drafts = memoryDrafts();
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save, drafts });
    q.update({ notesMd: "importante" });
    await vi.advanceTimersByTimeAsync(700);
    expect(q.state()).toMatchObject({ status: "error", error: "disk I/O error", dirty: true });
    expect(drafts.read("c1")?.fields.notesMd).toBe("importante");
    await q.flush();
    expect(save).toHaveBeenLastCalledWith("c1", { ...empty, notesMd: "importante" });
    expect(q.state()).toMatchObject({ status: "saved", dirty: false });
    expect(drafts.read("c1")).toBeNull();
  });

  it("flush rejeita para quem precisa saber (navegação/fechamento) e mantém o rascunho", async () => {
    const save = vi.fn().mockRejectedValue("database is locked");
    const drafts = memoryDrafts();
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save, drafts });
    q.update({ summaryMd: "resumo" });
    await expect(q.flush()).rejects.toBe("database is locked");
    expect(q.isDirty()).toBe(true);
    expect(drafts.read("c1")?.fields.summaryMd).toBe("resumo");
  });

  it("o rascunho só é apagado quando a última revisão foi confirmada", async () => {
    const gate = deferred();
    const gate2 = deferred();
    const save = vi
      .fn()
      .mockImplementationOnce(() => gate.promise)
      .mockImplementationOnce(() => gate2.promise);
    const drafts = memoryDrafts();
    const q = createNoteSaveQueue({ contentId: "c1", initial: empty, save, drafts });
    q.update({ notesMd: "v1" });
    const p = q.flush();
    await vi.advanceTimersByTimeAsync(0);
    q.update({ notesMd: "v2" });
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    // v1 confirmada, v2 ainda em gravação: o rascunho (v2) continua guardado.
    expect(save).toHaveBeenCalledTimes(2);
    expect(drafts.read("c1")?.fields.notesMd).toBe("v2");
    gate2.resolve();
    await p;
    expect(drafts.read("c1")).toBeNull();
  });

  it("grava sempre no conteúdo de origem e só os campos de anotação", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "origem", initial: empty, save });
    q.update({ notesMd: "n", title: "ignorado" } as Partial<NoteFields>);
    await q.flush();
    expect(save).toHaveBeenCalledWith("origem", { ...empty, notesMd: "n" });
  });

  it("edição igual ao valor atual não agenda gravação", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const q = createNoteSaveQueue({ contentId: "c1", initial: { ...empty, notesMd: "a" }, save });
    q.update({ notesMd: "a" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
    expect(q.isDirty()).toBe(false);
  });
});

describe("localDraftStore", () => {
  it("lê, grava e ignora dados corrompidos ou de outro conteúdo", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const s = localDraftStore(storage);
    s.write({ contentId: "c1", fields: { ...empty, notesMd: "x" }, editedAt: "2026-12-03T10:00:00Z" });
    expect(s.read("c1")?.fields.notesMd).toBe("x");
    mem.set("atlas.noteDraft.c2", "{quebrado");
    expect(s.read("c2")).toBeNull();
    mem.set("atlas.noteDraft.c3", JSON.stringify({ contentId: "outro", fields: empty }));
    expect(s.read("c3")).toBeNull();
    s.clear("c1");
    expect(s.read("c1")).toBeNull();
  });
});
