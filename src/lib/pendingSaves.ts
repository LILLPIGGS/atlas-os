/**
 * ATL-050 — registro global das gravações pendentes (anotações), usado ao fechar a janela.
 * Uma página registra sua fila; a entrada só sai do registro quando não há mais nada pendente,
 * mesmo que a página já tenha sido desmontada.
 */

type Entry = {
  label: string;
  flush: () => Promise<void>;
  isDirty: () => boolean;
  /** A página dona já saiu; a entrada pode sair do registro quando não houver nada pendente. */
  isDisposed?: () => boolean;
};

const entries = new Map<string, Entry>();

export function registerPendingSave(key: string, entry: Entry): () => void {
  for (const [k, e] of entries) if (e.isDisposed?.() && !e.isDirty()) entries.delete(k);
  entries.set(key, entry);
  return () => {
    if (entries.get(key) === entry) entries.delete(key);
  };
}

export function hasPendingSaves(): boolean {
  for (const e of entries.values()) if (e.isDirty()) return true;
  return false;
}

export type FlushAllResult = { ok: boolean; failed: { label: string; error: string }[] };

/** Grava tudo o que estiver pendente, com limite de tempo por tentativa. */
export async function flushPendingSaves(timeoutMs = 10_000): Promise<FlushAllResult> {
  const failed: FlushAllResult["failed"] = [];
  for (const [key, e] of [...entries]) {
    if (!e.isDirty()) {
      if (e.isDisposed?.()) entries.delete(key);
      continue;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        e.flush(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("tempo esgotado ao gravar")), timeoutMs);
        }),
      ]);
      if (!e.isDirty() && e.isDisposed?.()) entries.delete(key);
    } catch (err) {
      failed.push({ label: e.label, error: err instanceof Error ? err.message : String(err) });
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: failed.length === 0, failed };
}

/** Só para testes. */
export function resetPendingSavesForTests() {
  entries.clear();
}
