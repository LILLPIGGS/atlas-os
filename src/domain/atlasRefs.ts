/**
 * atlas-ai-v1 — referências locais e relações (0.5.2.6). Espelha a validação do host
 * (`src-tauri/src/commands/import_relations.rs`) para que o erro apareça já na prévia.
 *
 * Referências (`ref`) só existem dentro do JSON. Nunca são IDs do banco.
 */
import type { AtlasAiPayload } from "./atlasFormat";

export const RELATION_KINDS = ["related", "prerequisite", "practice", "review", "explains"] as const;
const MAX_REF_LEN = 64;
const MAX_MAP_NODES = 150;
const MAX_MAP_DEPTH = 5;

type Loose = Record<string, unknown>;

function contentsOf(v: Loose | undefined, path: string, out: [string, Loose][]) {
  const arr = v?.contents;
  if (Array.isArray(arr)) arr.forEach((c, i) => out.push([`${path}contents[${i}]`, c as Loose]));
}

function subjectContents(s: Loose, path: string, out: [string, Loose][]) {
  contentsOf(s, path, out);
  const units = s.units;
  if (Array.isArray(units)) units.forEach((u, i) => contentsOf(u as Loose, `${path}units[${i}].`, out));
}

/** Todos os conteúdos do pacote, com o caminho (para mensagens de erro). */
export function allContents(p: AtlasAiPayload): [string, Loose][] {
  const out: [string, Loose][] = [];
  (p.courses ?? []).forEach((c, ci) =>
    (c.subjects ?? []).forEach((s, si) => subjectContents(s as Loose, `courses[${ci}].subjects[${si}].`, out)),
  );
  (p.subjects ?? []).forEach((s, si) => subjectContents(s as Loose, `subjects[${si}].`, out));
  contentsOf(p as Loose, "", out);
  return out;
}

export function contentRefsOf(m: Loose): string[] {
  const out: string[] = [];
  if (typeof m.contentRef === "string") out.push(m.contentRef);
  if (Array.isArray(m.contentRefs)) {
    for (const r of m.contentRefs) if (typeof r === "string" && !out.includes(r)) out.push(r);
  }
  return out;
}

function countBranches(b: unknown, depth: number): number {
  if (b === undefined) return 0;
  if (!Array.isArray(b)) throw new Error("branches deve ser uma lista");
  if (depth > MAX_MAP_DEPTH) throw new Error(`profundidade máxima de ${MAX_MAP_DEPTH} níveis`);
  let n = 0;
  for (const x of b as Loose[]) {
    if (typeof x?.label !== "string" || !x.label.trim()) throw new Error('todo ramo precisa de "label"');
    n += 1 + countBranches(x.children, depth + 1);
  }
  return n;
}

const MATERIAL_KEYS = ["exercises", "flashcards", "mindMaps"] as const;

/** null = ok; senão, a mensagem (mesmas regras do host). */
export function validateAtlasRefs(p: AtlasAiPayload): string | null {
  const all = new Map<string, string>();
  const contentRefs = new Set<string>();
  const addRef = (raw: unknown, path: string): string => {
    if (typeof raw !== "string") throw new Error(`${path}: a referência local deve ser texto`);
    const r = raw.trim();
    if (!r || r.length > MAX_REF_LEN) {
      throw new Error(`${path}: referência local vazia ou longa demais (até ${MAX_REF_LEN} caracteres)`);
    }
    const prev = all.get(r);
    if (prev) throw new Error(`Referência local duplicada "${r}" em ${prev} e ${path}`);
    all.set(r, path);
    return r;
  };
  try {
    // 0.6.0: conteúdos existentes escolhidos na tela também são referências de conteúdo válidas.
    p.destination?.contents?.forEach((c, i) => contentRefs.add(addRef(c.ref, `destination.contents[${i}].ref`)));
    for (const [path, c] of allContents(p)) {
      if (c.ref !== undefined) contentRefs.add(addRef(c.ref, `${path}.ref`));
    }
    for (const key of MATERIAL_KEYS) {
      ((p as Loose)[key] as Loose[] | undefined)?.forEach((m, i) => {
        const path = `${key}[${i}]`;
        if (m.ref !== undefined) addRef(m.ref, `${path}.ref`);
        for (const r of contentRefsOf(m)) {
          if (!contentRefs.has(r)) {
            throw new Error(`${path}: contentRef "${r}" não corresponde a nenhum conteúdo deste JSON`);
          }
        }
      });
    }
    p.mindMaps?.forEach((m, i) => {
      let n: number;
      try {
        n = countBranches(m.branches, 1);
      } catch (e) {
        throw new Error(`mindMaps[${i}]: ${(e as Error).message}`);
      }
      if (n + 1 > MAX_MAP_NODES) throw new Error(`mindMaps[${i}]: mapa grande demais (máximo ${MAX_MAP_NODES} nós)`);
    });
    p.relations?.forEach((rel, i) => {
      const path = `relations[${i}]`;
      const from = rel.from.trim();
      const to = rel.to.trim();
      for (const r of [from, to]) {
        if (!all.has(r)) throw new Error(`${path}: referência "${r}" não existe neste JSON`);
      }
      if (from === to) throw new Error(`${path}: um material não pode ser relacionado a ele mesmo`);
      if (rel.relation && !(RELATION_KINDS as readonly string[]).includes(rel.relation)) {
        throw new Error(`${path}.relation: "${rel.relation}" não é suportado (use ${RELATION_KINDS.join(", ")})`);
      }
    });
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}

/**
 * Depois de desmarcar seções na prévia: remove `contentRef(s)` e relações que apontam para
 * materiais que não serão importados. Nunca redireciona uma referência para outro item.
 */
export function pruneDanglingRefs(p: AtlasAiPayload): AtlasAiPayload {
  const contentRefs = new Set(
    [...allContents(p).map(([, c]) => c.ref), ...(p.destination?.contents ?? []).map((c) => c.ref)]
      .filter((r): r is string => typeof r === "string")
      .map((r) => r.trim()),
  );
  const keep = (m: Loose): Loose => {
    const refs = contentRefsOf(m).filter((r) => contentRefs.has(r));
    const next: Loose = { ...m };
    delete next.contentRef;
    delete next.contentRefs;
    if (refs.length) next.contentRef = refs[0];
    if (refs.length > 1) next.contentRefs = refs;
    return next;
  };
  const out: AtlasAiPayload = { ...p };
  if (p.exercises) out.exercises = p.exercises.map((e) => keep(e as Loose)) as AtlasAiPayload["exercises"];
  if (p.flashcards) out.flashcards = p.flashcards.map((f) => keep(f as Loose)) as AtlasAiPayload["flashcards"];
  if (p.mindMaps) out.mindMaps = p.mindMaps.map((m) => keep(m as Loose)) as AtlasAiPayload["mindMaps"];
  const all = new Set<string>(contentRefs);
  for (const key of MATERIAL_KEYS) {
    ((out as Loose)[key] as Loose[] | undefined)?.forEach((m) => {
      if (typeof m.ref === "string") all.add(m.ref.trim());
    });
  }
  if (p.relations) {
    out.relations = p.relations.filter((r) => all.has(r.from.trim()) && all.has(r.to.trim()));
  }
  return out;
}
