import { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { MindMap } from "@/services/db/browserV40";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  createEdge,
  createNode,
  deleteEdge,
  deleteNode,
  DEFAULT_EDGE_COLOR_DARK,
  DEFAULT_EDGE_COLOR_LIGHT,
  DEFAULT_EDGE_WIDTH,
  type MindMapEdge,
  type MindMapGraph,
  type MindMapNode,
  type NodeShape,
  parseGraph,
  stringifyGraph,
  updateEdge,
  updateNode,
} from "@/domain/mindMapGraph";

type Selection =
  | { kind: "node"; id: string }
  | { kind: "edge"; id: string }
  | null;

type LinkMode =
  | { type: "new"; from: string }
  | { type: "reconnect"; edgeId: string; end: "from" | "to" }
  | null;

type MenuState = {
  x: number;
  y: number;
  target: Selection;
} | null;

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
  const [graph, setGraph] = useState<MindMapGraph>({ nodes: [], edges: [] });
  const [title, setTitle] = useState("Novo mapa");
  const [selection, setSelection] = useState<Selection>(null);
  const [linkMode, setLinkMode] = useState<LinkMode>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const dragRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const graphRef = useRef(graph);
  graphRef.current = graph;

  const reload = async () => setMaps(await api.listMindMaps());

  useEffect(() => {
    void reload();
  }, []);

  const persist = useCallback(
    async (next: MindMapGraph) => {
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
    setMenu(null);
  };

  const selectedNode =
    selection?.kind === "node" ? graph.nodes.find((n) => n.id === selection.id) : null;
  const selectedEdge =
    selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.id) : null;

  const removeSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === "node") {
      void persist(deleteNode(graphRef.current, selection.id));
    } else {
      void persist(deleteEdge(graphRef.current, selection.id));
    }
    setSelection(null);
    setMenu(null);
    setEditingId(null);
  }, [persist, selection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelection();
      }
      if (e.key === "Escape") {
        setLinkMode(null);
        setMenu(null);
        setEditingId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, removeSelection]);

  const startEdit = (id: string) => {
    setEditingId(id);
    setSelection({ kind: "node", id });
  };

  const onCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-mind-node],[data-mind-edge]")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const node = createNode({ x, y, label: "Novo nó" });
    const next = { ...graph, nodes: [...graph.nodes, node] };
    void persist(next);
    setSelection({ kind: "node", id: node.id });
    setLinkMode(null);
    setMenu(null);
    // edição imediata após o paint
    requestAnimationFrame(() => startEdit(node.id));
  };

  const onNodeClick = (n: MindMapNode, e: React.MouseEvent) => {
    e.stopPropagation();
    setMenu(null);
    if (linkMode?.type === "new") {
      if (linkMode.from === n.id) {
        setLinkMode(null);
        return;
      }
      const edge = createEdge(linkMode.from, n.id);
      setLinkMode(null);
      void persist({ ...graph, edges: [...graph.edges, edge] });
      setSelection({ kind: "edge", id: edge.id });
      return;
    }
    if (linkMode?.type === "reconnect") {
      void persist(reconnectLocal(graph, linkMode.edgeId, linkMode.end, n.id));
      setLinkMode(null);
      setSelection({ kind: "edge", id: linkMode.edgeId });
      return;
    }
    setSelection({ kind: "node", id: n.id });
  };

  const onEdgeClick = (edge: MindMapEdge, e: React.MouseEvent) => {
    e.stopPropagation();
    setMenu(null);
    setLinkMode(null);
    setSelection({ kind: "edge", id: edge.id });
  };

  return (
    <div className="space-y-4">
      <div>
        <BackButton fallbackTo="/" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <GitBranch size={22} /> Mapas mentais
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Duplo clique no canvas cria um nó. Arraste livremente. Delete remove o
          selecionado. Botão direito abre propriedades.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Field label="Título">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="flex items-end">
          <Button
            variant="primary"
            onClick={async () => {
              const central = createNode({
                x: 220,
                y: 160,
                label: "Ideia central",
                color: "#5b8def",
              });
              const m = await api.createMindMap({
                title: title.trim() || "Mapa mental",
                graphJson: stringifyGraph({ nodes: [central], edges: [] }),
              });
              toast.push("Mapa criado");
              await reload();
              openMap(m as MindMap);
            }}
          >
            <Plus size={14} /> Criar mapa
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[220px_1fr_220px]">
        <ul className="space-y-1">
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
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <Button
                size="sm"
                onClick={() => {
                  const rect = canvasRef.current?.getBoundingClientRect();
                  const node = createNode({
                    x: rect ? rect.width / 2 : 160,
                    y: rect ? rect.height / 2 : 120,
                    label: "Novo nó",
                    color: "#22c55e",
                  });
                  void persist({ ...graph, nodes: [...graph.nodes, node] });
                  setSelection({ kind: "node", id: node.id });
                  requestAnimationFrame(() => startEdit(node.id));
                }}
              >
                Adicionar nó
              </Button>
              <span>
                {linkMode?.type === "new"
                  ? "Clique no nó de destino"
                  : linkMode?.type === "reconnect"
                    ? `Clique no nó para religar (${linkMode.end})`
                    : "Clique direito · Delete · Duplo clique no fundo"}
              </span>
              {linkMode && (
                <Button size="sm" variant="ghost" onClick={() => setLinkMode(null)}>
                  Cancelar ligação
                </Button>
              )}
            </div>

            <div
              ref={canvasRef}
              className="relative h-[480px] cursor-crosshair overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-soft)]"
              onDoubleClick={onCanvasDoubleClick}
              onClick={() => {
                setSelection(null);
                setMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if ((e.target as HTMLElement).closest("[data-mind-node],[data-mind-edge]")) return;
                setMenu(null);
              }}
              onMouseMove={(e) => {
                const drag = dragRef.current;
                if (!drag) return;
                const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                const x = e.clientX - rect.left - drag.offsetX;
                const y = e.clientY - rect.top - drag.offsetY;
                setGraph((g) =>
                  updateNode(g, drag.id, {
                    x: Math.max(24, Math.min(rect.width - 24, x)),
                    y: Math.max(24, Math.min(rect.height - 24, y)),
                  }),
                );
              }}
              onMouseUp={() => {
                if (!dragRef.current) return;
                dragRef.current = null;
                void persist(graphRef.current);
              }}
              onMouseLeave={() => {
                if (!dragRef.current) return;
                dragRef.current = null;
                void persist(graphRef.current);
              }}
            >
              <svg className="absolute inset-0 h-full w-full">
                {graph.edges.map((edge) => {
                  const a = graph.nodes.find((n) => n.id === edge.from);
                  const b = graph.nodes.find((n) => n.id === edge.to);
                  if (!a || !b) return null;
                  const selected = selection?.kind === "edge" && selection.id === edge.id;
                  const stroke = edge.color || defaultEdgeStroke();
                  const width = edge.width ?? DEFAULT_EDGE_WIDTH;
                  return (
                    <g key={edge.id} data-mind-edge>
                      {/* hit area */}
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="transparent"
                        strokeWidth={14}
                        className="cursor-pointer"
                        onClick={(ev) => onEdgeClick(edge, ev as unknown as React.MouseEvent)}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          setSelection({ kind: "edge", id: edge.id });
                          const rect = canvasRef.current!.getBoundingClientRect();
                          setMenu({
                            x: ev.clientX - rect.left,
                            y: ev.clientY - rect.top,
                            target: { kind: "edge", id: edge.id },
                          });
                        }}
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={selected ? "var(--color-accent)" : stroke}
                        strokeWidth={selected ? width + 1.5 : width}
                        strokeLinecap="round"
                        className="pointer-events-none"
                      />
                    </g>
                  );
                })}
              </svg>

              {graph.nodes.map((n) => {
                const selected = selection?.kind === "node" && selection.id === n.id;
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
                      const rect = canvasRef.current!.getBoundingClientRect();
                      dragRef.current = {
                        id: n.id,
                        offsetX: e.clientX - rect.left - n.x,
                        offsetY: e.clientY - rect.top - n.y,
                      };
                      setSelection({ kind: "node", id: n.id });
                    }}
                    onClick={(e) => onNodeClick(n, e)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startEdit(n.id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelection({ kind: "node", id: n.id });
                      const rect = canvasRef.current!.getBoundingClientRect();
                      setMenu({
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                        target: { kind: "node", id: n.id },
                      });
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
                      n.label
                    )}
                  </div>
                );
              })}

              {menu && (
                <div
                  className="absolute z-30 min-w-[160px] rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] py-1 text-sm shadow-lg"
                  style={{ left: menu.x, top: menu.y }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {menu.target?.kind === "node" && (
                    <>
                      <MenuItem
                        label="Editar texto"
                        onClick={() => {
                          startEdit(menu.target!.id);
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Ligar a outro nó"
                        onClick={() => {
                          setLinkMode({ type: "new", from: menu.target!.id });
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Excluir nó"
                        danger
                        onClick={() => {
                          void persist(deleteNode(graphRef.current, menu.target!.id));
                          setSelection(null);
                          setMenu(null);
                        }}
                      />
                    </>
                  )}
                  {menu.target?.kind === "edge" && (
                    <>
                      <MenuItem
                        label="Reconectar origem"
                        onClick={() => {
                          setLinkMode({
                            type: "reconnect",
                            edgeId: menu.target!.id,
                            end: "from",
                          });
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Reconectar destino"
                        onClick={() => {
                          setLinkMode({
                            type: "reconnect",
                            edgeId: menu.target!.id,
                            end: "to",
                          });
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Excluir ligação"
                        danger
                        onClick={() => {
                          void persist(deleteEdge(graphRef.current, menu.target!.id));
                          setSelection(null);
                          setMenu(null);
                        }}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center text-sm text-[var(--color-text-muted)]">
            Selecione ou crie um mapa mental.
          </div>
        )}

        <aside className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 text-sm">
          <div className="font-semibold">Propriedades</div>
          {!selectedNode && !selectedEdge && (
            <p className="text-xs text-[var(--color-text-muted)]">
              Selecione um nó ou uma ligação.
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
                  className="h-8 w-full cursor-pointer rounded border border-[var(--color-border)] bg-transparent"
                  value={toHex(selectedNode.color)}
                  onChange={(e) =>
                    void persist(updateNode(graph, selectedNode.id, { color: e.target.value }))
                  }
                />
              </Field>
              <Field label="Texto">
                <input
                  type="color"
                  className="h-8 w-full cursor-pointer rounded border border-[var(--color-border)] bg-transparent"
                  value={toHex(selectedNode.textColor || "#ffffff")}
                  onChange={(e) =>
                    void persist(
                      updateNode(graph, selectedNode.id, { textColor: e.target.value }),
                    )
                  }
                />
              </Field>
              <Field label="Borda">
                <input
                  type="color"
                  className="h-8 w-full cursor-pointer rounded border border-[var(--color-border)] bg-transparent"
                  value={toHex(selectedNode.borderColor || "#000000")}
                  onChange={(e) =>
                    void persist(
                      updateNode(graph, selectedNode.id, { borderColor: e.target.value }),
                    )
                  }
                />
              </Field>
              <Field label="Forma">
                <Select
                  value={selectedNode.shape || "rounded"}
                  onChange={(e) =>
                    void persist(
                      updateNode(graph, selectedNode.id, {
                        shape: e.target.value as NodeShape,
                      }),
                    )
                  }
                >
                  <option value="rect">Retângulo</option>
                  <option value="rounded">Arredondado</option>
                  <option value="oval">Oval</option>
                </Select>
              </Field>
              <Button
                size="sm"
                onClick={() => {
                  setLinkMode({ type: "new", from: selectedNode.id });
                }}
              >
                Ligar a outro nó
              </Button>
              <Button size="sm" variant="danger" onClick={removeSelection}>
                Excluir nó
              </Button>
            </div>
          )}
          {selectedEdge && (
            <div className="space-y-2">
              <Field label="Cor da ligação">
                <input
                  type="color"
                  className="h-8 w-full cursor-pointer rounded border border-[var(--color-border)] bg-transparent"
                  value={toHex(selectedEdge.color || defaultEdgeStroke())}
                  onChange={(e) =>
                    void persist(
                      updateEdge(graph, selectedEdge.id, { color: e.target.value }),
                    )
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

function MenuItem({
  label,
  onClick,
  danger,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`block w-full px-3 py-1.5 text-left hover:bg-[var(--color-bg-soft)] ${
        danger ? "text-[var(--color-danger)]" : ""
      }`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function reconnectLocal(
  graph: MindMapGraph,
  edgeId: string,
  end: "from" | "to",
  nodeId: string,
): MindMapGraph {
  return updateEdge(graph, edgeId, { [end]: nodeId });
}

function toHex(color: string): string {
  if (color.startsWith("#") && (color.length === 7 || color.length === 4)) return color.slice(0, 7);
  // rgba / named → fallback
  return "#5b8def";
}
