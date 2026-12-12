/**
 * 0.6.0 — geração de exercícios a partir de vários conteúdos.
 *
 * Amplia o fluxo atlas-ai-v1 existente (Central de IA › "Somente exercícios"): o usuário escolhe um
 * conteúdo, vários ou todos os da disciplina/unidade; o prompt lista os conteúdos com referências
 * locais `sel-N` e o importador liga cada exercício aos conteúdos reais (`exercises.content_id` +
 * `material_links`), sem criar outro sistema de exercícios.
 */
import type { Content } from "@/types/models";

export type ContentSelectionMode = "single" | "multiple" | "all";
/** "total": a quantidade é da sessão inteira (padrão). "per_content": por conteúdo, só se escolhido. */
export type QuantityMode = "total" | "per_content";

export const SELECTION_MODE_LABELS: Record<ContentSelectionMode, string> = {
  single: "Conteúdo específico",
  multiple: "Selecionar múltiplos conteúdos",
  all: "Todos os conteúdos",
};

export const QUANTITY_MODE_LABELS: Record<QuantityMode, string> = {
  total: "Total da sessão",
  per_content: "Por conteúdo",
};

/** Prefixo das referências dos conteúdos selecionados no prompt e no JSON. */
export const SELECTION_REF_PREFIX = "sel-";
export const MAX_SELECTED_CONTENTS = 40;
export const MAX_EXERCISES = 200;

export interface SelectedContentRef {
  ref: string;
  contentId: string;
  title: string;
}

/**
 * Conteúdos visíveis na etapa de escolha: da unidade (se houver) ou da disciplina, na ordem do Atlas
 * (ordem das unidades, depois posição dentro da unidade; conteúdos sem unidade no fim).
 */
export function contentsInScope(contents: Content[], unitId?: string, unitOrder: string[] = []): Content[] {
  const unitRank = (c: Content) => {
    if (!c.unitId) return Number.MAX_SAFE_INTEGER;
    const i = unitOrder.indexOf(c.unitId);
    return i < 0 ? Number.MAX_SAFE_INTEGER - 1 : i;
  };
  return contents
    .filter((c) => !c.deletedAt && (!unitId || c.unitId === unitId))
    .slice()
    .sort(
      (a, b) =>
        unitRank(a) - unitRank(b) ||
        (a.position ?? 0) - (b.position ?? 0) ||
        a.title.localeCompare(b.title, "pt-BR"),
    );
}

/** IDs efetivamente selecionados, na ordem do escopo (nunca IDs fora do escopo). */
export function effectiveSelection(
  mode: ContentSelectionMode,
  scope: Content[],
  picked: string[],
  singleId?: string,
): string[] {
  if (mode === "all") return scope.map((c) => c.id);
  if (mode === "single") return singleId && scope.some((c) => c.id === singleId) ? [singleId] : [];
  const set = new Set(picked);
  return scope.filter((c) => set.has(c.id)).map((c) => c.id);
}

/**
 * CDX-016: o importador (esquema e Rust) aceita no máximo MAX_SELECTED_CONTENTS conteúdos por geração.
 * A tela avisa e bloqueia a cópia do prompt antes que a pessoa gere o material numa IA externa.
 */
export function selectionLimitMessage(count: number): string | null {
  if (count <= MAX_SELECTED_CONTENTS) return null;
  return `São ${count} conteúdos selecionados; o limite por geração é ${MAX_SELECTED_CONTENTS}. Escolha uma unidade ou selecione até ${MAX_SELECTED_CONTENTS} conteúdos e gere em partes.`;
}

export function toggleSelection(picked: string[], id: string): string[] {
  return picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
}

/** Referências estáveis `sel-1…sel-N` na ordem da seleção. */
export function selectionRefs(selectedIds: string[], scope: Content[]): SelectedContentRef[] {
  const byId = new Map(scope.map((c) => [c.id, c]));
  return selectedIds
    .filter((id) => byId.has(id))
    .map((id, i) => ({ ref: `${SELECTION_REF_PREFIX}${i + 1}`, contentId: id, title: byId.get(id)!.title }));
}

/** Quantidade pedida na tela → inteiro positivo (padrão 8, máximo MAX_EXERCISES). */
export function parseQuantity(raw: string | number | undefined, fallback = 8): number {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? "").trim(), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), MAX_EXERCISES);
}

/**
 * Distribuição equilibrada da quantidade entre os conteúdos.
 * - "total": a soma é exatamente `quantity`; diferença máxima de 1 entre conteúdos; o resto vai para os
 *   primeiros. Com menos exercícios que conteúdos, os primeiros recebem 1 e os demais 0 (a tela avisa).
 * - "per_content": cada conteúdo recebe `quantity` (soma = quantity × n, limitada a MAX_EXERCISES).
 */
export function distributeExercises(quantity: number, refs: SelectedContentRef[], mode: QuantityMode): Map<string, number> {
  const out = new Map<string, number>();
  const n = refs.length;
  if (!n || quantity < 1) return out;
  if (mode === "per_content") {
    const each = Math.max(1, Math.min(quantity, Math.floor(MAX_EXERCISES / n)));
    refs.forEach((r) => out.set(r.ref, each));
    return out;
  }
  const total = Math.min(quantity, MAX_EXERCISES);
  const base = Math.floor(total / n);
  const rest = total % n;
  refs.forEach((r, i) => out.set(r.ref, base + (i < rest ? 1 : 0)));
  return out;
}

