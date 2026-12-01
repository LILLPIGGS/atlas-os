import { describe, expect, it } from "vitest";
import { convert } from "./unitConversions";

describe("unitConversions", () => {
  it("converte comprimento e prefixos SI", () => {
    expect(convert("length", 1, "km", "m")).toBeCloseTo(1000);
    expect(convert("length", 1000, "mm", "m")).toBeCloseTo(1);
  });

  it("converte temperatura com deslocamento", () => {
    expect(convert("temperature", 0, "C", "K")).toBeCloseTo(273.15);
    expect(convert("temperature", 32, "F", "C")).toBeCloseTo(0);
    expect(convert("temperature", 100, "C", "F")).toBeCloseTo(212);
  });

  it("rejeita valores inválidos", () => {
    expect(() => convert("mass", Number.NaN, "kg", "g")).toThrow();
  });

  it("converte elétricas e ângulos", () => {
    expect(convert("voltage", 1, "kV", "V")).toBeCloseTo(1000);
    expect(convert("angle", Math.PI, "rad", "deg")).toBeCloseTo(180);
  });
});
