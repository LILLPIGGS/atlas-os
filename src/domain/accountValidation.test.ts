import { describe, expect, it } from "vitest";
import {
  codeError,
  emailError,
  initials,
  nameError,
  newPasswordError,
  normalizeName,
  passwordStrength,
  validateNewPassword,
  validateSignIn,
  validateSignUp,
} from "./accountValidation";

describe("validação de conta (espelho de account/validate.rs)", () => {
  it("e-mails", () => {
    expect(emailError("  Ana@Exemplo.com ")).toBeNull();
    for (const bad of ["", "ana", "ana@", "@x.com", "ana@x", "a b@x.com", "a@@x.com", "a@x..com", "a@.x.com"]) {
      expect(emailError(bad), bad).not.toBeNull();
    }
  });

  it("senha nova: 8+ caracteres, letras e números, até 72 bytes, sem espaço nas pontas", () => {
    expect(newPasswordError("abcdefg1")).toBeNull();
    expect(newPasswordError("ãbcdefg1")).toBeNull();
    expect(newPasswordError("abc1")).toMatch(/8 caracteres/);
    expect(newPasswordError("abcdefgh")).toMatch(/letras e números/);
    expect(newPasswordError("12345678")).toMatch(/letras e números/);
    expect(newPasswordError(`a1${"é".repeat(40)}`)).toMatch(/72 bytes/);
    expect(newPasswordError(" abcdefg1")).toMatch(/espaço/);
  });

  it("nome e código", () => {
    expect(normalizeName("  Ana   Maria ")).toBe("Ana Maria");
    expect(nameError("   ")).not.toBeNull();
    expect(nameError("a".repeat(81))).not.toBeNull();
    expect(nameError("<b>Ana</b>")).not.toBeNull();
    expect(codeError("123 456")).toBeNull();
    expect(codeError("12345")).not.toBeNull();
    expect(codeError("abcdef")).not.toBeNull();
  });

  it("formulários: cadastro inválido aponta cada campo; senhas diferentes", () => {
    const e = validateSignUp({ name: "", email: "x", password: "curta", confirm: "curta" });
    expect(Object.keys(e).sort()).toEqual(["email", "name", "password"]);
    expect(validateSignUp({ name: "Ana", email: "a@b.com", password: "senhaforte1", confirm: "outra" }).confirm).toBeTruthy();
    expect(validateSignUp({ name: "Ana", email: "a@b.com", password: "senhaforte1", confirm: "senhaforte1" })).toEqual({});
    expect(validateSignIn({ email: "a@b.com", password: "" }).password).toBeTruthy();
    expect(validateNewPassword({ password: "senhaforte1", confirm: "senhaforte1" })).toEqual({});
  });

  it("indicador de força e iniciais", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("abcdefg1")).toBeLessThan(passwordStrength("Abcdefgh1234!"));
    expect(initials("Ana Maria Souza", "x@y.com")).toBe("AS");
    expect(initials("", "bia@y.com")).toBe("B");
    expect(initials(null, null)).toBe("?");
  });
});
