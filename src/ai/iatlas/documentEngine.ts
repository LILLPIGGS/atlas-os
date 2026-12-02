/** Document Engine — processamento e metadados da Biblioteca (0.5.1). */
import { api } from "@/services/api";
import { processLibraryPdf, type ProcessProgress } from "./pdfProcessor";

export type LibraryDocMeta = {
  id: string;
  title: string;
  subjectId?: string | null;
  contentId?: string | null;
  hasLocalFile: boolean;
  status?: string;
  pagesIndexed?: number;
};

export async function listLibraryDocumentsForIndex(): Promise<LibraryDocMeta[]> {
  const items = await api.listLibrary();
  const statuses = await api.listDocumentStatus();
  const byId = new Map(statuses.map((s) => [s.libraryItemId, s]));
  return items.map((it) => {
    const st = byId.get(it.id);
    return {
      id: it.id,
      title: it.title,
      subjectId: it.subjectId ?? null,
      contentId: it.contentId ?? null,
      hasLocalFile: Boolean(it.path && !String(it.path).startsWith("http")),
      status: st?.status || "unprocessed",
      pagesIndexed: st?.pagesIndexed || 0,
    };
  });
}

export async function processDocumentForIatlas(
  libraryItemId: string,
  opts?: {
    enableOcr?: boolean;
    onProgress?: (p: ProcessProgress) => void;
    signal?: AbortSignal;
  },
): Promise<ProcessProgress> {
  const items = await api.listLibrary();
  const item = items.find((x) => x.id === libraryItemId);
  return processLibraryPdf(libraryItemId, {
    enableOcr: opts?.enableOcr,
    subjectId: item?.subjectId,
    title: item?.title,
    onProgress: opts?.onProgress,
    signal: opts?.signal,
  });
}

export const DOCUMENT_ENGINE_STATUS = {
  version: "0.5.2",
  ocr: true,
  ocrDefault: false,
  textExtraction: true,
  pageReferences: true,
  vectorIndex: true,
  hybridSearch: true,
  note: "Extração pdf.js; OCR opt-in limitado; embeddings locais + busca híbrida (0.5.2). Crash OOM do OCR corrigido.",
} as const;
