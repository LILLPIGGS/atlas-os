import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { isTauri } from "@/lib/utils";

type Props = {
  /** ArrayBuffer só para preview browser / arquivos pequenos */
  data?: ArrayBuffer | null;
  /** URL http(s) ou asset:// (desktop) — preferido: evita IPC gigante + pdf.js */
  url?: string | null;
  /** Caminho local (desktop) — abrir no leitor do SO se o embed falhar */
  localPath?: string | null;
  title: string;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  onBack: () => void;
  onError?: (message: string) => void;
};

const MAX_PDFJS_BYTES = 12 * 1024 * 1024; // pdf.js no WebView só até 12 MiB

export function PdfViewer({
  data,
  url,
  localPath,
  title,
  initialPage = 1,
  onPageChange,
  onBack,
  onError,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [page, setPage] = useState(Math.max(1, initialPage));
  const [scale, setScale] = useState(1.15);
  const [mode, setMode] = useState<"canvas" | "iframe">("iframe");
  const pdfRef = useRef<import("pdfjs-dist").PDFDocumentProxy | null>(null);

  const embedUrl =
    url &&
    (/^https?:\/\//i.test(url) ||
      url.startsWith("asset:") ||
      url.includes("asset.localhost") ||
      url.startsWith("http://asset"))
      ? url
      : null;

  const openExternally = async () => {
    if (!isTauri() || !localPath) return;
    try {
      const { openPath } = await import("@tauri-apps/plugin-opener");
      await openPath(localPath);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : "Não foi possível abrir no leitor do sistema.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    pdfRef.current = null;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        // Preferência: embed por URL (asset/http) — sem bytes via IPC, sem pdf.js
        if (embedUrl) {
          setMode("iframe");
          setPageCount(0);
          setLoading(false);
          return;
        }

        if (data && data.byteLength > 0) {
          if (data.byteLength > MAX_PDFJS_BYTES) {
            throw new Error(
              `PDF grande demais para o visualizador interno (${Math.round(data.byteLength / 1024 / 1024)} MiB). Use «Abrir no sistema» ou Processar IATLAS.`,
            );
          }
          const { loadPdfDocument } = await import("@/lib/pdfjs");
          const doc = await loadPdfDocument(new Uint8Array(data));
          if (cancelled) {
            doc.destroy();
            return;
          }
          pdfRef.current = doc;
          setPageCount(doc.numPages);
          setPage((p) => Math.min(Math.max(1, p), doc.numPages));
          setMode("canvas");
          setLoading(false);
          return;
        }

        throw new Error(
          "Nenhum PDF carregável. Importe o arquivo com «Importar PDF» ou use Abrir no sistema.",
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Falha ao abrir o PDF (arquivo corrompido, CORS ou permissão).";
        if (!cancelled) {
          setError(message);
          setLoading(false);
          onError?.(message);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      void pdfRef.current?.destroy();
      pdfRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, embedUrl]);

  useEffect(() => {
    const doc = pdfRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || mode !== "canvas") return;
    let cancelled = false;

    async function render() {
      setLoading(true);
      try {
        const pg = await doc!.getPage(page);
        if (cancelled) return;
        const viewport = pg.getViewport({ scale: Math.min(scale, 2) });
        const ctx = canvas!.getContext("2d", { alpha: false });
        if (!ctx) throw new Error("Canvas indisponível");
        // Limite soft de pixels (evita OOM no WebView)
        if (viewport.width * viewport.height > 8_000_000) {
          throw new Error("Página grande demais para renderizar aqui. Use Abrir no sistema.");
        }
        canvas!.height = viewport.height;
        canvas!.width = viewport.width;
        await pg.render({ canvasContext: ctx, viewport, canvas: canvas! } as never).promise;
        if (!cancelled) {
          setLoading(false);
          onPageChange?.(page);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Erro ao renderizar página");
          setLoading(false);
        }
      }
    }

    void render();
    return () => {
      cancelled = true;
    };
  }, [page, scale, mode, pageCount, onPageChange]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-bg)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2">
        <Button size="sm" onClick={onBack}>
          ← Voltar
        </Button>
        <div className="min-w-0 flex-1 truncate font-medium">{title}</div>
        {isTauri() && localPath && (
          <Button size="sm" onClick={() => void openExternally()}>
            <ExternalLink size={14} /> Abrir no sistema
          </Button>
        )}
        {mode === "canvas" && pageCount > 0 && (
          <>
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={14} />
            </Button>
            <span className="text-xs text-[var(--color-text-muted)]">
              Página {page} / {pageCount}
            </span>
            <Button
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            >
              <ChevronRight size={14} />
            </Button>
            <Button size="sm" onClick={() => setScale((s) => Math.max(0.5, s - 0.15))}>
              <ZoomOut size={14} />
            </Button>
            <span className="text-xs text-[var(--color-text-muted)]">{Math.round(scale * 100)}%</span>
            <Button size="sm" onClick={() => setScale((s) => Math.min(2, s + 0.15))}>
              <ZoomIn size={14} />
            </Button>
          </>
        )}
        {mode === "iframe" && (
          <span className="text-xs text-[var(--color-text-muted)]">
            Visualização embutida (sem carregar o PDF inteiro na memória do app)
          </span>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto bg-[var(--color-bg-soft)]">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-[var(--color-bg-soft)]/90 text-sm text-[var(--color-text-muted)]">
            <Loader2 className="animate-spin" size={18} /> Carregando PDF…
          </div>
        )}
        {error && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="max-w-md text-sm text-[var(--color-danger)]">{error}</p>
            {isTauri() && localPath && (
              <Button onClick={() => void openExternally()}>
                <ExternalLink size={14} /> Abrir no leitor do sistema
              </Button>
            )}
            <Button onClick={onBack}>Voltar à biblioteca</Button>
          </div>
        )}
        {!error && mode === "canvas" && (
          <div className="flex min-h-full justify-center p-4">
            <canvas ref={canvasRef} className="max-w-full shadow-lg" />
          </div>
        )}
        {!error && mode === "iframe" && embedUrl && (
          <iframe
            title={title}
            src={embedUrl}
            className="h-full min-h-[70vh] w-full border-0 bg-[var(--color-bg-elevated)]"
            onLoad={() => setLoading(false)}
            onError={() => {
              setError(
                "Não foi possível embutir este PDF. Use «Abrir no sistema» ou importe de novo.",
              );
              setLoading(false);
            }}
          />
        )}
      </div>
    </div>
  );
}
