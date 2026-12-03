import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { AiImportPanel } from "./AiImportPanel";

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  importAtlasPayload: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

beforeEach(() => {
  api.listCourses.mockResolvedValue([]);
  api.importAtlasPayload.mockReset();
});

function openImport() {
  render(
    <MemoryRouter>
      <ToastProvider><AiImportPanel /></ToastProvider>
    </MemoryRouter>,
  );
  return screen.getByPlaceholderText(/Cole aqui o pacote/);
}

const validText = JSON.stringify({ format: "atlas-ai-v1", version: 1, contents: [{ title: "Conteúdo sintético" }] });

it("invalida a prévia anterior quando o JSON é editado", async () => {
  api.importAtlasPayload.mockResolvedValue({});
  const input = openImport();
  fireEvent.change(input, { target: { value: validText } });
  fireEvent.click(screen.getByRole("button", { name: /Validar e pré-visualizar/ }));
  await screen.findByRole("button", { name: "Confirmar importação" });
  fireEvent.change(input, { target: { value: "{" } });
  expect(screen.queryByRole("button", { name: "Confirmar importação" })).not.toBeInTheDocument();
});

it("exibe erros do host e permite confirmar novamente a mesma prévia", async () => {
  api.importAtlasPayload.mockResolvedValueOnce({}).mockRejectedValueOnce("Unidade de outra disciplina");
  const input = openImport();
  fireEvent.change(input, { target: { value: validText } });
  fireEvent.click(screen.getByRole("button", { name: /Validar e pré-visualizar/ }));
  const confirm = await screen.findByRole("button", { name: "Confirmar importação" });
  fireEvent.click(confirm);
  expect(await screen.findByText(/Unidade de outra disciplina/)).toBeInTheDocument();
  expect(confirm).toBeEnabled();
  expect(input).toHaveValue(validText);
});
