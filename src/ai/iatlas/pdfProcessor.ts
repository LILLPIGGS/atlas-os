/**
 * Document Intelligence — extração local de PDF (pdf.js).
 *
 * Causas de crash investigadas:
 * - 0.5.1: OCR/tesseract + canvas → OOM WebView
 * - 0.5.2: OCR opt-in insuficiente; worker pdf.js instável no Tauri;
 *   IPC monolítico de segmentos/embeddings ainda podia derrubar o processo
 * - 0.5.2.1: worker via helper seguro, OCR desligado, diagnóstico por etapa,
 *   índice só limpo após parse OK, segmentos limitados, embeddings isolados
 */
import { api } from "@/services/api";
import { loadPdfDocument } from "@/lib/pdfjs";

export type ProcessProgress = {
  status: "pending" | "processing" | "completed" | "partial" | "failed";
  progress: number;
  pagesTotal: number;
  pagesDone: number;
  message?: string;
  stage?: string;
};

const MAX_PAGES = 250;
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_SEGMENTS = 600;

function yieldToUi(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function splitSegments(page: number, text: string): { pageNumber: number; content: string }[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length) {
    chunks.push(rest.slice(0, 700));
    rest = rest.slice(650);
  }
  return chunks.map((content) => ({ pageNumber: page, content }));
}

