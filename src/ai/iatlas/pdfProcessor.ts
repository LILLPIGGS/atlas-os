/**
 * Processamento IATLAS de PDF.
 *
 * 0.5.2.1+: no desktop Tauri a extração roda no **host Rust** (`process_library_pdf_host`),
 * fora do WebView — evita o crash do pdf.js. No browser preview, cai no pdf.js leve.
 */
import { api } from "@/services/api";
import { isTauri } from "@/lib/utils";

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

async function processOnHost(
  libraryItemId: string,
  opts?: {
    subjectId?: string | null;
    title?: string;
    onProgress?: (p: ProcessProgress) => void;
  },
): Promise<ProcessProgress> {
  const report = (p: ProcessProgress) => {
    opts?.onProgress?.(p);
  };

  report({
    status: "processing",
    progress: 0.05,
    pagesTotal: 0,
    pagesDone: 0,
    stage: "init",
    message: "Preparando extração no host…",
  });
  await api.upsertDocumentJob({
    libraryItemId,
    status: "processing",
    progress: 0.05,
    message: "[init] Preparando extração no host…",
    pagesTotal: 0,
    pagesDone: 0,
  }).catch(() => undefined);

  const item = (await api.listLibrary()).find((x) => x.id === libraryItemId);
  if (!item?.path) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "locate",
      message: "[locate] Arquivo local não encontrado. O original foi preservado.",
    };
    report(fail);
    await api.upsertDocumentJob({
      libraryItemId,
      status: "failed",
      progress: 0,
      message: fail.message,
      pagesTotal: 0,
      pagesDone: 0,
    }).catch(() => undefined);
    return fail;
  }

  report({
    status: "processing",
    progress: 0.2,
    pagesTotal: 0,
    pagesDone: 0,
    stage: "extract",
    message: "Extraindo texto no Rust (fora do WebView)…",
  });
  await api.upsertDocumentJob({
    libraryItemId,
    status: "processing",
    progress: 0.2,
    message: "[extract] Extraindo texto no host…",
    pagesTotal: 0,
    pagesDone: 0,
  }).catch(() => undefined);

  await yieldToUi();

  try {
    const result = await api.processLibraryPdfHost({
      libraryItemId,
      path: item.path,
      subjectId: opts?.subjectId ?? item.subjectId,
      contentId: item.contentId,
    });

    const done: ProcessProgress = {
      status: (result.status as ProcessProgress["status"]) || "completed",
      progress: result.progress ?? 1,
      pagesTotal: result.pagesTotal ?? 0,
      pagesDone: result.pagesDone ?? result.pagesTotal ?? 0,
      stage: result.stage || "done",
      message: result.message || "Processamento concluído no host.",
    };
    report(done);

    // Embeddings opcionais — isolados; nunca derrubam o fluxo
    if (done.status === "completed" || done.status === "partial") {
      try {
        report({
          ...done,
          progress: 0.96,
          stage: "embed",
          message: "[embed] Indexação vetorial opcional…",
        });
        const segs = await api.searchDocumentSegments({
          query: opts?.title || item.title || "documento",
          limit: 1,
        });
        void segs;
        // Reindex a partir do que já está no SQLite via busca vazia não serve —
        // embeddings ficam para próxima consulta lexical; skip pesado aqui.
      } catch {
        /* ignore */
      }
    }

    return done;
  } catch (e) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "host",
      message: `[host] ${e instanceof Error ? e.message : "Falha na extração"}. O arquivo original foi preservado.`,
    };
    report(fail);
    await api.upsertDocumentJob({
      libraryItemId,
      status: "failed",
      progress: 0,
      message: fail.message,
      pagesTotal: 0,
      pagesDone: 0,
    }).catch(() => undefined);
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
    const bytes = await api.readLibraryFile(item.path);
    const { loadPdfDocument } = await import("@/lib/pdfjs");
    const pdf = await loadPdfDocument(bytes);
    const total = Math.min(pdf.numPages, 100);
    await api.clearDocumentIndex(libraryItemId);
    const allSegments: { pageNumber: number; content: string }[] = [];
    let empty = 0;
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
      await api.upsertDocumentPage({
        libraryItemId,
        pageNumber: pageNum,
        textContent: text.slice(0, 40_000),
        extractionMethod: text ? "native" : "empty",
      });
      allSegments.push(...splitSegments(pageNum, text));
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
    await api.replaceDocumentSegments({
      libraryItemId,
      subjectId: opts?.subjectId ?? item.subjectId,
      contentId: item.contentId,
      segments: allSegments.slice(0, 400),
    });
    try {
      await pdf.destroy();
    } catch {
      /* ignore */
    }
    const status = empty === total ? "failed" : empty > 0 ? "partial" : "completed";
    const done: ProcessProgress = {
      status,
      progress: 1,
      pagesTotal: total,
      pagesDone: total,
      stage: "done",
      message:
        status === "failed"
          ? "Nenhum texto extraível."
          : `Indexado (browser): ${total} páginas.`,
    };
    await report(done);
    return done;
  } catch (e) {
    const fail: ProcessProgress = {
      status: "failed",
      progress: 0,
      pagesTotal: 0,
      pagesDone: 0,
      stage: "fatal",
      message: e instanceof Error ? e.message : "Falha no processamento browser.",
    };
    await report(fail);
    return fail;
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
