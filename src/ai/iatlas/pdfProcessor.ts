/**
 * Document Intelligence — extração local de PDF (pdf.js) + OCR opcional (tesseract.js).
 *
 * Crash 0.5.1 (reproduzido em PDF de Química): OCR em cascata com canvas grande
 * esgotava memória do WebView Tauri e encerrava o app. Mitigações 0.5.2:
 * - OCR off por padrão; teto de páginas/pixels; yield entre páginas; cleanup; try/catch.
 */
import { api } from "@/services/api";

export type ProcessProgress = {
  status: "pending" | "processing" | "completed" | "partial" | "failed";
  progress: number;
  pagesTotal: number;
  pagesDone: number;
  message?: string;
};

const MIN_NATIVE_CHARS = 40;
/** Máximo de páginas submetidas a OCR numa sessão (evita OOM). */
const MAX_OCR_PAGES = 3;
/** Escala de render para OCR — 1.0 já é pesado em páginas A4. */
const OCR_SCALE = 1.0;
/** Cap de pixels do canvas (~2 MP). */
const MAX_OCR_PIXELS = 2_000_000;

function yieldToUi(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

function splitSegments(page: number, text: string): { pageNumber: number; content: string }[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length) {
    chunks.push(rest.slice(0, 900));
    rest = rest.slice(850);
  }
  return chunks.map((content) => ({ pageNumber: page, content }));
}

