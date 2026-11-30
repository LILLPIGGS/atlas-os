import { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import {
  GAP_PX,
  GRID_COLS,
  ROW_PX,
  clampRect,
  compactVertical,
  gridHeight,
  parseLayout,
  resolveOverlaps,
  sizeFromSpan,
  writeLayout,
  type GridRect,
} from "@/domain/widgetLayout";
import type { DashboardItem } from "@/types/v2";
import { cn } from "@/lib/utils";

type DragMode = "move" | "resize" | null;

export function WidgetGrid({
  items,
  editing,
  renderTitle,
  renderBody,
  renderEditActions,
  onLayoutChange,
}: {
  items: DashboardItem[];
  editing: boolean;
  renderTitle: (item: DashboardItem) => string;
  renderBody: (item: DashboardItem) => React.ReactNode;
  renderEditActions?: (item: DashboardItem) => React.ReactNode;
  onLayoutChange: (next: DashboardItem[]) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<Record<string, GridRect>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [mode, setMode] = useState<DragMode>(null);
  const [preview, setPreview] = useState<GridRect | null>(null);
  const origin = useRef<{ rect: GridRect; startX: number; startY: number } | null>(null);

  const layoutKey = items.map((i) => `${i.id}:${i.size}:${i.position}:${i.configJson ?? ""}`).join("|");

  useEffect(() => {
    const map: Record<string, GridRect> = {};
    let anyPersisted = false;
    items.forEach((item, index) => {
      try {
        const cfg = JSON.parse(item.configJson || "{}") as { layout?: GridRect };
        if (cfg.layout && typeof cfg.layout.x === "number" && typeof cfg.layout.y === "number") {
          anyPersisted = true;
        }
      } catch {
        /* ignore */
      }
      map[item.id] = parseLayout(item.configJson, item.size, index);
    });
    // Só compacta na carga inicial se ainda não há posições persistidas.
    // Com layout salvo, apenas resolve sobreposições sem colapsar gaps vazios.
    const placedList = Object.entries(map).map(([id, rect]) => ({ id, rect }));
    const adjusted = anyPersisted
      ? (() => {
          // Empurra overlaps sem compactar: usa o primeiro item como âncora iterativa
          let current = placedList;
          for (const item of placedList) {
            current = resolveOverlaps(current, item.id);
          }
          return current;
        })()
      : compactVertical(placedList);
    const next: Record<string, GridRect> = {};
    for (const p of adjusted) next[p.id] = p.rect;
    setRects(Object.keys(next).length ? next : map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  const placed = useMemo(
    () =>
      items.map((i) => ({
        id: i.id,
        rect: rects[i.id] ?? parseLayout(i.configJson, i.size, 0),
      })),
    [items, rects],
  );

  const rows = Math.max(4, gridHeight(placed) + (editing ? 2 : 1));

  const commit = (nextRects: Record<string, GridRect>) => {
    setRects(nextRects);
    const nextItems = items.map((item, index) => {
      const rect = nextRects[item.id];
      if (!rect) return { ...item, position: index };
      return {
        ...item,
        position: index,
        size: sizeFromSpan(rect.w),
        configJson: writeLayout(item.configJson, rect),
      };
    });
    // Ordena por posição visual (y, x) para position estável
    nextItems.sort((a, b) => {
      const ra = nextRects[a.id];
      const rb = nextRects[b.id];
      if (!ra || !rb) return 0;
      return ra.y - rb.y || ra.x - rb.x;
    });
    onLayoutChange(nextItems.map((item, position) => ({ ...item, position })));
  };

  const cellFromPointer = (clientX: number, clientY: number) => {
    const el = gridRef.current;
    if (!el) return { x: 0, y: 0 };
    const box = el.getBoundingClientRect();
    const colW = (box.width - GAP_PX * (GRID_COLS - 1)) / GRID_COLS;
    const x = Math.floor((clientX - box.left) / (colW + GAP_PX));
    const y = Math.floor((clientY - box.top) / (ROW_PX + GAP_PX));
    return { x: Math.max(0, Math.min(GRID_COLS - 1, x)), y: Math.max(0, y) };
  };

  const onPointerDownMove = (e: React.PointerEvent, id: string) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rect = rects[id];
    if (!rect) return;
    origin.current = { rect: { ...rect }, startX: e.clientX, startY: e.clientY };
    setDragId(id);
    setMode("move");
    setPreview(rect);
  };

  const onPointerDownResize = (e: React.PointerEvent, id: string) => {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rect = rects[id];
    if (!rect) return;
    origin.current = { rect: { ...rect }, startX: e.clientX, startY: e.clientY };
    setDragId(id);
    setMode("resize");
    setPreview(rect);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId || !mode || !origin.current) return;
    let next: GridRect;
    if (mode === "move") {
      const cell = cellFromPointer(e.clientX, e.clientY);
      next = clampRect({ ...origin.current.rect, x: cell.x, y: cell.y });
    } else {
      const el = gridRef.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      const colW = (box.width - GAP_PX * (GRID_COLS - 1)) / GRID_COLS;
      const dw = Math.round((e.clientX - origin.current.startX) / (colW + GAP_PX));
      const dh = Math.round((e.clientY - origin.current.startY) / (ROW_PX + GAP_PX));
      next = clampRect({
        ...origin.current.rect,
        w: origin.current.rect.w + dw,
        h: origin.current.rect.h + dh,
      });
    }
    setPreview(next);
    const draft = { ...rects, [dragId]: next };
    const resolved = resolveOverlaps(
      Object.entries(draft).map(([id, rect]) => ({ id, rect })),
      dragId,
    );
    const live: Record<string, GridRect> = {};
    for (const r of resolved) live[r.id] = r.rect;
    setRects(live);
  };

  const finishDrag = () => {
    if (!dragId || !preview) {
      setDragId(null);
      setMode(null);
      setPreview(null);
      origin.current = null;
      return;
    }
    const draft = { ...rects, [dragId]: preview };
    const resolved = resolveOverlaps(
      Object.entries(draft).map(([id, rect]) => ({ id, rect })),
      dragId,
    );
    const next: Record<string, GridRect> = {};
    for (const r of resolved) next[r.id] = r.rect;
    commit(next);
    setDragId(null);
    setMode(null);
    setPreview(null);
    origin.current = null;
  };

  return (
    <div
      ref={gridRef}
      data-tour="dashboard-grid"
      className={cn("relative w-full", editing && "select-none")}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`,
        gridAutoRows: `${ROW_PX}px`,
        gap: GAP_PX,
        gridAutoFlow: "dense",
        minHeight: rows * (ROW_PX + GAP_PX),
      }}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      {editing &&
        Array.from({ length: GRID_COLS * Math.min(rows, 6) }).map((_, i) => (
          <div
            key={`guide-${i}`}
            className="pointer-events-none rounded-md border border-dashed border-[var(--color-border-subtle)] opacity-35"
            style={{
              gridColumn: `${(i % GRID_COLS) + 1} / span 1`,
              gridRow: `${Math.floor(i / GRID_COLS) + 1} / span 1`,
            }}
            aria-hidden
          />
        ))}

      {preview && dragId && (
        <div
          className="pointer-events-none z-20 rounded-xl border-2 border-[var(--color-accent)] bg-[var(--color-accent)]/15"
          style={{
            gridColumn: `${preview.x + 1} / span ${preview.w}`,
            gridRow: `${preview.y + 1} / span ${preview.h}`,
          }}
        />
      )}

      {items.map((item) => {
        const rect = rects[item.id] ?? parseLayout(item.configJson, item.size, 0);
        const dragging = dragId === item.id;
        return (
          <section
            key={item.id}
            className={cn(
              "relative z-10 flex min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 transition-[box-shadow,opacity] duration-150",
              dragging && "z-30 opacity-90 shadow-lg ring-1 ring-[var(--color-accent)]",
              editing && "hover:border-[var(--color-border)]",
            )}
            style={{
              gridColumn: `${rect.x + 1} / span ${rect.w}`,
              gridRow: `${rect.y + 1} / span ${rect.h}`,
            }}
          >
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {editing && (
                  <button
                    type="button"
                    className="cursor-grab touch-none rounded p-0.5 text-[var(--color-text-faint)] active:cursor-grabbing"
                    aria-label="Arrastar widget"
                    onPointerDown={(e) => onPointerDownMove(e, item.id)}
                  >
                    <GripVertical size={14} />
                  </button>
                )}
                <h2 className="truncate text-sm font-semibold text-[var(--color-text)]">
                  {renderTitle(item)}
                </h2>
              </div>
              {editing && renderEditActions?.(item)}
            </div>
            <div className="min-h-0 flex-1 overflow-auto">{renderBody(item)}</div>
            {editing && (
              <button
                type="button"
                aria-label="Redimensionar widget"
                className="absolute bottom-1.5 right-1.5 h-3.5 w-3.5 cursor-se-resize rounded-sm border border-[var(--color-border)] bg-[var(--color-bg-soft)]"
                onPointerDown={(e) => onPointerDownResize(e, item.id)}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
