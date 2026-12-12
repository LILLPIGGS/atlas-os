/**
 * Telemetria local do Atlas Test (0.5.3). Instalada só no canal Test (`main.tsx`).
 *
 * Captura, sanitiza e envia em lotes ao Debug Console:
 * - erros não tratados (`error`, `unhandledrejection`) → categoria "crash" / ERROR;
 * - `console.error` / `console.warn` (e `log`/`info` com a flag dev.capture-console-info);
 * - chamadas IPC: falhas (ERROR), lentas (WARNING), todas (INFO, com dev.verbose-ipc).
 * Mede em memória (Performance Monitor): duração de cada IPC, tempo das telas e da IATLAS.
 * Nada sai do computador.
 */
import { devApi, type LogInput, type Level } from "./devApi";
import { sanitize } from "./sanitize";
import { isFlagEnabled, startupValue } from "./flags";
import { onIpc, ipcInFlight, type IpcEvent } from "@/lib/ipcTelemetry";

const FLUSH_MS = 1000;
const MAX_QUEUE = 500;
const IPC_HISTORY = 800;
const ROUTE_HISTORY = 100;

export type RouteTiming = { route: string; paintMs: number; readyMs: number | null; at: number };

let queue: LogInput[] = [];
let installed = false;
let flushing = false;
const ipcHistory: IpcEvent[] = [];
const routeHistory: RouteTiming[] = [];

/** Comandos ligados a documentos (PDF) e à IATLAS, para os indicadores do monitor. */
export const DOCUMENT_COMMANDS = new Set([
  "process_library_pdf_host",
  "extract_library_pdf_text",
  "import_library_pdf",
  "replace_document_segments",
  "search_document_segments",
]);
export const IATLAS_COMMANDS = new Set(["openai_chat_stream", "anthropic_chat_stream"]);

export function devLog(level: Level, category: string, source: string, message: unknown, context?: unknown): void {
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push({
    level,
    category,
    source,
    message: sanitize(message),
    context: context === undefined ? undefined : sanitize(context),
    ts: new Date().toISOString(),
  });
}

async function flush(): Promise<void> {
  if (flushing || queue.length === 0) return;
  flushing = true;
  const batch = queue.splice(0, 200);
  try {
    await devApi.logAppend(batch);
  } catch {
    // o Rust indisponível não pode quebrar a interface; devolve à fila
    queue = [...batch, ...queue].slice(-MAX_QUEUE);
  } finally {
    flushing = false;
  }
}

export function ipcStats(): IpcEvent[] {
  return [...ipcHistory];
}

export function routeStats(): RouteTiming[] {
  return [...routeHistory];
}

function slowThreshold(): number {
  return isFlagEnabled("dev.strict-slow-ipc") ? 300 : 1000;
}

function onIpcEvent(e: IpcEvent): void {
  ipcHistory.push(e);
  if (ipcHistory.length > IPC_HISTORY) ipcHistory.shift();
  const ms = Math.round(e.ms);
  if (!e.ok) {
    devLog("ERROR", "ipc", e.cmd, `Falhou em ${ms} ms: ${e.error ?? "erro"}`);
  } else if (e.ms >= slowThreshold() && !IATLAS_COMMANDS.has(e.cmd)) {
    devLog("WARNING", "ipc", e.cmd, `Lento: ${ms} ms`);
  } else if (isFlagEnabled("dev.verbose-ipc")) {
    devLog("INFO", "ipc", e.cmd, `${ms} ms`);
  }
}

function wrapConsole(method: "error" | "warn" | "log" | "info", level: Level): void {
  const original = console[method].bind(console);
  console[method] = (...args: unknown[]) => {
    original(...args);
    try {
      devLog(level, "console", `console.${method}`, args.map((a) => sanitize(a)).join(" "));
    } catch {
      // nunca interferir no console
    }
  };
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/**
 * Tempo de tela: (1) até a primeira pintura após a navegação; (2) até não haver mais
 * chamadas IPC em andamento (dados carregados), com limite de 10 s.
 */
async function measureRoute(route: string): Promise<void> {
  const t0 = performance.now();
  await nextPaint();
  const paintMs = performance.now() - t0;
  let readyMs: number | null = null;
  let idleSince: number | null = null;
  while (performance.now() - t0 < 10_000) {
    await new Promise((r) => setTimeout(r, 50));
    if (ipcInFlight().length === 0) {
      idleSince ??= performance.now();
      if (performance.now() - idleSince >= 100) {
        readyMs = idleSince - t0;
        break;
      }
    } else {
      idleSince = null;
    }
  }
  routeHistory.push({ route, paintMs, readyMs, at: Date.now() });
  if (routeHistory.length > ROUTE_HISTORY) routeHistory.shift();
  if (readyMs === null) devLog("WARNING", "performance", route, "Tela ainda carregando após 10 s");
}

/**
 * Chama `onRoute` a cada troca de tela. O HashRouter navega com history.pushState/replaceState,
 * que NÃO disparam "hashchange" (validação da build 1: só a tela inicial era medida), então as
 * três vias são observadas. Rotas repetidas (replace para a mesma tela) não contam.
 */
export function watchNavigation(onRoute: (route: string) => void): () => void {
  let lastRoute = routeOf(location.hash);
  const onNavigate = () => {
    const route = routeOf(location.hash);
    if (route === lastRoute) return;
    lastRoute = route;
    onRoute(route);
  };
  const originals = {
    pushState: history.pushState,
    replaceState: history.replaceState,
  };
  for (const method of ["pushState", "replaceState"] as const) {
    const original = originals[method];
    history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
      original.apply(this, args);
      onNavigate();
    };
  }
  window.addEventListener("popstate", onNavigate);
  window.addEventListener("hashchange", onNavigate);
  return () => {
    history.pushState = originals.pushState;
    history.replaceState = originals.replaceState;
    window.removeEventListener("popstate", onNavigate);
    window.removeEventListener("hashchange", onNavigate);
  };
}

export function routeOf(hash: string): string {
  // CDX-003: a query (`?email=…`, links colados) nunca entra na telemetria — só o caminho.
  const path = hash.replace(/^#/, "").split(/[?#]/)[0] || "/";
  // Remove IDs (uuid) para agrupar telas iguais.
  return path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id");
}

export function installTelemetry(): void {
  if (installed) return;
  installed = true;
  onIpc(onIpcEvent);
  wrapConsole("error", "ERROR");
  wrapConsole("warn", "WARNING");
  if (startupValue("dev.capture-console-info")) {
    wrapConsole("log", "INFO");
    wrapConsole("info", "INFO");
  }
  window.addEventListener("error", (ev) => {
    devLog("ERROR", "crash", ev.filename ? `${ev.filename.split("/").pop()}:${ev.lineno}` : "window", ev.message || ev.error);
  });
  window.addEventListener("unhandledrejection", (ev) => {
    devLog("ERROR", "crash", "promise", ev.reason);
  });
  watchNavigation((route) => void measureRoute(route));
  void measureRoute(routeOf(location.hash));
  setInterval(() => void flush(), FLUSH_MS);
  window.addEventListener("beforeunload", () => void flush());
  // Primeira tela montada: tempo real de inicialização medido pelo Rust.
  void nextPaint()
    .then(() => devApi.markReady())
    .catch(() => undefined);
}

/** Erro capturado pela barreira de erros do React (AppErrorBoundary). */
export function reportUiCrash(error: unknown, componentStack?: string | null): void {
  devLog("ERROR", "crash", "react", error, componentStack ?? undefined);
  void flush();
}
