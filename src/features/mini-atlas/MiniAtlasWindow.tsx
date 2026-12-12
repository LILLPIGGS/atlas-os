/**
 * Atlas 0.6.0 — janela interna do Mini Atlas: flutuante, móvel, redimensionável pelas 4 bordas e
 * 4 cantos, minimizável, maximizável, fixável à esquerda/direita. Não é modal: o Atlas principal
 * continua clicável e editável ao lado.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Calculator,
  Dumbbell,
  FileText,
  Library,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Sigma,
  SquareDashed,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMiniAtlas, SHORTCUT_LABEL } from "./MiniAtlasContext";
import { MiniTabView } from "./MiniTab";
import { MiniAtlasIcon } from "./MiniAtlasIcon";
import {
  KEEP_MOUNTED,
  MIN_W,
  TAB_DEFAULTS,
  TAB_KINDS,
  moveRect,
  resizeRect,
  type Edge,
  type MiniTabKind,
  type Rect,
} from "./miniAtlasState";

export const TAB_ICONS: Record<MiniTabKind, React.ComponentType<{ size?: number }>> = {
  notes: FileText,
  ai: Bot,
  tools: Calculator,
  formulas: Sigma,
  library: Library,
  search: Search,
  exercises: Dumbbell,
};

const EDGES: { edge: Edge; className: string; cursor: string }[] = [
  { edge: "n", className: "left-2 right-2 top-0 h-1.5", cursor: "ns-resize" },
  { edge: "s", className: "bottom-0 left-2 right-2 h-1.5", cursor: "ns-resize" },
  { edge: "w", className: "bottom-2 left-0 top-2 w-1.5", cursor: "ew-resize" },
  { edge: "e", className: "bottom-2 right-0 top-2 w-1.5", cursor: "ew-resize" },
  { edge: "nw", className: "left-0 top-0 h-3 w-3", cursor: "nwse-resize" },
  { edge: "ne", className: "right-0 top-0 h-3 w-3", cursor: "nesw-resize" },
  { edge: "sw", className: "bottom-0 left-0 h-3 w-3", cursor: "nesw-resize" },
  { edge: "se", className: "bottom-0 right-0 h-3 w-3", cursor: "nwse-resize" },
];

function vp() {
  return { w: window.innerWidth, h: window.innerHeight };
}

export default function MiniAtlasWindow() {
  const mini = useMiniAtlas();
  const { state } = mini;
  const [live, setLive] = useState<Rect | null>(null);
  const [focused, setFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const drag = useRef<{ kind: "move" | Edge; x: number; y: number; start: Rect } | null>(null);
  // O retângulo do arrasto também fica numa ref: num arrasto rápido o `pointerup` chega antes de o
  // React re-renderizar, e o valor do estado ainda seria o antigo.
  const liveRef = useRef<Rect | null>(null);
  const setLiveRect = (r: Rect | null) => {
    liveRef.current = r;
    setLive(r);
  };
  const rootRef = useRef<HTMLDivElement>(null);

  // Callback estável para as abas (memo): sempre usa a versão atual do contexto.
  const setTabPathRef = useRef(mini.setTabPath);
  setTabPathRef.current = mini.setTabPath;
  const onPath = useCallback((id: string, path: string) => setTabPathRef.current(id, path), []);

  const rect = live ?? state.rect;
  const floating = !state.maximized && !state.dock;

  const begin = (kind: "move" | Edge) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (kind === "move" && (e.target as HTMLElement).closest("button")) return;
    if (state.maximized) return;
    if (kind !== "move" && state.dock && !(state.dock === "left" ? kind === "e" : kind === "w")) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { kind, x: e.clientX, y: e.clientY, start: state.rect };
    // Sem seleção de texto acidental (no Mini ou no principal) enquanto arrasta.
    document.body.style.userSelect = "none";
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.kind === "move") {
      if (state.dock) {
        // Arrastar a janela fixada a solta (volta ao modo flutuante).
        if (Math.abs(dx) + Math.abs(dy) > 12) mini.setDock(null);
        return;
      }
      setLiveRect(moveRect(d.start, dx, dy, vp()));
    } else {
      setLiveRect(resizeRect(d.start, d.kind, dx, dy, vp()));
    }
  };

  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    document.body.style.userSelect = "";
    const final = liveRef.current;
    if (final) mini.setRect(final);
    setLiveRect(null);
  };

  // Foco: título destacado quando a janela está em uso; Escape fecha o menu de abas.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const inside = !!rootRef.current?.contains(e.target as Node);
      setFocused(inside);
      if (!inside) setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);

  const style: React.CSSProperties = state.maximized
    ? { left: 8, top: 8, right: 8, bottom: 8 }
    : state.dock === "left"
      ? { left: 0, top: 0, bottom: 0, width: Math.max(rect.w, MIN_W) }
      : state.dock === "right"
        ? { right: 0, top: 0, bottom: 0, width: Math.max(rect.w, MIN_W) }
        : { left: rect.x, top: rect.y, width: rect.w, height: rect.h };

  const mounted = useMemo(() => {
    const keep = new Set(mini.recent.slice(0, KEEP_MOUNTED));
    if (state.activeTab) keep.add(state.activeTab);
    return keep;
  }, [mini.recent, state.activeTab]);

  const missing = TAB_KINDS.filter((k) => !state.tabs.some((t) => t.kind === k));
  const iconBtn =
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]";

  return (
    <>
      {state.minimized && (
        <div
          className="fixed bottom-4 right-4 z-40 flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-bg-elevated)] py-1 pl-3 pr-1 shadow-lg"
          role="region"
          aria-label="Mini Atlas minimizado"
        >
          <MiniAtlasIcon size={16} />
          <span className="text-xs font-medium">Mini Atlas</span>
          <button type="button" className={iconBtn} onClick={mini.restore} aria-label="Restaurar Mini Atlas" title={`Restaurar (${SHORTCUT_LABEL})`}>
            <SquareDashed size={14} />
          </button>
          <button type="button" className={iconBtn} onClick={() => void mini.close()} aria-label="Fechar Mini Atlas" title="Fechar">
            <X size={14} />
          </button>
        </div>
      )}
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="false"
        aria-label="Mini Atlas"
        hidden={state.minimized}
        data-testid="mini-atlas"
        data-docked={state.dock ?? ""}
        data-maximized={state.maximized ? "true" : "false"}
        className={cn(
          "mini-atlas fixed z-40 flex flex-col overflow-hidden border bg-[var(--color-bg)] shadow-2xl",
          floating ? "rounded-xl" : state.maximized ? "rounded-xl" : "",
          focused ? "border-[var(--color-accent)]/50" : "border-[var(--color-border)]",
        )}
        style={style}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* Barra de título */}
        <div
          className={cn(
            "flex h-10 shrink-0 select-none items-center gap-1 border-b border-[var(--color-border-subtle)] px-2",
            focused ? "bg-[var(--color-bg-elevated)]" : "bg-[var(--color-bg-soft)]",
            floating && "cursor-move",
          )}
          onPointerDown={begin("move")}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            mini.setMaximized(!state.maximized);
          }}
          data-testid="mini-titlebar"
        >
          <MiniAtlasIcon size={18} />
          <span className="text-sm font-semibold">Mini Atlas</span>
          <span className="ml-1 hidden text-[10px] text-[var(--color-text-faint)] sm:inline">{SHORTCUT_LABEL}</span>
          <div className="flex-1" />
          <button
            type="button"
            className={cn(iconBtn, state.dock === "left" && "text-[var(--color-accent)]")}
            onClick={() => mini.setDock(state.dock === "left" ? null : "left")}
            aria-label={state.dock === "left" ? "Soltar da lateral" : "Fixar à esquerda"}
            title={state.dock === "left" ? "Soltar da lateral" : "Fixar à esquerda"}
          >
            <PanelLeft size={14} />
          </button>
          <button
            type="button"
            className={cn(iconBtn, state.dock === "right" && "text-[var(--color-accent)]")}
            onClick={() => mini.setDock(state.dock === "right" ? null : "right")}
            aria-label={state.dock === "right" ? "Soltar da lateral" : "Fixar à direita"}
            title={state.dock === "right" ? "Soltar da lateral" : "Fixar à direita"}
          >
            <PanelRight size={14} />
          </button>
          <button type="button" className={iconBtn} onClick={mini.minimize} aria-label="Minimizar" title={`Minimizar (${SHORTCUT_LABEL})`}>
            <Minus size={14} />
          </button>
          {state.maximized ? (
            <button type="button" className={iconBtn} onClick={() => mini.setMaximized(false)} aria-label="Restaurar" title="Restaurar">
              <Minimize2 size={14} />
            </button>
          ) : (
            <button type="button" className={iconBtn} onClick={() => mini.setMaximized(true)} aria-label="Maximizar" title="Maximizar">
              <Maximize2 size={14} />
            </button>
          )}
          <button type="button" className={iconBtn} onClick={() => void mini.close()} aria-label="Fechar" title="Fechar">
            <X size={14} />
          </button>
        </div>

        {mini.closeError && (
          <div role="alert" className="border-b border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 px-3 py-2 text-xs">
            {mini.closeError}
          </div>
        )}

        {/* Abas */}
        <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[var(--color-border-subtle)] px-1 py-1" role="tablist">
          {state.tabs.map((t) => {
            const Icon = TAB_ICONS[t.kind];
            const active = t.id === state.activeTab;
            return (
              <div
                key={t.id}
                className={cn(
                  "group flex shrink-0 items-center rounded-md text-xs",
                  active ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]" : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]",
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className="flex items-center gap-1 px-2 py-1"
                  onClick={() => mini.activate(t.id)}
                  title={TAB_DEFAULTS[t.kind].label}
                >
                  <Icon size={13} />
                  <span className="mini-tab-label">{TAB_DEFAULTS[t.kind].label}</span>
                </button>
                <button
                  type="button"
                  className="mr-0.5 rounded p-0.5 opacity-60 hover:bg-[var(--color-bg-soft)] hover:opacity-100"
                  onClick={() => mini.closeTab(t.id)}
                  aria-label={`Fechar aba ${TAB_DEFAULTS[t.kind].label}`}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          {missing.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                className={iconBtn}
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Nova aba"
                aria-expanded={menuOpen}
                title="Nova aba"
              >
                <Plus size={14} />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="fixed z-50 mt-1 min-w-44 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-1 shadow-xl"
                >
                  {missing.map((k) => {
                    const Icon = TAB_ICONS[k];
                    return (
                      <button
                        key={k}
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--color-bg-soft)]"
                        onClick={() => {
                          setMenuOpen(false);
                          mini.open(k);
                        }}
                      >
                        <Icon size={13} /> {TAB_DEFAULTS[k].label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Conteúdo: abas recentes ficam montadas (ocultas); as outras guardam só o caminho. */}
        <div className="flex min-h-0 flex-1 flex-col">
          {state.tabs.length === 0 && (
            <div className="p-4 text-sm text-[var(--color-text-muted)]">Nenhuma aba aberta. Use + para abrir uma ferramenta.</div>
          )}
          {state.tabs
            .filter((t) => mounted.has(t.id))
            .map((t) => (
              <MiniTabView key={t.id} tab={t} active={t.id === state.activeTab} request={mini.navRequests[t.id]} onPath={onPath} />
            ))}
        </div>

        {/* Bordas e cantos de redimensionamento */}
        {!state.maximized &&
          EDGES.filter(({ edge }) => !state.dock || (state.dock === "left" ? edge === "e" : edge === "w")).map(({ edge, className, cursor }) => (
            <div
              key={edge}
              className={cn("absolute z-10", className)}
              style={{ cursor }}
              onPointerDown={begin(edge)}
              data-testid={`mini-resize-${edge}`}
              aria-hidden
            />
          ))}
      </div>
    </>
  );
}
