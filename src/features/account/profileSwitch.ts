/**
 * Atlas 0.6.0 — troca de perfil (entrar, sair, excluir conta).
 *
 * Cada perfil tem banco e pastas próprios e só um fica aberto por execução. Antes de qualquer
 * operação que mude o perfil, as anotações pendentes são gravadas no perfil atual; depois o Atlas
 * reinicia e abre o novo perfil (conexão, tarefas de PDF, caches e memória da IATLAS começam do zero).
 */
import { flushPendingSaves } from "@/lib/pendingSaves";
import { isTauri } from "@/lib/utils";

export class PendingSavesError extends Error {
  constructor(public readonly failed: { label: string; error: string }[]) {
    super(
      `Não foi possível gravar ${failed.length === 1 ? "uma anotação pendente" : `${failed.length} anotações pendentes`} ` +
        `(${failed.map((f) => f.label).join(", ")}). Nada foi alterado na conta; tente de novo.`,
    );
  }
}

/** Grava o que estiver pendente no perfil atual. Lança `PendingSavesError` se algo falhar. */
export async function savePendingBeforeSwitch(): Promise<void> {
  const r = await flushPendingSaves();
  if (!r.ok) throw new PendingSavesError(r.failed);
}

/** Reinicia o Atlas para abrir o perfil novo. */
export async function restartAtlas(): Promise<void> {
  if (!isTauri()) {
    window.location.reload();
    return;
  }
  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
}
