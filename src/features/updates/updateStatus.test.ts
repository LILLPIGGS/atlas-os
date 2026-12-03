import { describe, expect, it } from "vitest";
import { describeUpdateError, runUpdateCheck } from "./updateStatus";

describe("verificação de atualizações (0.5.2.6)", () => {
  it("sem versão mais nova (check → null): 'atualizado'", async () => {
    expect(await runUpdateCheck(async () => null)).toEqual({ kind: "upToDate" });
  });

  it("atualização disponível: rótulo público, nunca o semver do instalador", async () => {
    const r = await runUpdateCheck(async () => ({ version: "0.5.9", body: "Atlas 0.5.2.6", date: "2026-12-03" }));
    expect(r).toEqual({ kind: "available", version: "0.5.2.6", notes: "Atlas 0.5.2.6", date: "2026-12-03" });
  });

  it("preserva a versão conhecida do instalador quando as notas trazem um rótulo antigo", async () => {
    const result = await runUpdateCheck(async () => ({ version: "0.5.9", body: "Atlas 0.5.2.5" }));
    expect(result).toMatchObject({ kind: "available", version: "0.5.2.6" });
  });

  it("não atribui uma falha genérica do plugin necessariamente à rede", () => {
    expect(describeUpdateError("Could not fetch a valid release JSON from the remote")).toMatch(/manifesto válido/);
  });

  it("converte até um erro circular em resultado de falha", async () => {
    const error = { message: "HTTP 404", self: undefined as unknown };
    error.self = error;
    await expect(runUpdateCheck(() => Promise.reject(error))).resolves.toMatchObject({
      kind: "error", detail: "HTTP 404",
    });
  });

  it.each([
    ["error sending request for url (https://github.com/...)", /Sem conexão/],
    ["HTTP status client error (404 Not Found)", /não encontrou o arquivo de versão/],
    ["the signature verification failed: minisign", /assinatura/],
    ["failed to deserialize update response: invalid type", /formato inválido/],
    ["algo totalmente diferente", /erro inesperado/],
  ])("falha '%s' vira 'não foi possível verificar', nunca 'atualizado'", async (raw, msg) => {
    const r = await runUpdateCheck(async () => {
      throw new Error(raw);
    });
    expect(r.kind).toBe("error");
    if (r.kind === "error") {
      expect(r.message).toMatch(msg);
      expect(r.detail).toBe(raw);
    }
  });

  // Mensagens reais do tauri-plugin-updater 2.2.0, capturadas no teste de ponta a ponta 0.5.8 → 0.5.9
  // com chaves descartáveis (TESTING.md §5). ATL-054: o manifesto corrompido caía em "erro inesperado".
  it.each([
    ["error decoding response body", /formato inválido/],
    ["The signature was created with a different key than the one provided", /assinatura/],
    ["The signature verification failed", /assinatura/],
    ["Could not fetch a valid release JSON from the remote", /manifesto válido/],
  ])("mensagem real do plugin '%s'", (raw, msg) => {
    expect(describeUpdateError(raw)).toMatch(msg);
  });

  it("erro em string (formato do IPC do Tauri) também é tratado", async () => {
    const r = await runUpdateCheck(() => Promise.reject("error sending request"));
    expect(r.kind).toBe("error");
  });

  it("resposta indefinida ou sem versão não é tratada como 'atualizado'", async () => {
    expect((await runUpdateCheck(async () => undefined)).kind).toBe("error");
    expect((await runUpdateCheck(async () => ({ version: "" }))).kind).toBe("error");
  });

  it("describeUpdateError não lança com texto vazio", () => {
    expect(describeUpdateError("")).toMatch(/erro inesperado/);
  });
});
