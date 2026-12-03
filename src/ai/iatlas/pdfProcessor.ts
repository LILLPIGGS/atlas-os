/**
 * Processamento IATLAS de PDF.
 *
 * 0.5.2.1+: no desktop Tauri a extração roda no **host Rust** (`process_library_pdf_host`),
 * fora do WebView — evita o crash do pdf.js. No browser preview, cai no pdf.js leve.
 */
import { api } from "@/services/api";
import { isTauri } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";
import { loadLibraryBlob } from "@/features/library/libraryFiles";
import { browserDocuments } from "@/services/db/browserDocuments";
import type { PDFDocumentProxy } from "pdfjs-dist";

export type ProcessProgress = {
  status: "pending" | "processing" | "completed" | "partial" | "failed";
  progress: number;
  pagesTotal: number;
  pagesDone: number;
  message?: string;
  stage?: string;
};

function yieldToUi(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function splitSegments(pageNumber: number, text: string): { pageNumber: number; content: string }[] {
  const chars = Array.from(text);
  const segments: { pageNumber: number; content: string }[] = [];
  for (let start = 0; start < chars.length; start += 650) {
    segments.push({ pageNumber, content: chars.slice(start, start + 700).join("") });
    if (start + 700 >= chars.length) break;
  }
  return segments;
}

async function processOnHost(
  libraryItemId: string,
  opts?: {
    subjectId?: string | null;
    title?: string;
    onProgress?: (p: ProcessProgress) => void;
  },
): Promise<ProcessProgress> {
  // Fase 0 (ATL-007): o host Rust controla todo o ciclo de vida do job
  // (processing → completed/partial/failed) de forma atômica. O frontend não grava
  // status aqui — antes, gravações concorrentes podiam deixar o job preso em "processing".
  opts?.onProgress?.({
    status: "processing",
    progress: 0.1,
    pagesTotal: 0,
    pagesDone: 0,
    stage: "extract",
    message: "Extraindo texto no host (fora da interface)…",
  });

  try {
    const result = await api.processLibraryPdfHost({
      libraryItemId,
      path: "",
      subjectId: opts?.subjectId ?? null,
    });
    const done: ProcessProgress = {
      status: (result.status as ProcessProgress["status"]) || "completed",
      progress: result.progress ?? 1,
      pagesTotal: result.pagesTotal ?? 0,
      pagesDone: result.pagesDone ?? result.pagesTotal ?? 0,
      stage: result.stage || "done",
      message: result.message || "Processamento concluído no host.",
    };
    opts?.onProgress?.(done);
    return done;
  } catch (e) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "host",
      message: `${errorMessage(e, "Falha na extração.")} O arquivo original foi preservado.`,
    };
    opts?.onProgress?.(fail);
    return fail;
  }
}

/** Fallback browser-only (sem Tauri) — pdf.js; não usado no desktop. */
async function processInBrowser(
  libraryItemId: string,
  opts?: {
    subjectId?: string | null;
    title?: string;
    onProgress?: (p: ProcessProgress) => void;
  },
): Promise<ProcessProgress> {
  let pdf: PDFDocumentProxy | undefined;
  const report = async (p: ProcessProgress) => {
    opts?.onProgress?.(p);
    await api.upsertDocumentJob({
      libraryItemId,
      status: p.status,
      progress: p.progress,
      message: p.stage ? `[${p.stage}] ${p.message || ""}` : p.message,
      pagesTotal: p.pagesTotal,
      pagesDone: p.pagesDone,
    }).catch(() => undefined);
  };

  try {
    await report({
      status: "processing",
      progress: 0.05,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "read",
      message: "Lendo PDF (browser)…",
    });
    const item = (await api.listLibrary()).find((x) => x.id === libraryItemId);
    if (!item?.path) {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        stage: "locate",
        message: "Arquivo não encontrado.",
      };
      await report(fail);
      return fail;
    }
    const blob = await loadLibraryBlob(item.id);
    if (!blob) throw new Error("O PDF não está disponível no armazenamento do navegador.");
    if (blob.size > 12 * 1024 * 1024) throw new Error("O processamento no navegador aceita PDFs de até 12 MiB.");
    const bytes = await blob.arrayBuffer();
    const { loadPdfDocument } = await import("@/lib/pdfjs");
    pdf = await loadPdfDocument(bytes);
    const total = Math.min(pdf.numPages, 100);
    const pages: { pageNumber: number; textContent: string; extractionMethod: string }[] = [];
    const allSegments: { pageNumber: number; content: string }[] = [];
    let empty = 0;
    let limited = total < pdf.numPages;
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const tc = await page.getTextContent();
      const text = tc.items
        .map((it) => ("str" in it ? String((it as { str: string }).str) : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      try {
        page.cleanup();
      } catch {
        /* ignore */
      }
      if (!text) empty += 1;
      const textContent = text.slice(0, 40_000).replace(/[\uD800-\uDBFF]$/, "");
      const segments = splitSegments(pageNum, textContent);
      const remaining = 400 - allSegments.length;
      limited ||= textContent.length !== text.length || segments.length > remaining;
      pages.push({
        pageNumber: pageNum,
        textContent,
        extractionMethod: text ? "native" : "empty",
      });
      allSegments.push(...segments.slice(0, remaining));
      if (pageNum % 2 === 0) {
        await report({
          status: "processing",
          progress: pageNum / total,
          pagesTotal: total,
          pagesDone: pageNum,
          stage: `page:${pageNum}`,
          message: `Página ${pageNum}/${total}`,
        });
        await yieldToUi();
      }
    }
    if (empty === total) throw new Error("Nenhum texto extraível.");
    const status = empty > 0 || limited ? "partial" : "completed";
    const done: ProcessProgress = {
      status,
      progress: 1,
      pagesTotal: total,
      pagesDone: total,
      stage: "done",
      message: status === "partial"
        ? `Indexação parcial no navegador (${total} páginas lidas, ${empty} sem texto).`
        : `Indexado no navegador: ${total} páginas.`,
    };
    browserDocuments.replaceIndex({
      libraryItemId,
      subjectId: opts?.subjectId ?? item.subjectId,
      documentTitle: item.title,
      segments: allSegments,
      pages,
    }, done);
    opts?.onProgress?.(done);
    return done;
  } catch (e) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "fatal",
      message: errorMessage(e, "Falha no processamento no navegador."),
    };
    await report(fail);
    return fail;
  } finally {
    await pdf?.destroy().catch(() => undefined);
  }
}

export async function processLibraryPdf(
  libraryItemId: string,
  opts?: {
    enableOcr?: boolean;
    subjectId?: string | null;
    title?: string;
    onProgress?: (p: ProcessProgress) => void;
    signal?: AbortSignal;
  },
): Promise<ProcessProgress> {
  void opts?.enableOcr;
  void opts?.signal;
  if (isTauri()) {
    return processOnHost(libraryItemId, opts);
  }
  return processInBrowser(libraryItemId, opts);
}
