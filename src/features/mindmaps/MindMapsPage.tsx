import { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch, Plus, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api } from "@/services/api";
import type { MindMap } from "@/services/db/browserV40";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  alignNodes,
  autoLayout,
  createEdge,
  createNode,
  DEFAULT_EDGE_COLOR_DARK,
  DEFAULT_EDGE_COLOR_LIGHT,
  DEFAULT_EDGE_WIDTH,
  deleteEdge,
  deleteNode,
  edgePath,
  type EdgeStyle,
  type MindMapEdge,
  type MindMapGraph,
  type MindMapNode,
  type NodeShape,
  parseGraph,
  snapValue,
  stringifyGraph,
  translateNodes,
  updateEdge,
  updateNode,
} from "@/domain/mindMapGraph";
import { MathText } from "@/components/SafeMarkdown";

type Selection =
  | { kind: "nodes"; ids: string[] }
  | { kind: "edge"; id: string }
  | { kind: "point"; edgeId: string; index: number }
  | null;

type LinkMode =
  | { type: "new"; from: string }
  | { type: "reconnect"; edgeId: string; end: "from" | "to" }
  | null;

function defaultEdgeStroke(): string {
  const dark = document.documentElement.getAttribute("data-theme") !== "light";
  return dark ? DEFAULT_EDGE_COLOR_DARK : DEFAULT_EDGE_COLOR_LIGHT;
}

function shapeClass(shape: NodeShape | undefined): string {
  if (shape === "rect") return "rounded-none";
  if (shape === "oval") return "rounded-full";
  return "rounded-xl";
}

