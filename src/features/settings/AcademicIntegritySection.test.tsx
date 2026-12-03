/** ATL-038 — a seção de integridade só lê e mostra o relatório; decisões ambíguas ficam com o usuário. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const api = vi.hoisted(() => ({ getAcademicIntegrityReport: vi.fn() }));
vi.mock("@/services/api", () => ({ api }));
vi.mock("@/lib/utils", async (orig) => ({ ...(await orig<typeof import("@/lib/utils")>()), isTauri: () => true }));

import { AcademicIntegritySection } from "./AcademicIntegritySection";

beforeEach(() => vi.clearAllMocks());

describe("AcademicIntegritySection", () => {
  it("lista os problemas e diz quando precisa de decisão", async () => {
    api.getAcademicIntegrityReport.mockResolvedValue({
      checkedAt: "2026-12-03T10:00:00Z",
      activeContents: 12,
      activeUnits: 3,
      issues: [
        {
          kind: "content_in_other_subject_unit",
          severity: "hidden",
          entityType: "content",
          entityId: "c9",
          title: "Geometria molecular",
          detail: "A unidade pertence à disciplina Física.",
          suggestion: "Desvincular ou mover.",
          ambiguous: true,
        },
      ],
    });
    render(<AcademicIntegritySection />);
    fireEvent.click(screen.getByRole("button", { name: "Verificar integridade" }));
    const report = await screen.findByTestId("integrity-report");
    expect(report).toHaveTextContent("12 conteúdo(s) e 3 unidade(s) verificados. 1 problema(s) encontrado(s).");
    const item = within(report).getByText("Geometria molecular").closest("li")!;
    expect(item).toHaveTextContent("Não aparece na interface");
    expect(item).toHaveTextContent("Precisa da sua decisão: Desvincular ou mover.");
  });

  it("banco sem problemas e falha da verificação", async () => {
    api.getAcademicIntegrityReport.mockResolvedValueOnce({ checkedAt: "x", activeContents: 2, activeUnits: 1, issues: [] });
    render(<AcademicIntegritySection />);
    fireEvent.click(screen.getByRole("button", { name: "Verificar integridade" }));
    expect(await screen.findByText(/Nenhum problema encontrado/)).toBeInTheDocument();
    api.getAcademicIntegrityReport.mockRejectedValueOnce("database is locked");
    fireEvent.click(screen.getByRole("button", { name: "Verificar integridade" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível verificar: database is locked");
  });
});
