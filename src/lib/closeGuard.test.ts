/** ATL-050 — fechamento da janela com anotações pendentes. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeRequestHandler } from "./closeGuard";
import { flushPendingSaves, registerPendingSave, resetPendingSavesForTests } from "./pendingSaves";

beforeEach(() => resetPendingSavesForTests());

function pending(save: () => Promise<void>, hasRecovery = true) {
  let dirty = true;
  registerPendingSave("note:c1", {
    label: "Eletronegatividade",
    isDirty: () => dirty,
    hasRecovery: () => hasRecovery,
    flush: async () => {
      await save();
      dirty = false;
    },
  });
  return () => dirty;
}

describe("fechamento da janela", () => {
  it("sem pendências fecha sem perguntar", async () => {
    const event = { preventDefault: vi.fn() };
    const confirm = vi.fn();
    await closeRequestHandler({ confirm })(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("aguarda a gravação pendente antes de deixar fechar", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const isDirty = pending(save);
    const event = { preventDefault: vi.fn() };
    await closeRequestHandler({ confirm: vi.fn() })(event);
    expect(save).toHaveBeenCalledTimes(1);
    expect(isDirty()).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("falha ao gravar: pergunta e mantém a janela aberta se o usuário cancelar", async () => {
    pending(() => Promise.reject(new Error("disk full")));
    const event = { preventDefault: vi.fn() };
    const confirm = vi.fn().mockReturnValue(false);
    await closeRequestHandler({ confirm })(event);
    expect(confirm.mock.calls[0][0]).toMatch(/Eletronegatividade: disk full/);
    expect(confirm.mock.calls[0][0]).toMatch(/guardado neste computador/);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("falha ao gravar: fecha se o usuário confirmar", async () => {
    pending(() => Promise.reject(new Error("disk full")));
    const event = { preventDefault: vi.fn() };
    await closeRequestHandler({ confirm: () => true })(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("avisa sobre perda quando o armazenamento do rascunho também falhou", async () => {
    pending(() => Promise.reject(new Error("disk full")), false);
    const confirm = vi.fn().mockReturnValue(false);
    await closeRequestHandler({ confirm })({ preventDefault: vi.fn() });
    expect(confirm.mock.calls[0][0]).toMatch(/podem ser perdidas/);
    expect(confirm.mock.calls[0][0]).not.toMatch(/ficou guardado/);
  });

  it("gravação travada estoura o limite de tempo e é tratada como falha", async () => {
    pending(() => new Promise<void>(() => undefined));
    const result = await flushPendingSaves(20);
    expect(result.ok).toBe(false);
    expect(result.failed[0].error).toMatch(/tempo esgotado/);
  });
});
