/** 0.5.2.6 — ferramenta Cálculos: busca, escolha da incógnita, unidades, resultado e erros. */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CalculationsPage, normalizeSelects } from "./CalculationsPage";
import { calculatorById } from "@/domain/calc/catalog";
import type { CustomCalc } from "@/domain/calc/types";

function renderAt(url = "/tools/calculos") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CalculationsPage />
    </MemoryRouter>,
  );
}

describe("CalculationsPage", () => {
  it("busca por fórmula e abre a calculadora escolhida", () => {
    renderAt();
    fireEvent.change(screen.getByLabelText("Buscar calculadora"), { target: { value: "V = R I" } });
    const list = screen.getByRole("complementary", { name: "Lista de calculadoras" });
    fireEvent.click(within(list).getByRole("button", { name: /Lei de Ohm/ }));
    expect(screen.getByRole("heading", { name: "Lei de Ohm" })).toBeInTheDocument();
    expect(screen.getByText(/Preencha/)).toBeInTheDocument();
  });

  it("filtra por categoria e avisa quando nada é encontrado", () => {
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Química" }));
    expect(screen.getByRole("button", { name: "Química" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Lei de Ohm/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar calculadora"), { target: { value: "xyzzy" } });
    expect(screen.getByText(/Nenhuma calculadora encontrada/)).toBeInTheDocument();
  });

  it("calcula com unidades, troca a incógnita e mostra os passos", async () => {
    renderAt("/tools/calculos?calc=ohm");
    const box = (name: string) => screen.getByRole("textbox", { name });
    fireEvent.click(screen.getByRole("radio", { name: "corrente" }));
    fireEvent.change(box("tensão"), { target: { value: "12" } });
    fireEvent.change(box("resistência"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Unidade de resistência"), { target: { value: "kΩ" } });
    fireEvent.change(screen.getByLabelText(/Resultado \(corrente\) em/), { target: { value: "mA" } });
    const result = await screen.findByTestId("calc-result");
    expect(result.querySelector("dd")).toHaveTextContent(/^6\s*mA$/);
    expect(within(result).getByText("Exato")).toBeInTheDocument();
    expect(within(result).getByText("Resolução passo a passo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "resistência" }));
    expect(screen.queryByRole("textbox", { name: "resistência" })).not.toBeInTheDocument();
    expect(box("corrente")).toBeInTheDocument();
  });

  it("mostra erro acessível para entrada inválida", async () => {
    renderAt("/tools/calculos?calc=ohm");
    fireEvent.click(screen.getByRole("radio", { name: "corrente" }));
    fireEvent.change(screen.getByRole("textbox", { name: "tensão" }), { target: { value: "doze" } });
    fireEvent.change(screen.getByRole("textbox", { name: "resistência" }), { target: { value: "2" } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/não é um número/));
  });

  it("calculadora própria: integral definida marca resultado exato e aproximado", async () => {
    renderAt("/tools/calculos?calc=integral-def");
    let result = await screen.findByTestId("calc-result");
    expect(within(result).getByText("Exato")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("f(x)"), { target: { value: "exp(-x^2)" } });
    await waitFor(() => expect(within(screen.getByTestId("calc-result")).getByText("Aproximado")).toBeInTheDocument());
    result = screen.getByTestId("calc-result");
    expect(result).toHaveTextContent(/Simpson/);
  });

  it("campos opcionais não bloqueiam o cálculo e rótulos acompanham a figura", async () => {
    renderAt("/tools/calculos?calc=areas");
    fireEvent.change(screen.getByLabelText("Figura"), { target: { value: "circle" } });
    expect(screen.getByLabelText("raio")).toBeInTheDocument();
    expect(screen.queryByLabelText("altura")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("raio"), { target: { value: "1" } });
    const result = await screen.findByTestId("calc-result");
    expect(within(result).getByText("Aproximado")).toBeInTheDocument();
  });
});

describe("normalizeSelects", () => {
  it("ao trocar a grandeza da conversão, De/Para passam a unidades válidas e diferentes", () => {
    const conv = calculatorById("unit-convert") as CustomCalc;
    const v = normalizeSelects(conv.fields, { cat: "mass", x: "1", from: "m", to: "cm" });
    expect(v.from).toBe("kg");
    expect(v.to).toBe("g");
    const keep = normalizeSelects(conv.fields, { cat: "mass", x: "1", from: "g", to: "kg" });
    expect(keep).toMatchObject({ from: "g", to: "kg" });
  });
});
