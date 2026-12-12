import { describe, expect, it } from "vitest";
import { isConnectivityError, toAccountError } from "./accountErrors";

describe("erros de conta", () => {
  it("usa o código e a mensagem do host", () => {
    const e = toAccountError({ code: "invalid_credentials", message: "E-mail ou senha incorretos." });
    expect(e).toEqual({ code: "invalid_credentials", message: "E-mail ou senha incorretos." });
  });
  it("aceita string e Error do IPC e tem mensagem padrão", () => {
    expect(toAccountError("falhou").message).toBe("falhou");
    expect(toAccountError(new Error("x")).message).toBe("x");
    expect(toAccountError(undefined).message).toMatch(/Tente de novo/);
  });
  it("identifica erros de conectividade", () => {
    expect(isConnectivityError({ code: "network", message: "" })).toBe(true);
    expect(isConnectivityError({ code: "server_unavailable", message: "" })).toBe(true);
    expect(isConnectivityError({ code: "invalid_credentials", message: "" })).toBe(false);
  });
});
