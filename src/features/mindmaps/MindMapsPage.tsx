import { useEffect, useState } from "react";
import { GitBranch, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { MindMap } from "@/services/db/browserV40";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

type Node = { id: string; x: number; y: number; label: string; color: string };
type Edge = { id: string; from: string; to: string };
type Graph = { nodes: Node[]; edges: Edge[] };

function parseGraph(json: string): Graph {
  try {
    const g = JSON.parse(json) as Graph;
    return { nodes: g.nodes ?? [], edges: g.edges ?? [] };
  } catch {
    return { nodes: [], edges: [] };
  }
}

export function MindMapsPage() {
  const toast = useToast();
  const [maps, setMaps] = useState<MindMap[]>([]);
  const [active, setActive] = useState<MindMap | null>(null);
  const [graph, setGraph] = useState<Graph>({ nodes: [], edges: [] });
  const [title, setTitle] = useState("Novo mapa");
  const [dragId, setDragId] = useState<string | null>(null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);

  const reload = async () => setMaps(await api.listMindMaps());

  useEffect(() => {
    void reload();
  }, []);

  const openMap = (m: MindMap) => {
    setActive(m);
    setGraph(parseGraph(m.graphJson));
  };

  const persist = async (next: Graph) => {
    setGraph(next);
    if (!active) return;
    const updated = await api.updateMindMap(active.id, {
      graphJson: JSON.stringify(next),
    });
    setActive(updated as MindMap);
  };

  return (
    <div className="space-y-4">
      <div>
        <BackButton fallbackTo="/" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <GitBranch size={22} /> Mapas mentais
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Relacione ideias e conteúdos. Arraste nós; clique em dois nós para conectar.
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
              const m = await api.createMindMap({
                title: title.trim() || "Mapa mental",
                graphJson: JSON.stringify({
                  nodes: [
                    {
                      id: crypto.randomUUID(),
                      x: 180,
                      y: 120,
                      label: "Ideia central",
                      color: "#5b8def",
                    },
                  ],
                  edges: [],
                }),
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

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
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
                  onClick={async (e) => {
                    e.stopPropagation();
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
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const node: Node = {
                    id: crypto.randomUUID(),
                    x: 80 + Math.random() * 320,
                    y: 80 + Math.random() * 200,
                    label: "Novo nó",
                    color: "#22c55e",
                  };
                  void persist({ ...graph, nodes: [...graph.nodes, node] });
                }}
              >
                Adicionar nó
              </Button>
              <span className="self-center text-xs text-[var(--color-text-muted)]">
                {linkFrom
                  ? "Clique no nó de destino para criar a ligação"
                  : "Clique em um nó para iniciar uma ligação"}
              </span>
            </div>
            <div
              className="relative h-[420px] overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)]"
              onMouseMove={(e) => {
                if (!dragId) return;
                const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                void persist({
                  ...graph,
                  nodes: graph.nodes.map((n) =>
                    n.id === dragId ? { ...n, x, y } : n,
                  ),
                });
              }}
              onMouseUp={() => setDragId(null)}
              onMouseLeave={() => setDragId(null)}
            >
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                {graph.edges.map((e) => {
                  const a = graph.nodes.find((n) => n.id === e.from);
                  const b = graph.nodes.find((n) => n.id === e.to);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={e.id}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="var(--color-border)"
                      strokeWidth={2}
                    />
                  );
                })}
              </svg>
              {graph.nodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 px-3 py-1.5 text-xs font-medium text-white shadow"
                  style={{
                    left: n.x,
                    top: n.y,
                    background: n.color,
                    borderColor: "rgba(0,0,0,0.25)",
                  }}
                  onMouseDown={() => setDragId(n.id)}
                  onClick={() => {
                    if (dragId) return;
                    if (!linkFrom) {
                      setLinkFrom(n.id);
                      return;
                    }
                    if (linkFrom === n.id) {
                      setLinkFrom(null);
                      return;
                    }
                    const edge: Edge = {
                      id: crypto.randomUUID(),
                      from: linkFrom,
                      to: n.id,
                    };
                    setLinkFrom(null);
                    void persist({ ...graph, edges: [...graph.edges, edge] });
                  }}
                  onDoubleClick={() => {
                    const label = window.prompt("Título do nó", n.label);
                    if (!label) return;
                    void persist({
                      ...graph,
                      nodes: graph.nodes.map((x) =>
                        x.id === n.id ? { ...x, label } : x,
                      ),
                    });
                  }}
                >
                  {n.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center text-sm text-[var(--color-text-muted)]">
            Selecione ou crie um mapa mental.
          </div>
        )}
      </div>
    </div>
  );
}
