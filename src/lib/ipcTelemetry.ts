/**
 * Medição de chamadas IPC (0.5.3). Só registra NOME do comando, duração e se falhou —
 * nunca os argumentos nem o resultado (podem conter conteúdo acadêmico ou chaves).
 *
 * Sem ouvintes (Atlas Stable, onde a telemetria do Developer Center nem existe), a chamada
 * passa direto, sem nenhum custo.
 */
export type IpcEvent = {
  cmd: string;
  ms: number;
  ok: boolean;
  error?: string;
  startedAt: number;
};

type Listener = (e: IpcEvent) => void;

const listeners = new Set<Listener>();
const inFlight = new Map<number, { cmd: string; startedAt: number }>();
let seq = 0;

export function onIpc(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Operações IPC em andamento agora (para o Performance Monitor). */
export function ipcInFlight(): { cmd: string; startedAt: number }[] {
  return [...inFlight.values()];
}

export async function timedInvoke<T>(cmd: string, run: () => Promise<T>): Promise<T> {
  if (listeners.size === 0) return run();
  const id = ++seq;
  const startedAt = Date.now();
  const t0 = performance.now();
  inFlight.set(id, { cmd, startedAt });
  const emit = (ok: boolean, error?: string) => {
    inFlight.delete(id);
    const e: IpcEvent = { cmd, ms: performance.now() - t0, ok, error, startedAt };
    for (const l of listeners) {
      try {
        l(e);
      } catch {
        // telemetria nunca pode quebrar a chamada real
      }
    }
  };
  try {
    const result = await run();
    emit(true);
    return result;
  } catch (err) {
    emit(false, err instanceof Error ? err.message : String(err));
    throw err;
  }
}
