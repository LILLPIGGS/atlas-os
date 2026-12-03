/**
 * ATL-050 — ao fechar a janela do aplicativo, grava as anotações pendentes antes de encerrar.
 * Se a gravação falhar, o usuário decide: continuar com o Atlas aberto (e tentar de novo) ou fechar
 * mesmo assim, sabendo que o texto ficou guardado localmente para recuperação.
 *
 * Isto cobre o fechamento normal da janela. Encerramentos abruptos (processo finalizado, queda de energia)
 * não passam por aqui: para eles existe só o rascunho local (melhor esforço).
 */
import { flushPendingSaves, hasPendingSaves, type FlushAllResult } from "./pendingSaves";

export type CloseEventLike = { preventDefault(): void };

type Deps = {
  hasPending: () => boolean;
  flush: (timeoutMs: number) => Promise<FlushAllResult>;
  confirm: (message: string) => boolean;
  timeoutMs: number;
};

const defaultDeps: Deps = {
  hasPending: hasPendingSaves,
  flush: flushPendingSaves,
  confirm: (m) => window.confirm(m),
  timeoutMs: 10_000,
};

export function closeRequestHandler(deps: Partial<Deps> = {}) {
  const d = { ...defaultDeps, ...deps };
  return async (event: CloseEventLike) => {
    if (!d.hasPending()) return;
    let result: FlushAllResult;
    try {
      result = await d.flush(d.timeoutMs);
    } catch (e) {
      result = { ok: false, failed: [{ label: "anotações", error: e instanceof Error ? e.message : String(e) }] };
    }
    if (result.ok) return;
    const list = result.failed.map((f) => `• ${f.label}: ${f.error}`).join("\n");
    const closeAnyway = d.confirm(
      `Não foi possível salvar algumas anotações:\n${list}\n\n` +
        "O texto ficou guardado neste computador e será oferecido para recuperação quando você abrir o conteúdo de novo.\n\n" +
        "OK = fechar o Atlas mesmo assim · Cancelar = continuar no Atlas e tentar salvar de novo",
    );
    if (!closeAnyway) event.preventDefault();
  };
}

type WindowLike = {
  onCloseRequested(handler: (event: CloseEventLike) => Promise<void>): Promise<() => void>;
};

export function installCloseGuard(win: WindowLike) {
  return win.onCloseRequested(closeRequestHandler());
}
