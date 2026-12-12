/**
 * ATL-050 — fila de gravação das anotações de um conteúdo.
 *
 * Garantias:
 * - **Uma gravação por vez.** Nunca há duas escritas do mesmo conteúdo em paralelo; cada escrita leva o
 *   retrato mais recente, então uma gravação antiga não sobrescreve uma edição mais nova.
 * - **Revisões.** Cada edição incrementa `revision`; "Salvo" só aparece quando a revisão confirmada pelo
 *   host é a última.
 * - **Conteúdo fixo.** A fila nasce ligada a um `contentId` e só grava nele.
 * - **Rascunho local.** Cada edição é copiada para `drafts` antes da gravação e só é apagada depois da
 *   confirmação. Se a gravação falhar ou o app for encerrado no meio, o texto pode ser recuperado.
 * - **Sem rejeição perdida.** A gravação agendada (debounce) trata o erro; `flush()` rejeita para quem
 *   precisa saber (navegação, fechamento).
 * - **0.6.0 (Mini Atlas): vários editores, uma fila.** O Atlas principal e o Mini Atlas compartilham a
 *   mesma fila do conteúdo (`attachNoteSave`); `subscribeFields` avisa cada editor das edições do outro.
 * - **Alteração externa.** `rebase` aplica o texto gravado por outro caminho (importação, restauração)
 *   quando não há edição pendente; com edição pendente, devolve `"conflict"` e NADA é descartado — a
 *   versão local continua e quem chamou guarda a outra para o usuário decidir.
 * - **Gravação periódica.** Digitando sem parar, a gravação acontece pelo menos a cada `maxWaitMs`.
 */
import { profileKey } from "@/lib/profileStorage";

export type NoteFields = {
  notesMd: string | null;
  summaryMd: string | null;
  formulasMd: string | null;
  examplesMd: string | null;
};

export const NOTE_FIELDS = ["notesMd", "summaryMd", "formulasMd", "examplesMd"] as const;

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error";

export type SaveState = {
  status: SaveStatus;
  /** Mensagem da última falha (status "error"). */
  error: string | null;
  /** Momento da última confirmação do host que deixou tudo salvo. */
  savedAt: Date | null;
  /** Há edições ainda não confirmadas pelo host. */
  dirty: boolean;
  /** A última edição pendente foi gravada no armazenamento de recuperação. */
  hasRecovery: boolean;
  /** 0.6.0: há uma versão gravada por fora esperando decisão (ver `conflict()`). */
  conflict?: boolean;
};

export type StoredDraft = {
  contentId: string;
  fields: NoteFields;
  /** ISO 8601 do momento da edição. */
  editedAt: string;
};

export interface NoteDraftStore {
  read(contentId: string): StoredDraft | null;
  write(draft: StoredDraft): void;
  clear(contentId: string): void;
}

export type RebaseResult = "same" | "updated" | "conflict";

export interface NoteSaveQueue {
  readonly contentId: string;
  /** Aplica uma edição (só os campos informados) e agenda a gravação. */
  update(patch: Partial<NoteFields>): void;
  /** Grava agora tudo o que estiver pendente. Rejeita se a gravação falhar. */
  flush(): Promise<void>;
  /** Campos atuais, incluindo edições ainda não gravadas. */
  current(): NoteFields;
  isDirty(): boolean;
  state(): SaveState;
  subscribe(listener: (state: SaveState) => void): () => void;
  /** Avisa quando o texto muda (edição de qualquer editor ligado à fila, ou `rebase`). */
  subscribeFields(listener: (fields: NoteFields) => void): () => void;
  /** Texto gravado por outro caminho: aplica se não houver edição pendente (ver o cabeçalho). */
  rebase(server: NoteFields): RebaseResult;
  /** Última versão confirmada pelo host (base das comparações de conflito). */
  base(): NoteFields;
  /** Versão gravada por fora que chegou com edição pendente (compartilhada por todos os editores). */
  conflict(): NoteFields | null;
  /** O usuário decidiu (juntar, usar a outra ou manter a sua): o aviso some em todos os editores. */
  resolveConflict(): void;
  /** Cancela o agendamento (não descarta as edições nem o rascunho). */
  dispose(): void;
}

type Options = {
  contentId: string;
  initial: NoteFields;
  save: (contentId: string, fields: NoteFields) => Promise<unknown>;
  delayMs?: number;
  /** Digitação contínua: grava pelo menos a cada `maxWaitMs` (padrão 5 s). */
  maxWaitMs?: number;
  drafts?: NoteDraftStore;
  now?: () => Date;
};

export function pickNoteFields(src: Partial<Record<keyof NoteFields, string | null | undefined>>): NoteFields {
  return {
    notesMd: src.notesMd ?? null,
    summaryMd: src.summaryMd ?? null,
    formulasMd: src.formulasMd ?? null,
    examplesMd: src.examplesMd ?? null,
  };
}

export function sameNoteFields(a: NoteFields, b: NoteFields): boolean {
  return NOTE_FIELDS.every((k) => (a[k] ?? "") === (b[k] ?? ""));
}

function message(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : String(e);
}

