/**
 * Atlas 0.6.0 — Mini Atlas: estado da janela e das abas (funções puras + persistência por perfil).
 *
 * O estado guardado é só de interface (posição, tamanho, abas, último caminho de cada aba). Os dados
 * acadêmicos nunca ficam aqui: eles vêm sempre do mesmo `api` do Atlas principal.
 */
import { profileKey } from "@/lib/profileStorage";

export type MiniTabKind = "notes" | "ai" | "tools" | "formulas" | "library" | "search" | "exercises";

export type MiniTab = {
  id: string;
  kind: MiniTabKind;
  /** Caminho atual dentro da aba (navegação própria, independente do Atlas principal). */
  path: string;
};

export type Rect = { x: number; y: number; w: number; h: number };
export type Dock = "left" | "right" | null;
export type Viewport = { w: number; h: number };

export type MiniAtlasState = {
  /** A janela existe (aberta, oculta ou minimizada). Fechar = false. */
  open: boolean;
  /** Oculta/minimizada: continua montada, nada se perde. */
  minimized: boolean;
  maximized: boolean;
  dock: Dock;
  rect: Rect;
  tabs: MiniTab[];
  activeTab: string | null;
};

export const MIN_W = 360;
export const MIN_H = 320;
/** Quanto da barra de título precisa continuar visível. */
export const KEEP_VISIBLE = 120;
export const TITLE_H = 40;
export const MAX_TABS = 8;
/** Abas montadas ao mesmo tempo (a ativa e as últimas usadas); as demais guardam só o caminho. */
export const KEEP_MOUNTED = 3;

export const TAB_DEFAULTS: Record<MiniTabKind, { path: string; label: string }> = {
  notes: { path: "/", label: "Anotações" },
  ai: { path: "/ai", label: "Central de IA" },
  tools: { path: "/tools/calculator", label: "Ferramentas" },
  formulas: { path: "/formulas", label: "Fórmulas" },
  library: { path: "/library", label: "Biblioteca" },
  search: { path: "/search", label: "Pesquisa" },
  exercises: { path: "/study/exercises", label: "Exercícios" },
};

export const TAB_KINDS = Object.keys(TAB_DEFAULTS) as MiniTabKind[];

export function defaultState(vp: Viewport): MiniAtlasState {
  const w = Math.min(460, Math.max(MIN_W, vp.w - 40));
  const h = Math.min(620, Math.max(MIN_H, vp.h - 120));
  return {
    open: false,
    minimized: false,
    maximized: false,
    dock: null,
    rect: clampRect({ x: vp.w - w - 24, y: 72, w, h }, vp),
    tabs: [],
    activeTab: null,
  };
}