export function totalOf(distribution: Map<string, number>): number {
  let sum = 0;
  distribution.forEach((v) => (sum += v));
  return sum;
}

function excerpt(text: string | null | undefined, max: number): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max).trimEnd()}…`;
}

/** Trecho de referência de um conteúdo para o prompt (resumo > anotações > fórmulas). */
export function referenceExcerpt(c: Content | undefined, max = 500): string {
  if (!c) return "";
  return excerpt(c.summaryMd || c.notesMd || c.formulasMd || c.examplesMd || c.description, max);
}

/**
 * Bloco do prompt para vários conteúdos (ou um só, com o mesmo formato). Usa só referências locais;
 * os IDs reais ficam com o Atlas (destination.contents), nunca com a IA.
 */
export function describeMultiContentRequest(opts: {
  refs: SelectedContentRef[];
  scope: Content[];
  quantity: number;
  quantityMode: QuantityMode;
  difficulty?: string;
  material: "exercises" | "flashcards";
  referenceBudget?: number;
}): string {
  const { refs, scope, quantity, quantityMode } = opts;
  if (!refs.length) return "";
  const byId = new Map(scope.map((c) => [c.id, c]));
  const dist = distributeExercises(quantity, refs, quantityMode);
  const total = totalOf(dist);
  const noun = opts.material === "exercises" ? "exercícios" : "flashcards";
  // Orçamento total de texto de referência, dividido entre os conteúdos.
  const per = Math.max(120, Math.floor((opts.referenceBudget ?? 6000) / refs.length));
  const lines = refs.map((r) => {
    const ref = referenceExcerpt(byId.get(r.contentId), per);
    return `- ${r.ref} — "${r.title}" → ${dist.get(r.ref) ?? 0} ${noun}${ref ? `\n  Referência do material: ${ref}` : ""}`;
  });
  const rules = [
    `CONTEÚDOS SELECIONADOS (${refs.length}) — já existem no Atlas; NÃO os recrie em "contents":`,
    ...lines,
    "",
    quantityMode === "total"
      ? `Quantidade: ${total} ${noun} NO TOTAL desta sessão (não por conteúdo), distribuídos como acima.`
      : `Quantidade: ${dist.get(refs[0].ref) ?? quantity} ${noun} POR CONTEÚDO (total ${total}), como escolhido pelo usuário.`,
    opts.difficulty ? `Dificuldade pedida: ${opts.difficulty}. Respeite-a em todos os ${noun}.` : "",
    `Distribua de forma equilibrada: não concentre ${noun} num só assunto.`,
    `Cada item DEVE indicar os conteúdos que aborda: "contentRef": "<sel-N principal>" e, se relacionar mais de um conteúdo, "contentRefs": ["sel-N", "sel-M"].`,
    refs.length > 1
      ? `Você pode criar alguns ${noun} que relacionem conteúdos diferentes (liste todos em contentRefs); eles contam para a cota do conteúdo principal.`
      : "",
    `Use SOMENTE as referências listadas (${refs.map((r) => r.ref).join(", ")}). Não use contentId nem invente outras referências.`,
    "Use as referências do material acima como base; não contradiga o que o estudante já tem anotado.",
  ];
  return rules.filter((l) => l !== "").join("\n");
}

/**
 * Antes de validar a resposta colada: grava em `destination.contents` a seleção atual da tela
 * (com os IDs reais). Se a IA ecoou uma seleção diferente (a pessoa mudou os conteúdos depois de
 * copiar o prompt), recusa — senão `sel-1` poderia apontar para outro conteúdo.
 */
export function applySelectionToRaw(
  raw: unknown,
  refs: SelectedContentRef[],
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: true, value: raw };
  const obj = raw as Record<string, unknown>;
  const dest = (obj.destination && typeof obj.destination === "object" ? obj.destination : {}) as Record<string, unknown>;
  const echoed = Array.isArray(dest.contents) ? (dest.contents as Array<Record<string, unknown>>) : [];
  if (echoed.length) {
    const current = new Map(refs.map((r) => [r.ref, r.title.trim().toLowerCase()]));
    const mismatch = echoed.some((e) => {
      const ref = typeof e.ref === "string" ? e.ref.trim() : "";
      const title = typeof e.title === "string" ? e.title.trim().toLowerCase() : null;
      return !current.has(ref) || (title !== null && title !== current.get(ref));
    });
    if (mismatch || echoed.length !== refs.length) {
      return {
        ok: false,
        error: "Os conteúdos selecionados mudaram depois que o prompt foi copiado. Refaça a mesma seleção ou gere o prompt de novo.",
      };
    }
  }
  if (!refs.length) {
    if (!echoed.length) return { ok: true, value: raw };
    const rest = { ...dest };
    delete rest.contents;
    return { ok: true, value: { ...obj, destination: rest } };
  }
  return {
    ok: true,
    value: { ...obj, destination: { ...dest, contents: refs.map((r) => ({ ref: r.ref, contentId: r.contentId, title: r.title })) } },
  };
}