export function MindMapsPage() {
  const toast = useToast();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [maps, setMaps] = useState<MindMap[]>([]);
  const [active, setActive] = useState<MindMap | null>(null);
  const [graph, setGraph] = useState<MindMapGraph>(parseGraph(null));
  const [title, setTitle] = useState("Novo mapa");
  const [selection, setSelection] = useState<Selection>(null);
  const [linkMode, setLinkMode] = useState<LinkMode>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [undoStack, setUndoStack] = useState<MindMapGraph[]>([]);
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const dragRef = useRef<{
    mode: "nodes" | "point" | "pan";
    ids?: string[];
    edgeId?: string;
    pointIndex?: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);

  const grid = graph.meta?.gridSize ?? 20;
  const snap = graph.meta?.snap !== false;
  const showGrid = graph.meta?.grid !== false;

  const reload = async () => setMaps(await api.listMindMaps());
  useEffect(() => {
    void reload();
  }, []);

  const pushUndo = (g: MindMapGraph) => {
    setUndoStack((s) => [...s.slice(-29), structuredClone(g)]);
  };

  const persist = useCallback(
    async (next: MindMapGraph, recordUndo = true) => {
      if (recordUndo) pushUndo(graphRef.current);
      setGraph(next);
      if (!active) return;
      const updated = await api.updateMindMap(active.id, {
        graphJson: stringifyGraph(next),
      });
      setActive(updated as MindMap);
    },
    [active],
  );

  const openMap = (m: MindMap) => {
    setActive(m);
    setGraph(parseGraph(m.graphJson));
    setSelection(null);
    setLinkMode(null);
    setEditingId(null);
    setUndoStack([]);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Aberto a partir de "Praticar este conteúdo" (0.5.2.6): /tools/mindmaps?map=ID
  const [params] = useSearchParams();
  const wantedMap = params.get("map");
  const openedFromParam = useRef<string | null>(null);
  useEffect(() => {
    if (!wantedMap || openedFromParam.current === wantedMap) return;
    const m = maps.find((x) => x.id === wantedMap);
    if (m) {
      openedFromParam.current = wantedMap;
      openMap(m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, wantedMap]);

  const selectedNodes =
    selection?.kind === "nodes"
      ? graph.nodes.filter((n) => selection.ids.includes(n.id))
      : [];
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const selectedEdge =
    selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.id) : null;

  const removeSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === "nodes") {
      let next = graphRef.current;
      for (const id of selection.ids) next = deleteNode(next, id);
      void persist(next);
    } else if (selection.kind === "edge") {
      void persist(deleteEdge(graphRef.current, selection.id));
    } else if (selection.kind === "point") {
      const edge = graphRef.current.edges.find((e) => e.id === selection.edgeId);
      if (!edge) return;
      const points = [...(edge.points ?? [])];
      points.splice(selection.index, 1);
      void persist(updateEdge(graphRef.current, selection.edgeId, { points }));
    }
    setSelection(null);
    setEditingId(null);
  }, [persist, selection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        setUndoStack((stack) => {
          if (!stack.length) return stack;
          const prev = stack[stack.length - 1];
          setGraph(prev);
          if (active) void api.updateMindMap(active.id, { graphJson: stringifyGraph(prev) });
          return stack.slice(0, -1);
        });
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelection();
      }
      if (e.key === "Escape") {
        setLinkMode(null);
        setEditingId(null);
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, removeSelection]);

  const clientToCanvas = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const onCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-mind-node],[data-mind-edge],[data-waypoint]"))
      return;
    const p = clientToCanvas(e.clientX, e.clientY);
    const node = createNode({
      x: snapValue(p.x, grid, snap),
      y: snapValue(p.y, grid, snap),
      label: "Novo nó",
    });
    void persist({ ...graph, nodes: [...graph.nodes, node] });
    setSelection({ kind: "nodes", ids: [node.id] });
    requestAnimationFrame(() => setEditingId(node.id));
  };

  const onNodeClick = (n: MindMapNode, e: React.MouseEvent) => {
    e.stopPropagation();
    if (linkMode?.type === "new") {
      if (linkMode.from === n.id) {
        setLinkMode(null);
        return;
      }
      const edge = createEdge(
        linkMode.from,
        n.id,
        undefined,
        graph.meta?.defaultEdgeStyle ?? "orthogonal",
      );
      setLinkMode(null);
      void persist({ ...graph, edges: [...graph.edges, edge] });
      setSelection({ kind: "edge", id: edge.id });
      return;
    }
    if (linkMode?.type === "reconnect") {
      void persist(
        updateEdge(graph, linkMode.edgeId, { [linkMode.end]: n.id }),
      );
      setLinkMode(null);
      setSelection({ kind: "edge", id: linkMode.edgeId });
      return;
    }
    if (e.shiftKey && selection?.kind === "nodes") {
      const ids = selection.ids.includes(n.id)
        ? selection.ids.filter((id) => id !== n.id)
        : [...selection.ids, n.id];
      setSelection(ids.length ? { kind: "nodes", ids } : null);
      return;
    }
    setSelection({ kind: "nodes", ids: [n.id] });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Novo mapa">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} className="w-48" />
        </Field>
        <Button
          variant="primary"
          onClick={async () => {
            const central = createNode({ x: 240, y: 160, label: "Ideia central" });
            const m = await api.createMindMap({
              title: title.trim() || "Mapa mental",
              graphJson: stringifyGraph({
                nodes: [central],
                edges: [],
                meta: graph.meta,
              }),
            });
            toast.push("Mapa criado");
            await reload();
            openMap(m as MindMap);
          }}
        >
          <Plus size={14} /> Criar
        </Button>
        <div className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
          <GitBranch size={14} /> Duplo clique · Shift multi · Ctrl+Z desfaz
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[200px_1fr_210px]">
        <ul className="max-h-[560px] space-y-1 overflow-auto">
          {maps.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className={`flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm ${
                  active?.id === m.id
                    ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                    : "hover:bg-[var(--color-bg-soft)]"
                }`}
                onClick={() => openMap(m)}
              >
                <span className="truncate">{m.title}</span>
                <Trash2
                  size={14}
                  className="shrink-0 opacity-60"
                  onClick={async (ev) => {
                    ev.stopPropagation();
                    if (!confirm("Excluir mapa?")) return;
                    await api.deleteMindMap(m.id);
                    if (active?.id === m.id) setActive(null);
                    await reload();
                  }}
                />
              </button>
            </li>
          ))}
        </ul>

        {active ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              <Button
                size="sm"
                onClick={() => {
                  const node = createNode({ x: 160, y: 120, label: "Novo nó", color: "#22c55e" });
                  void persist({ ...graph, nodes: [...graph.nodes, node] });
                  setSelection({ kind: "nodes", ids: [node.id] });
                  setEditingId(node.id);
                }}
              >
                Nó
              </Button>
              <Button size="sm" onClick={() => setZoom((z) => Math.min(2.5, z + 0.1))}>
                <ZoomIn size={14} />
              </Button>
              <Button size="sm" onClick={() => setZoom((z) => Math.max(0.4, z - 0.1))}>
                <ZoomOut size={14} />
              </Button>
              <Button size="sm" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>
                Reset view
              </Button>
              <Select
                className="h-8 w-[130px] text-xs"
                value={graph.meta?.defaultEdgeStyle ?? "orthogonal"}
                onChange={(e) =>
                  void persist({
                    ...graph,
                    meta: { ...graph.meta, defaultEdgeStyle: e.target.value as EdgeStyle },
                  })
                }
              >
                <option value="straight">Padrão: reta</option>
                <option value="curve">Padrão: curva</option>
                <option value="orthogonal">Padrão: ortogonal</option>
              </Select>
              <Button
                size="sm"
                variant={showGrid ? "primary" : "secondary"}
                onClick={() =>
                  void persist({ ...graph, meta: { ...graph.meta, grid: !showGrid } })
                }
              >
                Grade
              </Button>
              <Button
                size="sm"
                variant={snap ? "primary" : "secondary"}
                onClick={() => void persist({ ...graph, meta: { ...graph.meta, snap: !snap } })}
              >
                Encaixe
              </Button>
              {selection?.kind === "nodes" && selection.ids.length > 1 && (
                <>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "left"))}>
                    Alg. esq.
                  </Button>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "centerX"))}>
                    Alg. centro X
                  </Button>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "top"))}>
                    Alg. topo
                  </Button>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "centerY"))}>
                    Alg. centro Y
                  </Button>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "distributeH"))}>
                    Dist. H
                  </Button>
                  <Button size="sm" onClick={() => void persist(alignNodes(graph, selection.ids, "distributeV"))}>
                    Dist. V
                  </Button>
                </>
              )}
              <Select
                className="h-8 w-[150px] text-xs"
                defaultValue=""
                onChange={(e) => {
                  const v = e.target.value as
                    | "hierarchicalV"
                    | "hierarchicalH"
                    | "radial"
                    | "balanced"
                    | "";
                  e.target.value = "";
                  if (!v) return;
                  if (!confirm("Reorganizar o mapa? Use Ctrl+Z para desfazer.")) return;
                  void persist(autoLayout(graph, v));
                }}
              >
                <option value="">Organizar…</option>
                <option value="hierarchicalV">Hierárquico vertical</option>
                <option value="hierarchicalH">Hierárquico horizontal</option>
                <option value="radial">Radial</option>
                <option value="balanced">Equilibrado</option>
              </Select>
              {linkMode && (
                <Button size="sm" variant="ghost" onClick={() => setLinkMode(null)}>
                  Cancelar ligação
                </Button>
              )}
            </div>

            <div
              ref={canvasRef}
              className="relative h-[520px] cursor-crosshair overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-soft)]"
              onDoubleClick={onCanvasDoubleClick}
              onClick={() => {
                if (!dragRef.current?.moved) setSelection(null);
              }}
              onMouseDown={(e) => {
                if (e.button === 1 || (e.button === 0 && e.altKey)) {
                  dragRef.current = { mode: "pan", lastX: e.clientX, lastY: e.clientY, moved: false };
                }
              }}
              onMouseMove={(e) => {
                const drag = dragRef.current;
                if (!drag) return;
                const dx = (e.clientX - drag.lastX) / zoom;
                const dy = (e.clientY - drag.lastY) / zoom;
                if (Math.abs(e.clientX - drag.lastX) + Math.abs(e.clientY - drag.lastY) > 3)
                  drag.moved = true;
                drag.lastX = e.clientX;
                drag.lastY = e.clientY;
                if (drag.mode === "pan") {
                  setPan((p) => ({ x: p.x + dx * zoom, y: p.y + dy * zoom }));
                  return;
                }
                if (drag.mode === "nodes" && drag.ids) {
                  setGraph((g) => translateNodes(g, drag.ids!, dx, dy, false, grid));
                  return;
                }
                if (drag.mode === "point" && drag.edgeId != null && drag.pointIndex != null) {
                  setGraph((g) => {
                    const edge = g.edges.find((ed) => ed.id === drag.edgeId);
                    if (!edge) return g;
                    const points = [...(edge.points ?? [])];
                    const p = points[drag.pointIndex!];
                    if (!p) return g;
                    points[drag.pointIndex!] = {
                      x: snapValue(p.x + dx, grid, snap),
                      y: snapValue(p.y + dy, grid, snap),
                    };
                    return updateEdge(g, drag.edgeId!, { points });
                  });
                }
              }}
              onMouseUp={() => {
                if (!dragRef.current) return;
                const was = dragRef.current;
                dragRef.current = null;
                if (was.mode === "nodes" || was.mode === "point") {
                  const g = graphRef.current;
                  if (was.mode === "nodes" && was.ids && snap) {
                    void persist(
                      {
                        ...g,
                        nodes: g.nodes.map((n) =>
                          was.ids!.includes(n.id)
                            ? { ...n, x: snapValue(n.x, grid, true), y: snapValue(n.y, grid, true) }
                            : n,
                        ),
                      },
                      true,
                    );
                  } else {
                    void persist(g, true);
                  }
                }
              }}
              onMouseLeave={() => {
                if (dragRef.current && dragRef.current.mode !== "pan") {
                  dragRef.current = null;
                  void persist(graphRef.current, true);
                }
              }}
            >
              <div
                className="absolute origin-top-left"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  width: "100%",
                  height: "100%",
                }}
              >
                {showGrid && (
                  <svg className="pointer-events-none absolute inset-0 h-[2000px] w-[2000px] opacity-40">
                    <defs>
                      <pattern
                        id="mm-grid"
                        width={grid}
                        height={grid}
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d={`M ${grid} 0 L 0 0 0 ${grid}`}
                          fill="none"
                          stroke="var(--color-border)"
                          strokeWidth="0.5"
                        />
                      </pattern>
                    </defs>
                    <rect width="2000" height="2000" fill="url(#mm-grid)" />
                  </svg>
                )}

                <svg className="absolute inset-0 h-[2000px] w-[2000px] overflow-visible">
                  {graph.edges.map((edge) => {
                    const a = graph.nodes.find((n) => n.id === edge.from);
                    const b = graph.nodes.find((n) => n.id === edge.to);
                    if (!a || !b) return null;
                    const selected = selection?.kind === "edge" && selection.id === edge.id;
                    const d = edgePath(a, b, edge);
                    return (
                      <g key={edge.id} data-mind-edge>
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={14}
                          className="cursor-pointer"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSelection({ kind: "edge", id: edge.id });
                          }}
                          onDoubleClick={(ev) => {
                            ev.stopPropagation();
                            const p = clientToCanvas(ev.clientX, ev.clientY);
                            const points = [...(edge.points ?? []), { x: p.x, y: p.y }];
                            void persist(updateEdge(graph, edge.id, { points }));
                          }}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={selected ? "var(--color-accent)" : edge.color || defaultEdgeStroke()}
                          strokeWidth={selected ? (edge.width ?? DEFAULT_EDGE_WIDTH) + 1.5 : edge.width ?? DEFAULT_EDGE_WIDTH}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="pointer-events-none"
                        />
                        {(edge.points ?? []).map((p, i) => (
                          <circle
                            key={`${edge.id}-p${i}`}
                            data-waypoint
                            cx={p.x}
                            cy={p.y}
                            r={5}
                            className="cursor-move fill-[var(--color-accent)] stroke-white"
                            strokeWidth={1.5}
                            onMouseDown={(ev) => {
                              ev.stopPropagation();
                              dragRef.current = {
                                mode: "point",
                                edgeId: edge.id,
                                pointIndex: i,
                                lastX: ev.clientX,
                                lastY: ev.clientY,
                                moved: false,
                              };
                              setSelection({ kind: "point", edgeId: edge.id, index: i });
                            }}
                          />
                        ))}
                      </g>
                    );
                  })}
                </svg>

                {graph.nodes.map((n) => {
                  const selected =
                    selection?.kind === "nodes" && selection.ids.includes(n.id);
                  return (
                    <div
                      key={n.id}
                      data-mind-node
                      className={`absolute z-10 min-w-[72px] max-w-[180px] -translate-x-1/2 -translate-y-1/2 border-2 px-3 py-1.5 text-center text-xs font-medium shadow-md ${shapeClass(n.shape)} ${
                        selected ? "ring-2 ring-[var(--color-accent)] ring-offset-1" : ""
                      }`}
                      style={{
                        left: n.x,
                        top: n.y,
                        background: n.color,
                        color: n.textColor || "#fff",
                        borderColor: n.borderColor || "rgba(0,0,0,0.35)",
                      }}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        const ids =
                          selection?.kind === "nodes" && selection.ids.includes(n.id)
                            ? selection.ids
                            : [n.id];
                        if (!(selection?.kind === "nodes" && selection.ids.includes(n.id))) {
                          setSelection({ kind: "nodes", ids: [n.id] });
                        }
                        dragRef.current = {
                          mode: "nodes",
                          ids,
                          lastX: e.clientX,
                          lastY: e.clientY,
                          moved: false,
                        };
                      }}
                      onClick={(e) => onNodeClick(n, e)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingId(n.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelection({ kind: "nodes", ids: [n.id] });
                        setLinkMode({ type: "new", from: n.id });
                        toast.push("Clique no nó de destino para ligar");
                      }}
                    >
                      {editingId === n.id ? (
                        <input
                          autoFocus
                          className="w-full bg-transparent text-center outline-none"
                          defaultValue={n.label}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            const label = e.target.value.trim() || "Nó";
                            setEditingId(null);
                            void persist(updateNode(graphRef.current, n.id, { label }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            if (e.key === "Escape") setEditingId(null);
                            e.stopPropagation();
                          }}
                        />
                      ) : (
                        <MathText text={n.label} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center text-sm text-[var(--color-text-muted)]">
            Selecione ou crie um mapa mental.
          </div>
        )}

        <aside className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 text-sm">
          <div className="font-semibold">Propriedades</div>
          {!selectedNode && !selectedEdge && selection?.kind !== "point" && (
            <p className="text-xs text-[var(--color-text-muted)]">
              Selecione nós ou ligações. Duplo clique na ligação adiciona ponto.
            </p>
          )}
          {selectedNode && (
            <div className="space-y-2">
              <Field label="Texto">
                <Input
                  value={selectedNode.label}
                  onChange={(e) =>
                    void persist(updateNode(graph, selectedNode.id, { label: e.target.value }))
                  }
                />
              </Field>
              <Field label="Fundo">
                <input
                  type="color"
                  className="h-8 w-full"
                  value={toHex(selectedNode.color)}
                  onChange={(e) =>
                    void persist(updateNode(graph, selectedNode.id, { color: e.target.value }))
                  }
                />
              </Field>
              <Field label="Texto">
                <input
                  type="color"
                  className="h-8 w-full"
                  value={toHex(selectedNode.textColor || "#ffffff")}
                  onChange={(e) =>
                    void persist(updateNode(graph, selectedNode.id, { textColor: e.target.value }))
                  }
                />
              </Field>
              <Field label="Borda">
                <input
                  type="color"
                  className="h-8 w-full"
                  value={toHex(selectedNode.borderColor || "#000000")}
                  onChange={(e) =>
                    void persist(updateNode(graph, selectedNode.id, { borderColor: e.target.value }))
                  }
                />
              </Field>
              <Field label="Forma">
                <Select
                  value={selectedNode.shape || "rounded"}
                  onChange={(e) =>
                    void persist(
                      updateNode(graph, selectedNode.id, { shape: e.target.value as NodeShape }),
                    )
                  }
                >
                  <option value="rect">Retângulo</option>
                  <option value="rounded">Arredondado</option>
                  <option value="oval">Oval</option>
                </Select>
              </Field>
              <Button size="sm" onClick={() => setLinkMode({ type: "new", from: selectedNode.id })}>
                Ligar
              </Button>
              <Button size="sm" variant="danger" onClick={removeSelection}>
                Excluir
              </Button>
            </div>
          )}
          {selectedEdge && (
            <div className="space-y-2">
              <Field label="Estilo">
                <Select
                  value={selectedEdge.style || "orthogonal"}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, {
                        style: e.target.value as EdgeStyle,
                        points: e.target.value === "orthogonal" ? selectedEdge.points : selectedEdge.points,
                      }),
                    )
                  }
                >
                  <option value="straight">Reta</option>
                  <option value="curve">Curva</option>
                  <option value="orthogonal">Ortogonal</option>
                </Select>
              </Field>
              <Field label="Saída">
                <Select
                  value={selectedEdge.fromPort || "auto"}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, {
                        fromPort: e.target.value as MindMapEdge["fromPort"],
                      }),
                    )
                  }
                >
                  <option value="auto">Auto</option>
                  <option value="n">Norte</option>
                  <option value="s">Sul</option>
                  <option value="e">Leste</option>
                  <option value="w">Oeste</option>
                </Select>
              </Field>
              <Field label="Entrada">
                <Select
                  value={selectedEdge.toPort || "auto"}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, {
                        toPort: e.target.value as MindMapEdge["toPort"],
                      }),
                    )
                  }
                >
                  <option value="auto">Auto</option>
                  <option value="n">Norte</option>
                  <option value="s">Sul</option>
                  <option value="e">Leste</option>
                  <option value="w">Oeste</option>
                </Select>
              </Field>
              <Field label="Cor">
                <input
                  type="color"
                  className="h-8 w-full"
                  value={toHex(selectedEdge.color || defaultEdgeStroke())}
                  onChange={(e) =>
                    void persist(updateEdge(graph, selectedEdge.id, { color: e.target.value }))
                  }
                />
              </Field>
              <Field label="Espessura">
                <Input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={selectedEdge.width ?? DEFAULT_EDGE_WIDTH}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, {
                        width: Number(e.target.value) || DEFAULT_EDGE_WIDTH,
                      }),
                    )
                  }
                />
              </Field>
              <Field label="Cantos">
                <Input
                  type="number"
                  min={0}
                  max={40}
                  value={selectedEdge.cornerRadius ?? 8}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, {
                        cornerRadius: Number(e.target.value) || 0,
                      }),
                    )
                  }
                />
              </Field>
              <Button
                size="sm"
                onClick={() => {
                  const points = [...(selectedEdge.points ?? []), { x: 200, y: 200 }];
                  void persist(updateEdge(graph, selectedEdge.id, { points }));
                }}
              >
                + Ponto
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  void persist(updateEdge(graph, selectedEdge.id, { points: [] }))
                }
              >
                Limpar pontos
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setLinkMode({ type: "reconnect", edgeId: selectedEdge.id, end: "from" })
                }
              >
                Reconectar origem
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setLinkMode({ type: "reconnect", edgeId: selectedEdge.id, end: "to" })
                }
              >
                Reconectar destino
              </Button>
              <Button size="sm" variant="danger" onClick={removeSelection}>
                Excluir ligação
              </Button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function toHex(color: string): string {
  if (color.startsWith("#") && color.length >= 7) return color.slice(0, 7);
  return "#5b8def";
}
