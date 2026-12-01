/**
 * Document Intelligence — extração local de PDF (pdf.js) + OCR opcional (tesseract.js).
 * Não envia páginas a serviços externos; OCR roda no dispositivo quando disponível.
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
  const tc = await page.getTextContent();
  const text = tc.items
    .map((it) => ("str" in it ? String((it as { str: string }).str) : ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length >= MIN_NATIVE_CHARS) return { text, method: "native" };
  if (text.length > 0) return { text, method: "native" };
  return { text: "", method: "empty" };
}

/** OCR local opcional — falha silenciosa se tesseract não estiver disponível. */
async function ocrPageCanvas(
  pdf: import("pdfjs-dist").PDFDocumentProxy,
  pageNum: number,
): Promise<string | null> {
  try {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // pdfjs 4 — API de render com canvas
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (page as any).render({ canvasContext: ctx, viewport }).promise;
    const Tesseract = await import("tesseract.js");
    const result = await Tesseract.recognize(canvas, "por+eng", {
      logger: () => undefined,
    });
    return (result.data.text || "").replace(/\s+/g, " ").trim();
  } catch {
    return null;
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
  const enableOcr = opts?.enableOcr !== false;
  const report = async (p: ProcessProgress) => {
    opts?.onProgress?.(p);
    await api.upsertDocumentJob({
      libraryItemId,
      status: p.status,
      progress: p.progress,
      message: p.message,
      pagesTotal: p.pagesTotal,
      pagesDone: p.pagesDone,
    });
  };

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
      message: "Arquivo local não encontrado na Biblioteca.",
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

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  let pdf: import("pdfjs-dist").PDFDocumentProxy;
  try {
    pdf = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
  } catch {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      message: "PDF inválido ou corrompido.",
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

  for (let pageNum = 1; pageNum <= total; pageNum++) {
    if (opts?.signal?.aborted) {
      const partial: ProcessProgress = {
        status: "partial",
        progress: pageNum / total,
        pagesTotal: total,
        pagesDone: pageNum - 1,
        message: "Processamento interrompido.",
      };
      await report(partial);
      return partial;
    }

    let { text, method } = await extractPageText(pdf, pageNum);
    let extractionMethod: string = method;

    if (text.length < MIN_NATIVE_CHARS && enableOcr) {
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

    await report({
      status: "processing",
      progress: pageNum / total,
      pagesTotal: total,
      pagesDone: pageNum,
      message: `Página ${pageNum}/${total}`,
    });
  }

  await api.replaceDocumentSegments({
    libraryItemId,
    subjectId: opts?.subjectId ?? item.subjectId,
    contentId: item.contentId,
    segments: allSegments,
  });

  const status =
    emptyPages === total ? "failed" : emptyPages > 0 || ocrPages > 0 ? "partial" : "completed";
  const done: ProcessProgress = {
    status,
    progress: 1,
    pagesTotal: total,
    pagesDone: total,
    message:
      status === "failed"
        ? "Nenhum texto extraível (tente OCR ou outro arquivo)."
        : status === "partial"
          ? `Concluído com ressalvas (${emptyPages} pág. vazias, ${ocrPages} via OCR).`
          : `Indexado: ${total} páginas, ${allSegments.length} segmentos.`,
  };
  await report(done);
  return done;
}
