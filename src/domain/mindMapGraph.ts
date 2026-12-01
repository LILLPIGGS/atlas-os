/** Modelo e helpers do grafo de mapas mentais (Atlas 0.4.1). */

export type NodeShape = "rect" | "rounded" | "oval";

export interface MindMapNode {
  id: string;
  x: number;
  y: number;
  label: string;
  /** Cor de fundo */
  color: string;
  textColor?: string;
  borderColor?: string;
  shape?: NodeShape;
}

export interface MindMapEdge {
  id: string;
  from: string;
  to: string;
  color?: string;
  width?: number;
}

export interface MindMapGraph {
  nodes: MindMapNode[];
  edges: MindMapEdge[];
}

export const DEFAULT_NODE_COLOR = "#5b8def";
export const DEFAULT_TEXT_COLOR = "#ffffff";
export const DEFAULT_BORDER_COLOR = "rgba(0,0,0,0.35)";
export const DEFAULT_EDGE_COLOR_LIGHT = "#1e3a5f";
export const DEFAULT_EDGE_COLOR_DARK = "#9eb6d8";
export const DEFAULT_EDGE_WIDTH = 2.5;

export function emptyGraph(): MindMapGraph {
  return { nodes: [], edges: [] };
}

export function parseGraph(json: string | null | undefined): MindMapGraph {
  if (!json) return emptyGraph();
  try {
    const raw = JSON.parse(json) as Partial<MindMapGraph>;
    const nodes = Array.isArray(raw.nodes)
      ? raw.nodes.map(normalizeNode).filter(Boolean) as MindMapNode[]
      : [];
    const edges = Array.isArray(raw.edges)
      ? raw.edges.map(normalizeEdge).filter(Boolean) as MindMapEdge[]
      : [];
    return { nodes, edges: sanitizeEdges(nodes, edges) };
  } catch {
    return emptyGraph();
  }
}

export function stringifyGraph(graph: MindMapGraph): string {
  return JSON.stringify({
    nodes: graph.nodes,
    edges: sanitizeEdges(graph.nodes, graph.edges),
  });
}

function normalizeNode(n: Partial<MindMapNode>): MindMapNode | null {
  if (!n || typeof n.id !== "string") return null;
  return {
    id: n.id,
    x: typeof n.x === "number" ? n.x : 0,
    y: typeof n.y === "number" ? n.y : 0,
    label: typeof n.label === "string" ? n.label : "Nó",
    color: typeof n.color === "string" ? n.color : DEFAULT_NODE_COLOR,
    textColor: typeof n.textColor === "string" ? n.textColor : DEFAULT_TEXT_COLOR,
    borderColor:
      typeof n.borderColor === "string" ? n.borderColor : DEFAULT_BORDER_COLOR,
    shape: n.shape === "rect" || n.shape === "rounded" || n.shape === "oval" ? n.shape : "rounded",
  };
}

function normalizeEdge(e: Partial<MindMapEdge>): MindMapEdge | null {
  if (!e || typeof e.id !== "string" || typeof e.from !== "string" || typeof e.to !== "string") {
    return null;
  }
  return {
    id: e.id,
    from: e.from,
    to: e.to,
    color: typeof e.color === "string" ? e.color : undefined,
    width: typeof e.width === "number" && e.width > 0 ? e.width : DEFAULT_EDGE_WIDTH,
  };
}

/** Remove arestas órfãs (nós inexistentes). */
export function sanitizeEdges(nodes: MindMapNode[], edges: MindMapEdge[]): MindMapEdge[] {
  const ids = new Set(nodes.map((n) => n.id));
  return edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
}

export function createNode(
  partial: Partial<MindMapNode> & { x: number; y: number },
): MindMapNode {
  return {
    id: partial.id ?? crypto.randomUUID(),
    x: partial.x,
    y: partial.y,
    label: partial.label ?? "Novo nó",
    color: partial.color ?? DEFAULT_NODE_COLOR,
    textColor: partial.textColor ?? DEFAULT_TEXT_COLOR,
    borderColor: partial.borderColor ?? DEFAULT_BORDER_COLOR,
    shape: partial.shape ?? "rounded",
  };
}

export function createEdge(
  from: string,
  to: string,
  style?: Partial<Pick<MindMapEdge, "color" | "width">>,
): MindMapEdge {
  return {
    id: crypto.randomUUID(),
    from,
    to,
    color: style?.color,
    width: style?.width ?? DEFAULT_EDGE_WIDTH,
  };
}

/** Remove o nó e apenas as arestas que o tocam. */
export function deleteNode(graph: MindMapGraph, nodeId: string): MindMapGraph {
  return {
    nodes: graph.nodes.filter((n) => n.id !== nodeId),
    edges: graph.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
  };
}

export function deleteEdge(graph: MindMapGraph, edgeId: string): MindMapGraph {
  return {
    nodes: graph.nodes,
    edges: graph.edges.filter((e) => e.id !== edgeId),
  };
}

export function reconnectEdge(
  graph: MindMapGraph,
  edgeId: string,
  end: "from" | "to",
  nodeId: string,
): MindMapGraph {
  return {
    nodes: graph.nodes,
    edges: sanitizeEdges(
      graph.nodes,
      graph.edges.map((e) => {
        if (e.id !== edgeId) return e;
        const next = { ...e, [end]: nodeId };
        if (next.from === next.to) return e;
        return next;
      }),
    ),
  };
}

export function updateNode(
  graph: MindMapGraph,
  nodeId: string,
  patch: Partial<MindMapNode>,
): MindMapGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch, id: n.id } : n)),
  };
}

export function updateEdge(
  graph: MindMapGraph,
  edgeId: string,
  patch: Partial<Pick<MindMapEdge, "color" | "width" | "from" | "to">>,
): MindMapGraph {
  return {
    nodes: graph.nodes,
    edges: sanitizeEdges(
      graph.nodes,
      graph.edges.map((e) => (e.id === edgeId ? { ...e, ...patch, id: e.id } : e)),
    ),
  };
}

export function nodeRadius(shape: NodeShape | undefined): number {
  return shape === "rect" ? 0 : shape === "oval" ? 999 : 12;
}
