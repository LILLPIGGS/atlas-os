/** Grade 12 colunas para o painel — layout livre com compactação. */

export type GridRect = { x: number; y: number; w: number; h: number };

export const GRID_COLS = 12;
export const ROW_PX = 92;
export const GAP_PX = 14;

export function defaultSpan(size: string): { w: number; h: number } {
  switch (size) {
    case "sm":
      return { w: 3, h: 2 };
    case "lg":
      return { w: 6, h: 3 };
    case "xl":
      return { w: 12, h: 3 };
    default:
      return { w: 4, h: 3 };
  }
}

export function sizeFromSpan(w: number): string {
  if (w <= 3) return "sm";
  if (w >= 10) return "xl";
  if (w >= 6) return "lg";
  return "md";
}

export function clampRect(r: GridRect): GridRect {
  const w = Math.max(2, Math.min(GRID_COLS, Math.round(r.w)));
  const h = Math.max(2, Math.min(8, Math.round(r.h)));
  const x = Math.max(0, Math.min(GRID_COLS - w, Math.round(r.x)));
  const y = Math.max(0, Math.round(r.y));
  return { x, y, w, h };
}

export function collide(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function parseLayout(
  configJson: string | null | undefined,
  size: string,
  index: number,
): GridRect {
  try {
    const cfg = JSON.parse(configJson || "{}") as { layout?: GridRect };
    if (
      cfg.layout &&
      typeof cfg.layout.x === "number" &&
      typeof cfg.layout.y === "number" &&
      typeof cfg.layout.w === "number" &&
      typeof cfg.layout.h === "number"
    ) {
      return clampRect(cfg.layout);
    }
  } catch {
    /* ignore */
  }
  const { w, h } = defaultSpan(size);
  const perRow = Math.max(1, Math.floor(GRID_COLS / w));
  const col = (index % perRow) * w;
  const row = Math.floor(index / perRow) * h;
  return clampRect({ x: col, y: row, w, h });
}

export function writeLayout(configJson: string | null | undefined, layout: GridRect): string {
  let cfg: Record<string, unknown> = {};
  try {
    cfg = JSON.parse(configJson || "{}") as Record<string, unknown>;
  } catch {
    cfg = {};
  }
  cfg.layout = clampRect(layout);
  return JSON.stringify(cfg);
}

type Placed = { id: string; rect: GridRect };

/**
 * Empurra itens para baixo até não haver sobreposição com o retângulo âncora.
 * NÃO compacta gaps vazios — preserve espaços intencionais no layout.
 */
export function resolveOverlaps(items: Placed[], movingId: string): Placed[] {
  const next = items.map((i) => ({ id: i.id, rect: { ...i.rect } }));
  const moving = next.find((i) => i.id === movingId);
  if (!moving) return next;

  let guard = 0;
  let changed = true;
  while (changed && guard < 64) {
    changed = false;
    guard += 1;
    for (const item of next) {
      if (item.id === movingId) continue;
      if (collide(moving.rect, item.rect)) {
        item.rect.y = moving.rect.y + moving.rect.h;
        changed = true;
      }
    }
    // Também resolve colisões entre vizinhos após o empurrão
    for (let i = 0; i < next.length; i++) {
      for (let j = i + 1; j < next.length; j++) {
        const a = next[i];
        const b = next[j];
        if (a.id === movingId || b.id === movingId) continue;
        if (!collide(a.rect, b.rect)) continue;
        if (a.rect.y <= b.rect.y) b.rect.y = a.rect.y + a.rect.h;
        else a.rect.y = b.rect.y + b.rect.h;
        changed = true;
      }
    }
  }
  return next;
}

/**
 * Compacta para cima, preservando ordem visual (y, x).
 * Opcional — use só quando o usuário pedir “organizar” ou ao criar layouts sem posições.
 */
export function compactVertical(items: Placed[]): Placed[] {
  const sorted = [...items].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  const placed: Placed[] = [];
  for (const item of sorted) {
    let y = 0;
    let settled = false;
    while (!settled) {
      const candidate = clampRect({ ...item.rect, y });
      const hit = placed.some((p) => collide(candidate, p.rect));
      if (!hit) {
        placed.push({ id: item.id, rect: candidate });
        settled = true;
      } else {
        y += 1;
      }
    }
  }
  return placed;
}

export function gridHeight(items: Placed[]): number {
  return items.reduce((m, i) => Math.max(m, i.rect.y + i.rect.h), 0);
}

export function pixelToCell(
  clientX: number,
  clientY: number,
  gridEl: DOMRect,
  cols = GRID_COLS,
): { x: number; y: number } {
  const innerW = gridEl.width;
  const colW = (innerW - GAP_PX * (cols - 1)) / cols;
  const x = Math.round((clientX - gridEl.left) / (colW + GAP_PX));
  const y = Math.round((clientY - gridEl.top) / (ROW_PX + GAP_PX));
  return { x: Math.max(0, x), y: Math.max(0, y) };
}
