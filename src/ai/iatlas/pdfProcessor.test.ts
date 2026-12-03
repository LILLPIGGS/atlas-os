/** Regressão ATL-007 — no desktop, o host controla o job; falhas preservam a mensagem real. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  processLibraryPdfHost: vi.fn(),
  upsertDocumentJob: vi.fn(),
  listLibrary: vi.fn(),
  readLibraryFile: vi.fn(),
}));
const runtime = vi.hoisted(() => ({ desktop: true, loadBlob: vi.fn(), loadPdf: vi.fn() }));
vi.mock("@/services/api", () => ({ api }));
vi.mock("@/lib/utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils")>()),
  isTauri: () => runtime.desktop,
}));
vi.mock("@/features/library/libraryFiles", () => ({ loadLibraryBlob: runtime.loadBlob }));
vi.mock("@/lib/pdfjs", () => ({ loadPdfDocument: runtime.loadPdf }));

import { processLibraryPdf } from "./pdfProcessor";
import { browserDocuments } from "@/services/db/browserDocuments";

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  runtime.desktop = true;
  runtime.loadBlob.mockReset();
  runtime.loadPdf.mockReset();
  localStorage.clear();
});

it("processa um blob no navegador com índice inicialmente vazio e preserva o índice quando a próxima extração falha", async () => {
  runtime.desktop = false;
  api.listLibrary.mockResolvedValue([{ id: "lib-1", title: "Teste", path: "idb://lib-1" }]);
  api.readLibraryFile.mockRejectedValue(new Error("Leitura de arquivo local só no app desktop."));
  api.upsertDocumentJob.mockImplementation(async (input) => browserDocuments.upsertJob(input));
  runtime.loadBlob.mockResolvedValue({ size: 10, arrayBuffer: async () => new ArrayBuffer(10) });
  const destroy = vi.fn().mockResolvedValue(undefined);
  runtime.loadPdf.mockResolvedValueOnce({
    numPages: 1, destroy,
    getPage: async () => ({ getTextContent: async () => ({ items: [{ str: "Polarização molecular" }] }), cleanup() {} }),
  }).mockResolvedValueOnce({
    numPages: 1, destroy,
    getPage: async () => { throw new Error("Página inválida"); },
  });
  expect(await processLibraryPdf("lib-1")).toMatchObject({ status: "completed", pagesDone: 1 });
  expect(api.readLibraryFile).not.toHaveBeenCalled();
  expect(browserDocuments.search("polarização")).toHaveLength(1);
  expect(await processLibraryPdf("lib-1")).toMatchObject({ status: "failed", message: "Página inválida" });
  expect(browserDocuments.search("polarização")).toHaveLength(1);
  expect(browserDocuments.getJob("lib-1")?.status).toBe("failed");
  expect(destroy).toHaveBeenCalledTimes(2);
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
