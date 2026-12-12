import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const save = vi.fn();
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: (...a: unknown[]) => save(...a) }));
vi.mock("@/lib/utils", async (orig) => ({ ...(await orig<typeof import("@/lib/utils")>()), isTauri: () => true }));
const saveTextFileAs = vi.fn();
vi.mock("@/services/api", () => ({
  api: {
    getDataPath: () => Promise.resolve("C:/dados/atlas.db"),
    createBackup: vi.fn(),
    exportJson: () => Promise.resolve("{}"),
    exportMarkdownNotes: () => Promise.resolve(""),
    exportCsv: () => Promise.resolve(""),
    saveTextFileAs: (...a: unknown[]) => saveTextFileAs(...a),
  },
}));
const push = vi.fn();
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ push }) }));

import { BackupPage } from "./BackupPage";

describe("BackupPage", () => {
  beforeEach(() => {
    save.mockReset();
    saveTextFileAs.mockReset();
    push.mockReset();
  });

  it("ATL-027: a restauração manda fechar o Atlas e guardar o banco atual", () => {
    render(<BackupPage />);
    expect(screen.getByText(/feche o Atlas antes de restaurar/i)).toBeTruthy();
    expect(screen.getByText(/Nunca substitua o banco com o Atlas aberto/i)).toBeTruthy();
    expect(screen.queryByText(/sobre o banco ativo/i)).toBeNull();
  });

  it("CDX-018: cancelar o diálogo de exportação não inicia download nem salva", async () => {
    saveTextFileAs.mockResolvedValue(null);
    // jsdom não tem createObjectURL: sem isto o caminho antigo quebrava antes do clique e o teste não via o bug.
    URL.createObjectURL = vi.fn(() => "blob:atlas");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<BackupPage />);
    fireEvent.click(screen.getByRole("button", { name: /Exportar JSON/i }));
    await waitFor(() => expect(saveTextFileAs).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(click).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("ATL-010: a exportação pede o diálogo ao host e não envia caminho nenhum", async () => {
    saveTextFileAs.mockResolvedValue("D:/Documentos/atlas.json");
    render(<BackupPage />);
    fireEvent.click(screen.getByRole("button", { name: /Exportar JSON/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("Arquivo salvo"));
    expect(save).not.toHaveBeenCalled();
    const [name, contents, filter, ext] = saveTextFileAs.mock.calls[0];
    expect(name).toMatch(/\.json$/);
    expect(contents).toBe("{}");
    expect(filter).toBeTruthy();
    expect(ext).toBe("json");
    expect(saveTextFileAs.mock.calls[0]).toHaveLength(4);
  });

  it("CDX-015: o JSON não se apresenta como completo e diz o que fica de fora", () => {
    render(<BackupPage />);
    expect(screen.queryByText(/JSON completo/i)).toBeNull();
    expect(screen.getByText(/Não inclui PDFs da biblioteca/i)).toBeTruthy();
  });
});