export function createNoteSaveQueue(opts: Options): NoteSaveQueue {
  const { contentId, save, drafts } = opts;
  const delay = opts.delayMs ?? 700;
  const maxWait = opts.maxWaitMs ?? 5000;
  const now = opts.now ?? (() => new Date());
  let fields: NoteFields = { ...opts.initial };
  let base: NoteFields = { ...opts.initial };
  let inflightSnapshot: NoteFields | null = null;
  let firstPendingAt: number | null = null;
  let conflictFields: NoteFields | null = null;
  const fieldListeners = new Set<(f: NoteFields) => void>();
  const emitFields = () => {
    const snap = { ...fields };
    for (const l of [...fieldListeners]) {
      try {
        l(snap);
      } catch {
        /* um editor com erro não impede os outros */
      }
    }
  };
  let revision = 0;
  let savedRevision = 0;
  let inflight: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let st: SaveState = { status: "idle", error: null, savedAt: null, dirty: false, hasRecovery: false };
  const listeners = new Set<(state: SaveState) => void>();

  const emit = (patch: Partial<SaveState>) => {
    st = { ...st, ...patch, dirty: savedRevision < revision };
    for (const listener of listeners) listener(st);
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const writeDraft = () => {
    try {
      if (!drafts) return false;
      drafts.write({ contentId, fields: { ...fields }, editedAt: now().toISOString() });
      return true;
    } catch {
      return false;
    }
  };

  const saveOnce = async () => {
    const snapRevision = revision;
    const snapshot = { ...fields };
    inflightSnapshot = snapshot;
    emit({ status: "saving" });
    try {
      await save(contentId, snapshot);
    } catch (e) {
      inflightSnapshot = null;
      emit({ status: "error", error: message(e) });
      throw e;
    }
    inflightSnapshot = null;
    base = snapshot;
    savedRevision = Math.max(savedRevision, snapRevision);
    if (savedRevision >= revision) firstPendingAt = null;
    if (savedRevision >= revision) {
      try {
        drafts?.clear(contentId);
      } catch {
        /* rascunho sobrando só gera uma oferta de recuperação idêntica, descartada ao abrir */
      }
      emit({ status: "saved", error: null, savedAt: now(), hasRecovery: false });
    } else {
      emit({ status: "saving", error: null });
    }
  };

  const flush = async (): Promise<void> => {
    clearTimer();
    for (;;) {
      if (inflight) {
        await inflight;
        continue;
      }
      if (savedRevision >= revision) return;
      inflight = saveOnce().finally(() => {
        inflight = null;
      });
    }
  };

  return {
    contentId,
    update(patch) {
      let changed = false;
      for (const k of NOTE_FIELDS) {
        if (k in patch && patch[k] !== fields[k]) {
          fields = { ...fields, [k]: patch[k] ?? null };
          changed = true;
        }
      }
      if (!changed) return;
      revision += 1;
      emit({ status: inflight ? "saving" : "pending", hasRecovery: writeDraft() });
      emitFields();
      clearTimer();
      const t = Date.now();
      if (firstPendingAt === null) firstPendingAt = t;
      // Digitação contínua: o debounce nunca passa do limite desde a primeira edição pendente.
      const wait = Math.max(0, Math.min(delay, firstPendingAt + maxWait - t));
      timer = setTimeout(() => {
        timer = null;
        firstPendingAt = null;
        // O erro já está no estado ("Não foi possível salvar"); o rascunho continua guardado.
        flush().catch(() => undefined);
      }, wait);
    },
    flush,
    current: () => ({ ...fields }),
    isDirty: () => savedRevision < revision,
    state: () => st,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    subscribeFields(listener) {
      fieldListeners.add(listener);
      return () => { fieldListeners.delete(listener); };
    },
    rebase(server) {
      // Eco da própria gravação (lida enquanto gravava, ou já confirmada): nada a fazer.
      if (sameNoteFields(server, base) || sameNoteFields(server, fields)) return "same";
      if (inflightSnapshot && sameNoteFields(server, inflightSnapshot)) return "same";
      const dirty = savedRevision < revision || inflight !== null;
      if (dirty) {
        // A versão local continua e será gravada; a outra fica guardada na fila até o usuário
        // decidir — todos os editores ligados a esta fila mostram o aviso (nada se perde).
        base = { ...server };
        conflictFields = { ...server };
        emit({ conflict: true });
        return "conflict";
      }
      fields = { ...server };
      base = { ...server };
      emitFields();
      return "updated";
    },
    base: () => ({ ...base }),
    conflict: () => (conflictFields ? { ...conflictFields } : null),
    resolveConflict() {
      if (!conflictFields) return;
      conflictFields = null;
      emit({ conflict: false });
    },
    dispose: clearTimer,
  };
}

/** Rascunhos no `localStorage` (por conteúdo). Melhor esforço: não sobrevive a todo encerramento abrupto. */
export function localDraftStore(storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null): NoteDraftStore {
  if (storage === undefined) {
    try {
      storage = globalThis.localStorage;
    } catch {
      storage = null;
    }
  }
  // 0.6.0: rascunhos separados por perfil (o modo local mantém a chave antiga).
  const key = (id: string) => profileKey(`atlas.noteDraft.${id}`);
  return {
    read(contentId) {
      try {
        const raw = storage?.getItem(key(contentId));
        if (!raw) return null;
        const d = JSON.parse(raw) as StoredDraft;
        if (!d || d.contentId !== contentId || !d.fields || typeof d.fields !== "object" ||
          NOTE_FIELDS.some((field) => d.fields[field] != null && typeof d.fields[field] !== "string")) return null;
        return { contentId, fields: pickNoteFields(d.fields), editedAt: String(d.editedAt ?? "") };
      } catch {
        return null;
      }
    },
    write(draft) {
      if (!storage) throw new Error("Armazenamento local indisponível");
      storage.setItem(key(draft.contentId), JSON.stringify(draft));
    },
    clear(contentId) {
      storage?.removeItem(key(contentId));
    },
  };
}