async function extractPageText(
  pdf: import("pdfjs-dist").PDFDocumentProxy,
  pageNum: number,
): Promise<{ text: string; method: "native" | "empty" }> {
  const page = await pdf.getPage(pageNum);
  try {
    const tc = await page.getTextContent();
    const text = tc.items
      .map((it) => ("str" in it ? String((it as { str: string }).str) : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length > 0) return { text, method: "native" };
    return { text: "", method: "empty" };
  } finally {
    try {
      page.cleanup();
    } catch {
      /* ignore */
    }
  }
}

/** OCR local opcional — falha silenciosa; nunca deve derrubar o processo. */
async function ocrPageCanvas(
  pdf: import("pdfjs-dist").PDFDocumentProxy,
  pageNum: number,
): Promise<string | null> {
  let canvas: HTMLCanvasElement | null = null;
  try {
    const page = await pdf.getPage(pageNum);
    let viewport = page.getViewport({ scale: OCR_SCALE });
    let pixels = viewport.width * viewport.height;
    if (pixels > MAX_OCR_PIXELS) {
      const factor = Math.sqrt(MAX_OCR_PIXELS / pixels);
      viewport = page.getViewport({ scale: OCR_SCALE * factor });
      pixels = viewport.width * viewport.height;
    }
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (page as any).render({ canvasContext: ctx, viewport, canvas }).promise;
    try {
      page.cleanup();
    } catch {
      /* ignore */
    }
    const Tesseract = await import("tesseract.js");
    const result = await Tesseract.recognize(canvas, "por+eng", {
      logger: () => undefined,
    });
    return (result.data.text || "").replace(/\s+/g, " ").trim();
  } catch {
    return null;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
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
  // OCR opt-in: padrão false — evita crash em PDFs com fórmulas/imagens (0.5.2).
  const enableOcr = opts?.enableOcr === true;
  const report = async (p: ProcessProgress) => {
    opts?.onProgress?.(p);
    try {
      await api.upsertDocumentJob({
        libraryItemId,
        status: p.status,
        progress: p.progress,
        message: p.message,
        pagesTotal: p.pagesTotal,
        pagesDone: p.pagesDone,
      });
    } catch {
      /* job persist falhou — UI ainda recebe onProgress */
    }
  };

  try {
    await report({
      status: "processing",
      progress: 0.01,
      pagesTotal: 0,
      pagesDone: 0,
      message: "Lendo PDF…",
    });

    const item = (await api.listLibrary()).find((x) => x.id === libraryItemId);
    if (!item?.path) {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        message: "Arquivo local não encontrado na Biblioteca. O original permanece intacto.",
      };
      await report(fail);
      return fail;
    }

    let bytes: Uint8Array;
    try {
      bytes = await api.readLibraryFile(item.path);
    } catch (e) {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        message: e instanceof Error ? e.message : "Falha ao ler PDF",
      };
      await report(fail);
      return fail;
    }

    if (bytes.byteLength > 80 * 1024 * 1024) {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        message: "PDF maior que 80 MB — processe um arquivo menor ou divida o material.",
      };
      await report(fail);
      return fail;
    }

    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();

    let pdf: import("pdfjs-dist").PDFDocumentProxy;
    try {
      // Cópia independente — evita detaching do ArrayBuffer original
      const copy = new Uint8Array(bytes);
      pdf = await pdfjs.getDocument({ data: copy, disableAutoFetch: true, disableStream: true })
        .promise;
    } catch {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        message: "PDF inválido ou corrompido. O arquivo original não foi alterado.",
      };
      await report(fail);
      return fail;
    }

    const total = pdf.numPages;
    if (total === 0) {
      const fail: ProcessProgress = {
        status: "failed",
        progress: 0,
        pagesTotal: 0,
        pagesDone: 0,
        message: "PDF sem páginas.",
      };
      await report(fail);
      return fail;
    }

    await api.clearDocumentIndex(libraryItemId);
    const allSegments: { pageNumber: number; content: string }[] = [];
    let emptyPages = 0;
    let ocrPages = 0;
    let pageErrors = 0;

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      if (opts?.signal?.aborted) {
        if (allSegments.length) {
          await api.replaceDocumentSegments({
            libraryItemId,
            subjectId: opts?.subjectId ?? item.subjectId,
            contentId: item.contentId,
            segments: allSegments,
          });
        }
        const partial: ProcessProgress = {
          status: "partial",
          progress: (pageNum - 1) / total,
          pagesTotal: total,
          pagesDone: pageNum - 1,
          message: "Processamento interrompido. Páginas já lidas foram mantidas.",
        };
        await report(partial);
        try {
          await pdf.destroy();
        } catch {
          /* ignore */
        }
        return partial;
      }

      try {
        let { text, method } = await extractPageText(pdf, pageNum);
        let extractionMethod: string = method;

        if (
          text.length < MIN_NATIVE_CHARS &&
          enableOcr &&
          ocrPages < MAX_OCR_PAGES
        ) {
          const ocr = await ocrPageCanvas(pdf, pageNum);
          if (ocr && ocr.length > text.length) {
            text = ocr;
            extractionMethod = "ocr";
            ocrPages += 1;
          } else if (!text) {
            extractionMethod = "empty";
            emptyPages += 1;
          }
        } else if (!text) {
          extractionMethod = "empty";
          emptyPages += 1;
        }

        await api.upsertDocumentPage({
          libraryItemId,
          pageNumber: pageNum,
          textContent: text,
          extractionMethod,
        });
        allSegments.push(...splitSegments(pageNum, text));
      } catch {
        pageErrors += 1;
        emptyPages += 1;
        await api.upsertDocumentPage({
          libraryItemId,
          pageNumber: pageNum,
          textContent: "",
          extractionMethod: "error",
        });
      }

      // Progresso a cada página, mas yield para não congelar/kill WebView
      if (pageNum % 1 === 0) {
        await report({
          status: "processing",
          progress: pageNum / total,
          pagesTotal: total,
          pagesDone: pageNum,
          message: `Página ${pageNum}/${total}`,
        });
        await yieldToUi();
      }
    }

    await api.replaceDocumentSegments({
      libraryItemId,
      subjectId: opts?.subjectId ?? item.subjectId,
      contentId: item.contentId,
      segments: allSegments,
    });

    // Indexação vetorial incremental (Knowledge Engine 0.5.2) — falha não derruba o job
    try {
      const { indexDocumentSegments } = await import("./vectorIndex");
      await indexDocumentSegments({
        libraryItemId,
        title: opts?.title ?? item.title,
        subjectId: opts?.subjectId ?? item.subjectId,
        segments: allSegments,
      });
    } catch {
      /* embeddings opcionais */
    }

    try {
      await pdf.destroy();
    } catch {
      /* ignore */
    }

    const status =
      emptyPages === total
        ? "failed"
        : emptyPages > 0 || ocrPages > 0 || pageErrors > 0
          ? "partial"
          : "completed";
    const done: ProcessProgress = {
      status,
      progress: 1,
      pagesTotal: total,
      pagesDone: total,
      message:
        status === "failed"
          ? enableOcr
            ? "Nenhum texto extraível mesmo com OCR limitado. Tente outro arquivo ou ative OCR só em páginas-chave."
            : "Nenhum texto nativo encontrado. Ative OCR (opcional) e tente de novo — o PDF original está intacto."
          : status === "partial"
            ? `Concluído com ressalvas (${emptyPages} pág. vazias${ocrPages ? `, ${ocrPages} via OCR` : ""}${pageErrors ? `, ${pageErrors} erros` : ""}).`
            : `Indexado: ${total} páginas, ${allSegments.length} segmentos.`,
    };
    await report(done);
    return done;
  } catch (e) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      message:
        e instanceof Error
          ? `Falha no processamento: ${e.message}. O documento original foi preservado.`
          : "Falha inesperada no processamento. O documento original foi preservado.",
    };
    try {
      await report(fail);
    } catch {
      /* ignore */
    }
    return fail;
  }
}