/** Mantém a janela utilizável: tamanho mínimo, nunca maior que a tela, barra de título alcançável. */
export function clampRect(r: Rect, vp: Viewport): Rect {
  const w = Math.max(Math.min(r.w, vp.w), Math.min(MIN_W, vp.w));
  const h = Math.max(Math.min(r.h, vp.h), Math.min(MIN_H, vp.h));
  const keep = Math.min(KEEP_VISIBLE, w);
  const x = Math.min(Math.max(r.x, keep - w), vp.w - keep);
  const y = Math.min(Math.max(r.y, 0), Math.max(0, vp.h - TITLE_H));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Novo retângulo ao arrastar uma borda/canto por (dx, dy), respeitando o mínimo. */
export function resizeRect(start: Rect, edge: Edge, dx: number, dy: number, vp: Viewport): Rect {
  let { x, y, w, h } = start;
  if (edge.includes("e")) w = start.w + dx;
  if (edge.includes("s")) h = start.h + dy;
  if (edge.includes("w")) {
    w = start.w - dx;
    if (w < MIN_W) w = MIN_W;
    x = start.x + (start.w - w);
  }
  if (edge.includes("n")) {
    h = start.h - dy;
    if (h < MIN_H) h = MIN_H;
    y = start.y + (start.h - h);
  }
  w = Math.max(w, MIN_W);
  h = Math.max(h, MIN_H);
  return clampRect({ x, y, w, h }, vp);
}

export function moveRect(start: Rect, dx: number, dy: number, vp: Viewport): Rect {
  return clampRect({ ...start, x: start.x + dx, y: start.y + dy }, vp);
}

let seq = 0;
export function newTabId(kind: MiniTabKind): string {
  seq += 1;
  return `${kind}-${Date.now().toString(36)}-${seq}`;
}

function safePath(p: unknown, fallback: string): string {
  return typeof p === "string" && p.startsWith("/") && !p.startsWith("//") && p.length < 600 ? p : fallback;
}

/** Abre (ou ativa) a aba do tipo; com `path`, navega até ele. */
export function openTab(s: MiniAtlasState, kind: MiniTabKind, path?: string): MiniAtlasState {
  const existing = s.tabs.find((t) => t.kind === kind);
  if (existing) {
    const tabs = path ? s.tabs.map((t) => (t.id === existing.id ? { ...t, path } : t)) : s.tabs;
    return { ...s, open: true, minimized: false, tabs, activeTab: existing.id };
  }
  const tab: MiniTab = { id: newTabId(kind), kind, path: path ?? TAB_DEFAULTS[kind].path };
  let tabs = [...s.tabs, tab];
  // Limite de abas: sai a mais antiga que não é a ativa (os dados já estão gravados; a aba só guarda o caminho).
  while (tabs.length > MAX_TABS) {
    const drop = tabs.find((t) => t.id !== s.activeTab && t.id !== tab.id) ?? tabs[0];
    tabs = tabs.filter((t) => t.id !== drop.id);
  }
  return { ...s, open: true, minimized: false, tabs, activeTab: tab.id };
}

export function closeTab(s: MiniAtlasState, id: string): MiniAtlasState {
  const idx = s.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return s;
  const tabs = s.tabs.filter((t) => t.id !== id);
  let activeTab = s.activeTab;
  if (activeTab === id) activeTab = tabs[Math.min(idx, tabs.length - 1)]?.id ?? null;
  return { ...s, tabs, activeTab };
}

export function setTabPath(s: MiniAtlasState, id: string, path: string): MiniAtlasState {
  const tab = s.tabs.find((t) => t.id === id);
  if (!tab || tab.path === path) return s;
  return { ...s, tabs: s.tabs.map((t) => (t.id === id ? { ...t, path } : t)) };
}

/** Atalho/botão global: fechado → abre; visível → oculta; oculto → mostra. Nada é descartado. */
export function toggle(s: MiniAtlasState): MiniAtlasState {
  if (!s.open) return withDefaultTab({ ...s, open: true, minimized: false });
  return { ...s, minimized: !s.minimized };
}

export function withDefaultTab(s: MiniAtlasState): MiniAtlasState {
  if (s.tabs.length > 0) return s.activeTab ? s : { ...s, activeTab: s.tabs[0].id };
  return openTab(s, "notes");
}

/** Espaço reservado na lateral quando fixada (o Atlas principal encolhe, não fica coberto). */
export function dockInset(s: MiniAtlasState): { left: number; right: number } {
  if (!s.open || s.minimized || s.maximized || !s.dock) return { left: 0, right: 0 };
  return s.dock === "left" ? { left: s.rect.w, right: 0 } : { left: 0, right: s.rect.w };
}

// ----------------------------------------------------------------------------- persistência

const STORAGE_KEY = "atlas.miniAtlas.v1";

/** Chave no espaço de nomes do perfil ativo (modo local ou conta): nunca se mistura entre contas. */
export function storageKey(): string {
  return profileKey(STORAGE_KEY);
}

export function serialize(s: MiniAtlasState): string {
  return JSON.stringify({
    v: 1,
    open: s.open,
    minimized: s.minimized,
    maximized: s.maximized,
    dock: s.dock,
    rect: s.rect,
    tabs: s.tabs.map((t) => ({ id: t.id, kind: t.kind, path: t.path })),
    activeTab: s.activeTab,
  });
}

/** Lê com validação: qualquer coisa estranha volta ao padrão (o arquivo pode estar corrompido). */
export function deserialize(raw: string | null, vp: Viewport): MiniAtlasState {
  const base = defaultState(vp);
  if (!raw) return base;
  try {
    const d = JSON.parse(raw) as Partial<MiniAtlasState> & { v?: number };
    if (!d || d.v !== 1) return base;
    const r = d.rect;
    const rect =
      r && [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n))
        ? clampRect(r, vp)
        : base.rect;
    const tabs: MiniTab[] = Array.isArray(d.tabs)
      ? d.tabs
          .filter((t): t is MiniTab => !!t && typeof t.id === "string" && TAB_KINDS.includes(t.kind as MiniTabKind))
          .slice(0, MAX_TABS)
          .map((t) => ({ id: t.id, kind: t.kind, path: safePath(t.path, TAB_DEFAULTS[t.kind].path) }))
      : [];
    const activeTab = tabs.some((t) => t.id === d.activeTab) ? (d.activeTab as string) : tabs[0]?.id ?? null;
    return {
      open: d.open === true,
      minimized: d.minimized === true,
      maximized: d.maximized === true,
      dock: d.dock === "left" || d.dock === "right" ? d.dock : null,
      rect,
      tabs,
      activeTab,
    };
  } catch {
    return base;
  }
}

export function loadState(vp: Viewport, storage: Pick<Storage, "getItem"> | null = safeStorage()): MiniAtlasState {
  try {
    return deserialize(storage?.getItem(storageKey()) ?? null, vp);
  } catch {
    return defaultState(vp);
  }
}

export function saveState(s: MiniAtlasState, storage: Pick<Storage, "setItem"> | null = safeStorage()): void {
  try {
    storage?.setItem(storageKey(), serialize(s));
  } catch {
    /* sem armazenamento: as preferências valem só nesta execução */
  }
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Ordem de uso recente: as primeiras `KEEP_MOUNTED` ficam montadas. */
export function touchRecent(recent: string[], id: string | null): string[] {
  if (!id) return recent;
  return [id, ...recent.filter((x) => x !== id)].slice(0, MAX_TABS);
}
