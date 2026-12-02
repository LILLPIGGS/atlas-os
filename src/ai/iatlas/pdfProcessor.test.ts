/** Regressão ATL-007 — no desktop, o host controla o job; falhas preservam a mensagem real. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  processLibraryPdfHost: vi.fn(),
  upsertDocumentJob: vi.fn(),
  listLibrary: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));
vi.mock("@/lib/utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils")>()),
  isTauri: () => true,
}));

import { processLibraryPdf } from "./pdfProcessor";

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

describe("processLibraryPdf (desktop/host)", () => {
  it("não grava status de job pelo frontend (evita job preso em processing)", async () => {
    api.processLibraryPdfHost.mockResolvedValue({
      status: "completed",
      progress: 1,
      pagesTotal: 2,
      pagesDone: 2,
      message: "[done] Indexado no host: 2 página(s), 3 trecho(s).",
    });
    const r = await processLibraryPdf("lib-1");
    expect(r.status).toBe("completed");
    expect(api.upsertDocumentJob).not.toHaveBeenCalled();
  });

  it("falha do host (string do Rust) vira status failed com a mensagem real", async () => {
    api.processLibraryPdfHost.mockRejectedValue(
      "[host] O arquivo não é um PDF válido (cabeçalho %PDF ausente).",
    );
    const progress: string[] = [];
    const r = await processLibraryPdf("lib-1", { onProgress: (p) => progress.push(p.status) });
    expect(r.status).toBe("failed");
    expect(r.message).toContain("cabeçalho %PDF ausente");
    expect(progress).toEqual(["processing", "failed"]);
    expect(api.upsertDocumentJob).not.toHaveBeenCalled();
  });

  it("status parcial do host é repassado", async () => {
    api.processLibraryPdfHost.mockResolvedValue({
      status: "partial",
      progress: 1,
      pagesTotal: 2000,
      pagesDone: 2000,
      message: "Parcial: apenas as primeiras 2000 de 2500 páginas foram indexadas.",
    });
    const r = await processLibraryPdf("lib-1");
    expect(r.status).toBe("partial");
    expect(r.message).toContain("2000 de 2500");
  });
});