async function extractPageText(
  pdf: import("pdfjs-dist").PDFDocumentProxy,
  pageNum: number,
): Promise<{ text: string; method: "native" | "empty" }> {
  const page = await pdf.getPage(pageNum);
  try {
    const tc = await page.getTextContent({ includeMarkedContent: false });
    const text = tc.items
      .map((it) => ("str" in it ? String((it as { str: string }).str) : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return text.length > 0 ? { text, method: "native" } : { text: "", method: "empty" };
  } finally {
    try {
      page.cleanup();
    } catch {
      /* ignore */
    }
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
  // OCR permanece desligado nesta hotfix — reativação só após validação dedicada.
  void opts?.enableOcr;

  const report = async (p: ProcessProgress) => {
    opts?.onProgress?.(p);
    try {
      await api.upsertDocumentJob({
        libraryItemId,
        status: p.status,
        progress: p.progress,
        message: p.stage ? `[${p.stage}] ${p.message || ""}`.trim() : p.message,
        pagesTotal: p.pagesTotal,
        pagesDone: p.pagesDone,
      });
    } catch {
      /* ignore */
    }
  };

  const failAt = async (stage: string, message: string, extra?: Partial<ProcessProgress>) => {
    const fail: ProcessProgress = {
      status: "failed",
      progress: extra?.progress ?? 0,
      pagesTotal: extra?.pagesTotal ?? 0,
      pagesDone: extra?.pagesDone ?? 0,
      stage,
      message: `${message} (etapa: ${stage}). O arquivo original foi preservado.`,
    };
    await report(fail);
    return fail;
  };

  try {
    await report({
      status: "processing",
      progress: 0.01,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "init",
      message: "Iniciando…",
    });

    const item = (await api.listLibrary()).find((x) => x.id === libraryItemId);
    if (!item?.path) return failAt("locate", "Arquivo local não encontrado na Biblioteca.");

    await report({
      status: "processing",
      progress: 0.03,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "read",
      message: "Lendo bytes do PDF…",
    });

    let bytes: Uint8Array;
    try {
      bytes = await api.readLibraryFile(item.path);
    } catch (e) {
      return failAt("read", e instanceof Error ? e.message : "Falha ao ler PDF");
    }

    if (bytes.byteLength > MAX_BYTES) {
      return failAt(
        "read",
        `PDF maior que ${Math.round(MAX_BYTES / (1024 * 1024))} MB — divida o material.`,
      );
    }

    await report({
      status: "processing",
      progress: 0.06,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "parse",
      message: "Abrindo PDF…",
    });

    let pdf: import("pdfjs-dist").PDFDocumentProxy;
    try {
      pdf = await loadPdfDocument(bytes);
    } catch (e) {
      return failAt(
        "parse",
        e instanceof Error ? `PDF inválido: ${e.message}` : "PDF inválido ou corrompido.",
      );
    }

    const totalRaw = pdf.numPages;
    if (totalRaw === 0) {
      try {
        await pdf.destroy();
      } catch {
        /* ignore */
      }
      return failAt("parse", "PDF sem páginas.");
    }
    const total = Math.min(totalRaw, MAX_PAGES);

    await report({
      status: "processing",
      progress: 0.08,
      pagesTotal: total,
      pagesDone: 0,
      stage: "clear",
      message: "Preparando índice…",
    });
    try {
      await api.clearDocumentIndex(libraryItemId);
    } catch (e) {
      try {
        await pdf.destroy();
      } catch {
        /* ignore */
      }
      return failAt("clear", e instanceof Error ? e.message : "Falha ao limpar índice.");
    }

    const allSegments: { pageNumber: number; content: string }[] = [];
    let emptyPages = 0;
    let pageErrors = 0;
    let extractedChars = 0;

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      if (opts?.signal?.aborted) {
        try {
          if (allSegments.length) {
            await api.replaceDocumentSegments({
              libraryItemId,
              subjectId: opts?.subjectId ?? item.subjectId,
              contentId: item.contentId,
              segments: allSegments.slice(0, MAX_SEGMENTS),
            });
          }
        } catch {
          /* ignore */
        }
        try {
          await pdf.destroy();
        } catch {
          /* ignore */
        }
        const partial: ProcessProgress = {
          status: "partial",
          progress: (pageNum - 1) / total,
          pagesTotal: total,
          pagesDone: pageNum - 1,
          stage: "abort",
          message: "Processamento interrompido. Páginas já lidas foram mantidas.",
        };
        await report(partial);
        return partial;
      }

      try {
        const { text, method } = await extractPageText(pdf, pageNum);
        if (!text) emptyPages += 1;
        extractedChars += text.length;
        await api.upsertDocumentPage({
          libraryItemId,
          pageNumber: pageNum,
          textContent: text.slice(0, 40_000),
          extractionMethod: method,
        });
        if (allSegments.length < MAX_SEGMENTS) {
          allSegments.push(...splitSegments(pageNum, text));
          if (allSegments.length > MAX_SEGMENTS) {
            allSegments.length = MAX_SEGMENTS;
          }
        }
      } catch {
        pageErrors += 1;
        emptyPages += 1;
        try {
          await api.upsertDocumentPage({
            libraryItemId,
            pageNumber: pageNum,
            textContent: "",
            extractionMethod: "error",
          });
        } catch {
          /* ignore */
        }
      }

      if (pageNum % 2 === 0 || pageNum === total) {
        await report({
          status: "processing",
          progress: 0.1 + (0.75 * pageNum) / total,
          pagesTotal: total,
          pagesDone: pageNum,
          stage: `page:${pageNum}`,
          message: `Extraindo página ${pageNum}/${total}`,
        });
        await yieldToUi();
      }
    }

    await report({
      status: "processing",
      progress: 0.9,
      pagesTotal: total,
      pagesDone: total,
      stage: "persist",
      message: "Gravando segmentos…",
    });

    try {
      await api.replaceDocumentSegments({
        libraryItemId,
        subjectId: opts?.subjectId ?? item.subjectId,
        contentId: item.contentId,
        segments: allSegments.slice(0, MAX_SEGMENTS),
      });
    } catch (e) {
      try {
        await pdf.destroy();
      } catch {
        /* ignore */
      }
      return failAt(
        "persist",
        e instanceof Error ? `Falha ao gravar segmentos: ${e.message}` : "Falha ao gravar segmentos.",
        { pagesTotal: total, pagesDone: total, progress: 0.9 },
      );
    }

    await report({
      status: "processing",
      progress: 0.95,
      pagesTotal: total,
      pagesDone: total,
      stage: "embed",
      message: "Indexação vetorial opcional…",
    });
    try {
      const { indexDocumentSegments } = await import("./vectorIndex");
      await indexDocumentSegments({
        libraryItemId,
        title: opts?.title ?? item.title,
        subjectId: opts?.subjectId ?? item.subjectId,
        segments: allSegments.slice(0, 80),
      });
    } catch {
      /* lexical-only fallback */
    }

    try {
      await pdf.destroy();
    } catch {
      /* ignore */
    }

    if (extractedChars === 0) {
      return failAt(
        "extract",
        "Nenhum texto nativo encontrado. OCR está desativado nesta correção de estabilidade.",
        { pagesTotal: total, pagesDone: total, progress: 1 },
      );
    }

    const status =
      emptyPages === total
        ? "failed"
        : emptyPages > 0 || pageErrors > 0 || totalRaw > MAX_PAGES
          ? "partial"
          : "completed";

    const done: ProcessProgress = {
      status,
      progress: 1,
      pagesTotal: total,
      pagesDone: total,
      stage: "done",
      message:
        status === "failed"
          ? "Nenhum texto extraível. O PDF original permanece na Biblioteca."
          : status === "partial"
            ? `Concluído com ressalvas (${emptyPages} pág. vazias${pageErrors ? `, ${pageErrors} erros` : ""}${totalRaw > MAX_PAGES ? `, limitado a ${MAX_PAGES} pág.` : ""}).`
            : `Indexado: ${total} páginas, ${Math.min(allSegments.length, MAX_SEGMENTS)} segmentos.`,
    };
    await report(done);
    return done;
  } catch (e) {
    return failAt("fatal", e instanceof Error ? e.message : "Falha inesperada no processamento.");
  }
}
