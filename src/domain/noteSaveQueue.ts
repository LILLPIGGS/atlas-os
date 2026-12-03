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
 */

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
  /** Cancela o agendamento (não descarta as edições nem o rascunho). */
  dispose(): void;
}

type Options = {
  contentId: string;
  initial: NoteFields;
  save: (contentId: string, fields: NoteFields) => Promise<unknown>;
  delayMs?: number;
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
  const now = opts.now ?? (() => new Date());
  let fields: NoteFields = { ...opts.initial };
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
    emit({ status: "saving" });
    try {
      await save(contentId, snapshot);
    } catch (e) {
      emit({ status: "error", error: message(e) });
      throw e;
    }
    savedRevision = Math.max(savedRevision, snapRevision);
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
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        // O erro já está no estado ("Não foi possível salvar"); o rascunho continua guardado.
        flush().catch(() => undefined);
      }, delay);
    },
    flush,
    current: () => ({ ...fields }),
    isDirty: () => savedRevision < revision,
    state: () => st,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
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
  const key = (id: string) => `atlas.noteDraft.${id}`;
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
