/**
 * Atlas 0.6.0 — Mini Atlas: barramento interno de mudanças de dados.
 *
 * O Atlas principal e o Mini Atlas vivem na mesma árvore React e usam o mesmo `api` (a mesma fonte
 * de verdade). Toda mutação confirmada pelo host (a promessa resolveu) é anunciada aqui; as telas
 * que mostram aquele tipo de dado recarregam sozinhas, sem polling e sem recarregar a página.
 *
 * - Só depois da confirmação: uma gravação que falhou não é anunciada.
 * - Coalescência: várias mutações seguidas geram uma única recarga por assinante (`delayMs`).
 * - Totalmente local/offline: não tem relação com a sincronização em nuvem (planejada para 0.6.1).
 */
import { useEffect, useRef } from "react";

export type DataChange = { method: string; at: number };
type Listener = (change: DataChange) => void;

const listeners = new Set<Listener>();

/** Prefixos de métodos do `api` que alteram dados. Leituras (`get`, `list`, `search`…) nunca anunciam. */
export const MUTATION_RE =
  /^(create|update|delete|archive|unarchive|restore|save|set|add|remove|move|reorder|import|record|submit|mark|toggle|link|unlink|duplicate|empty|purge|rename|finish|start|complete|apply|answer|review|upsert|attach|detach|clear|generate|resolve|reopen|schedule|cancel|rate|edit|merge|convert|promote|attempt|register|seed|reset|rollback|undo|pin|unpin|hide|unhide|reprocess|process|reindex|index|rebuild|ensure)/;

export function isMutation(method: string): boolean {
  return MUTATION_RE.test(method);
}

export function emitDataChange(method: string): void {
  const change = { method, at: Date.now() };
  for (const l of [...listeners]) {
    try {
      l(change);
    } catch {
      /* um assinante com erro não impede os outros */
    }
  }
}

export function onDataChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Quantos assinantes estão ativos (diagnóstico e testes de vazamento). */
export function dataChangeListenerCount(): number {
  return listeners.size;
}

/**
 * Envolve um objeto de serviço: cada método de mutação anuncia a mudança quando a promessa
 * resolve. Métodos síncronos e leituras passam intactos.
 */
export function withDataEvents<T extends object>(service: T): T {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(service)) {
    if (typeof value !== "function" || !isMutation(name)) {
      out[name] = value;
      continue;
    }
    const fn = value as (...args: unknown[]) => unknown;
    out[name] = (...args: unknown[]) => {
      const result = fn.apply(service, args);
      if (result && typeof (result as Promise<unknown>).then === "function") {
        return (result as Promise<unknown>).then((v) => {
          emitDataChange(name);
          return v;
        });
      }
      emitDataChange(name);
      return result;
    };
  }
  return out as T;
}

export type DataFilter = RegExp | ((method: string) => boolean);

function matches(filter: DataFilter, method: string): boolean {
  return typeof filter === "function" ? filter(method) : filter.test(method);
}

/**
 * Chama `onChange` (uma vez, após `delayMs`) quando houver mutações que passem no filtro.
 * O callback mais recente é sempre o usado; o listener sai ao desmontar.
 */
export function useDataChanged(filter: DataFilter, onChange: () => void, delayMs = 150): void {
  const cb = useRef(onChange);
  cb.current = onChange;
  const f = useRef(filter);
  f.current = filter;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onDataChange((c) => {
      if (!matches(f.current, c.method)) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        cb.current();
      }, delayMs);
    });
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, [delayMs]);
}

/** Filtros prontos por área (nomes dos métodos do `api`). */
export const DATA = {
  /** Estrutura acadêmica (cursos, disciplinas, unidades, conteúdos). O texto das anotações não
   *  recarrega listas — cada gravação automática dispararia consultas à toa. */
  academic: (m: string) => m !== "saveContentNotes" && /(Course|Semester|Subject|Unit|Content|Trash|restore|Integrity|Order|Import|Atlas)/.test(m),
  academicOrStats: (m: string) =>
    m !== "saveContentNotes" &&
    /(Course|Semester|Subject|Unit|Content|Trash|restore|Import|Atlas|Exercise|Attempt|Simulado|Flashcard|Review|Session|Mastery|Goal|Task|Grade|Assessment|Doubt)/.test(m),
  /** Mudanças de um conteúdo além do texto das anotações (título, domínio, unidade…). */
  contentMeta: (m: string) => m !== "saveContentNotes" && /(Content|Unit|Subject|Course|Doubt|Material|MindMap|Trash|restore|Import|Atlas|Link)/.test(m),
  exercises: (m: string) => m !== "saveContentNotes" && /(Exercise|Attempt|Simulado|Content|Subject|Unit|Trash|restore|Import|Atlas)/.test(m),
  library: /(Library|Document|Material|Trash|restore)/,
  stats: (m: string) => m !== "saveContentNotes" && /(Exercise|Attempt|Simulado|Flashcard|Review|Session|Mastery|Content|Goal|Task|Grade|Assessment)/.test(m),
  any: /./,
} as const;
