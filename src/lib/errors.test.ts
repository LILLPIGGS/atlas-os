import { describe, expect, it } from "vitest";
import { errorMessage, isAbortError } from "./errors";

describe("errorMessage", () => {
  it("preserva mensagens string do Tauri (com acentos e emoji)", () => {
    expect(errorMessage("Material não encontrado — ação inválida 💧")).toBe(
      "Material não encontrado — ação inválida 💧",
    );
  });
  it("usa Error.message e objetos com message", () => {
    expect(errorMessage(new Error("falhou"))).toBe("falhou");
    expect(errorMessage({ message: "obj" })).toBe("obj");
  });
  it("usa o fallback para valores vazios/desconhecidos", () => {
    expect(errorMessage(undefined, "padrão")).toBe("padrão");
    expect(errorMessage("   ", "padrão")).toBe("padrão");
    expect(errorMessage(42, "padrão")).toBe("padrão");
  });
  it("detecta cancelamento", () => {
    const e = new Error("x");
    e.name = "AbortError";
    expect(isAbortError(e)).toBe(true);
    expect(isAbortError("The operation was aborted")).toBe(true);
    expect(isAbortError("Credencial inválida")).toBe(false);
  });
});
