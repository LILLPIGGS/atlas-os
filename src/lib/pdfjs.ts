/**
 * Carregamento seguro do pdf.js no WebView Tauri.
 * Worker via URL Vite; se falhar, pdf.js cai em FakeWorker (mesmo thread).
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

let workerReady = false;

export async function loadPdfDocument(
  data: ArrayBuffer | Uint8Array,
): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  if (!workerReady) {
    try {
      // Vite resolve o asset; mais estável que import.meta.url em alguns bundles Tauri
      const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    } catch {
      // Sem workerSrc válido → FakeWorker interno (não derruba o app)
      pdfjs.GlobalWorkerOptions.workerSrc = "";
    }
    workerReady = true;
  }

  const buffer =
    data instanceof Uint8Array
      ? data.byteOffset === 0 && data.byteLength === data.buffer.byteLength
        ? data.buffer
        : data.slice().buffer
      : data;

  return pdfjs.getDocument({
    data: buffer,
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
}
