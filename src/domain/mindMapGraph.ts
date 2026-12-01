/** Modelo e helpers do grafo de mapas mentais (Atlas 0.4.5). */

export type NodeShape = "rect" | "rounded" | "oval";
export type EdgeStyle = "straight" | "curve" | "orthogonal";
export type PortSide = "auto" | "n" | "s" | "e" | "w";

export interface MindMapNode {
  id: string;
  x: number;
  y: number;
  label: string;
  color: string;
  textColor?: string;
  borderColor?: string;
  shape?: NodeShape;
  width?: number;
  height?: number;
}

export interface MindMapEdge {
  id: string;
  from: string;
  to: string;
  color?: string;
  width?: number;
  style?: EdgeStyle;
  /** Pontos intermediários em coordenadas absolutas do canvas */
  points?: { x: number; y: number }[];
  fromPort?: PortSide;
  toPort?: PortSide;
  cornerRadius?: number;
}

export interface MindMapGraph {
  nodes: MindMapNode[];
  edges: MindMapEdge[];
  meta?: {
    defaultEdgeStyle?: EdgeStyle;
    grid?: boolean;
    snap?: boolean;
    gridSize?: number;
  };
}

export const DEFAULT_NODE_COLOR = "#5b8def";
export const DEFAULT_TEXT_COLOR = "#ffffff";
export const DEFAULT_BORDER_COLOR = "rgba(0,0,0,0.35)";
export const DEFAULT_EDGE_COLOR_LIGHT = "#1e3a5f";
export const DEFAULT_EDGE_COLOR_DARK = "#9eb6d8";
export const DEFAULT_EDGE_WIDTH = 2.5;
export const DEFAULT_GRID = 20;

export function emptyGraph(): MindMapGraph {
  return { nodes: [], edges: [], meta: { defaultEdgeStyle: "orthogonal", grid: true, snap: true, gridSize: DEFAULT_GRID } };
}

export function parseGraph(json: string | null | undefined): MindMapGraph {
  if (!json) return emptyGraph();
  try {
    const raw = JSON.parse(json) as Partial<MindMapGraph>;
    const nodes = Array.isArray(raw.nodes)
      ? (raw.nodes.map(normalizeNode).filter(Boolean) as MindMapNode[])
      : [];
    const edges = Array.isArray(raw.edges)
      ? (raw.edges.map(normalizeEdge).filter(Boolean) as MindMapEdge[])
      : [];
    const meta = {
      defaultEdgeStyle:
        raw.meta?.defaultEdgeStyle === "straight" ||
        raw.meta?.defaultEdgeStyle === "curve" ||
        raw.meta?.defaultEdgeStyle === "orthogonal"
          ? raw.meta.defaultEdgeStyle
          : ("orthogonal" as EdgeStyle),
      grid: raw.meta?.grid !== false,
      snap: raw.meta?.snap !== false,
      gridSize: typeof raw.meta?.gridSize === "number" ? raw.meta.gridSize : DEFAULT_GRID,
    };
    return { nodes, edges: sanitizeEdges(nodes, edges), meta };
  } catch {
    return emptyGraph();
  }
}

export function stringifyGraph(graph: MindMapGraph): string {
  return JSON.stringify({
    nodes: graph.nodes,
    edges: sanitizeEdges(graph.nodes, graph.edges),
    meta: graph.meta ?? emptyGraph().meta,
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
    borderColor: typeof n.borderColor === "string" ? n.borderColor : DEFAULT_BORDER_COLOR,
    shape: n.shape === "rect" || n.shape === "rounded" || n.shape === "oval" ? n.shape : "rounded",
    width: typeof n.width === "number" ? n.width : undefined,
    height: typeof n.height === "number" ? n.height : undefined,
  };
}

function normalizeEdge(e: Partial<MindMapEdge>): MindMapEdge | null {
  if (!e || typeof e.id !== "string" || typeof e.from !== "string" || typeof e.to !== "string") {
    return null;
  }
  const style: EdgeStyle =
    e.style === "straight" || e.style === "curve" || e.style === "orthogonal"
      ? e.style
      : "orthogonal";
  const points = Array.isArray(e.points)
    ? e.points
        .filter((p) => p && typeof p.x === "number" && typeof p.y === "number")
        .map((p) => ({ x: p.x, y: p.y }))
    : [];
  return {
    id: e.id,
    from: e.from,
    to: e.to,
    color: typeof e.color === "string" ? e.color : undefined,
    width: typeof e.width === "number" && e.width > 0 ? e.width : DEFAULT_EDGE_WIDTH,
    style,
    points,
    fromPort: normalizePort(e.fromPort),
    toPort: normalizePort(e.toPort),
    cornerRadius: typeof e.cornerRadius === "number" ? e.cornerRadius : 8,
  };
}

function normalizePort(p: unknown): PortSide {
  return p === "n" || p === "s" || p === "e" || p === "w" || p === "auto" ? p : "auto";
}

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
    width: partial.width,
    height: partial.height,
  };
}

export function createEdge(
  from: string,
  to: string,
  style?: Partial<Pick<MindMapEdge, "color" | "width" | "style" | "fromPort" | "toPort">>,
  defaultStyle: EdgeStyle = "orthogonal",
): MindMapEdge {
  return {
    id: crypto.randomUUID(),
    from,
    to,
    color: style?.color,
    width: style?.width ?? DEFAULT_EDGE_WIDTH,
    style: style?.style ?? defaultStyle,
    points: [],
    fromPort: style?.fromPort ?? "auto",
    toPort: style?.toPort ?? "auto",
    cornerRadius: 8,
  };
}

export function deleteNode(graph: MindMapGraph, nodeId: string): MindMapGraph {
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== nodeId),
    edges: graph.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
  };
}

export function deleteEdge(graph: MindMapGraph, edgeId: string): MindMapGraph {
  return { ...graph, edges: graph.edges.filter((e) => e.id !== edgeId) };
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
  patch: Partial<MindMapEdge>,
): MindMapGraph {
  return {
    ...graph,
    edges: sanitizeEdges(
      graph.nodes,
      graph.edges.map((e) => (e.id === edgeId ? { ...e, ...patch, id: e.id } : e)),
    ),
  };
}

export function snapValue(v: number, grid: number, enabled: boolean): number {
  if (!enabled || grid <= 0) return v;
  return Math.round(v / grid) * grid;
}

export function nodeSize(n: MindMapNode): { w: number; h: number } {
  return { w: n.width ?? 110, h: n.height ?? 36 };
}

export function portPoint(n: MindMapNode, port: PortSide, other: MindMapNode): { x: number; y: number } {
  const { w, h } = nodeSize(n);
  let side = port;
  if (side === "auto") {
    const dx = other.x - n.x;
    const dy = other.y - n.y;
    if (Math.abs(dx) > Math.abs(dy)) side = dx >= 0 ? "e" : "w";
    else side = dy >= 0 ? "s" : "n";
  }
  switch (side) {
    case "n":
      return { x: n.x, y: n.y - h / 2 };
    case "s":
      return { x: n.x, y: n.y + h / 2 };
    case "e":
      return { x: n.x + w / 2, y: n.y };
    case "w":
      return { x: n.x - w / 2, y: n.y };
    default:
      return { x: n.x, y: n.y };
  }
}

/** Gera path SVG para a aresta. */
export function edgePath(
  a: MindMapNode,
  b: MindMapNode,
  edge: MindMapEdge,
): string {
  const start = portPoint(a, edge.fromPort ?? "auto", b);
  const end = portPoint(b, edge.toPort ?? "auto", a);
  const pts = edge.points ?? [];
  const style = edge.style ?? "orthogonal";

  if (style === "straight" && pts.length === 0) {
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }

  if (style === "curve" && pts.length === 0) {
    const cx = (start.x + end.x) / 2;
    const cy = (start.y + end.y) / 2;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const ox = -dy * 0.2;
    const oy = dx * 0.2;
    return `M ${start.x} ${start.y} Q ${cx + ox} ${cy + oy} ${end.x} ${end.y}`;
  }

  // orthogonal / com waypoints
  const chain = [start, ...pts, end];
  if (style === "orthogonal" && pts.length === 0) {
    const midX = (start.x + end.x) / 2;
    chain.splice(1, 0, { x: midX, y: start.y }, { x: midX, y: end.y });
  }

  let d = `M ${chain[0].x} ${chain[0].y}`;
  const r = Math.max(0, edge.cornerRadius ?? 0);
  for (let i = 1; i < chain.length; i++) {
    const prev = chain[i - 1];
    const cur = chain[i];
    const next = chain[i + 1];
    if (!next || r <= 0) {
      d += ` L ${cur.x} ${cur.y}`;
      continue;
    }
    const v1x = cur.x - prev.x;
    const v1y = cur.y - prev.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const rr = Math.min(r, len1 / 2, len2 / 2);
    const p1 = { x: cur.x - (v1x / len1) * rr, y: cur.y - (v1y / len1) * rr };
    const p2 = { x: cur.x + (v2x / len2) * rr, y: cur.y + (v2y / len2) * rr };
    d += ` L ${p1.x} ${p1.y} Q ${cur.x} ${cur.y} ${p2.x} ${p2.y}`;
  }
  return d;
}

export function alignNodes(
  graph: MindMapGraph,
  ids: string[],
  mode:
    | "left"
    | "right"
    | "top"
    | "bottom"
    | "centerX"
    | "centerY"
    | "distributeH"
    | "distributeV",
): MindMapGraph {
  const selected = graph.nodes.filter((n) => ids.includes(n.id));
  if (selected.length < 2) return graph;
  const xs = selected.map((n) => n.x);
  const ys = selected.map((n) => n.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  if (mode === "distributeH" || mode === "distributeV") {
    const sorted = [...selected].sort((a, b) => (mode === "distributeH" ? a.x - b.x : a.y - b.y));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const span = mode === "distributeH" ? last.x - first.x : last.y - first.y;
    const step = span / (sorted.length - 1);
    const map = new Map(sorted.map((n, i) => [n.id, i]));
    return {
      ...graph,
      nodes: graph.nodes.map((n) => {
        const i = map.get(n.id);
        if (i == null) return n;
        if (mode === "distributeH") return { ...n, x: first.x + step * i };
        return { ...n, y: first.y + step * i };
      }),
    };
  }

  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      if (!ids.includes(n.id)) return n;
      switch (mode) {
        case "left":
          return { ...n, x: minX };
        case "right":
          return { ...n, x: maxX };
        case "top":
          return { ...n, y: minY };
        case "bottom":
          return { ...n, y: maxY };
        case "centerX":
          return { ...n, x: midX };
        case "centerY":
          return { ...n, y: midY };
        default:
          return n;
      }
    }),
  };
}

export function autoLayout(
  graph: MindMapGraph,
  mode: "hierarchicalV" | "hierarchicalH" | "radial" | "balanced",
): MindMapGraph {
  const nodes = [...graph.nodes];
  if (!nodes.length) return graph;
  const roots = nodes.filter((n) => !graph.edges.some((e) => e.to === n.id));
  const root = roots[0] ?? nodes[0];
  const children = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = children.get(e.from) ?? [];
    list.push(e.to);
    children.set(e.from, list);
  }

  const placed = new Map<string, { x: number; y: number }>();

  if (mode === "radial") {
    const cx = 320;
    const cy = 240;
    placed.set(root.id, { x: cx, y: cy });
    const others = nodes.filter((n) => n.id !== root.id);
    others.forEach((n, i) => {
      const ang = (2 * Math.PI * i) / Math.max(others.length, 1);
      const r = 140 + Math.floor(i / 8) * 80;
      placed.set(n.id, { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
    });
  } else if (mode === "balanced") {
    const cols = Math.ceil(Math.sqrt(nodes.length));
    nodes.forEach((n, i) => {
      placed.set(n.id, {
        x: 100 + (i % cols) * 160,
        y: 80 + Math.floor(i / cols) * 100,
      });
    });
  } else {
    // BFS levels
    const level = new Map<string, number>();
    const queue = [root.id];
    level.set(root.id, 0);
    while (queue.length) {
      const id = queue.shift()!;
      for (const c of children.get(id) ?? []) {
        if (!level.has(c)) {
          level.set(c, (level.get(id) ?? 0) + 1);
          queue.push(c);
        }
      }
    }
    nodes.forEach((n) => {
      if (!level.has(n.id)) level.set(n.id, 0);
    });
    const byLevel = new Map<number, string[]>();
    for (const [id, lv] of level) {
      const arr = byLevel.get(lv) ?? [];
      arr.push(id);
      byLevel.set(lv, arr);
    }
    for (const [lv, ids] of byLevel) {
      ids.forEach((id, i) => {
        if (mode === "hierarchicalV") {
          placed.set(id, { x: 80 + i * 150, y: 60 + lv * 110 });
        } else {
          placed.set(id, { x: 80 + lv * 180, y: 60 + i * 90 });
        }
      });
    }
  }

  return {
    ...graph,
    nodes: nodes.map((n) => {
      const p = placed.get(n.id);
      return p ? { ...n, x: p.x, y: p.y } : n;
    }),
    edges: graph.edges.map((e) => ({ ...e, points: [] })),
  };
}

export function translateNodes(
  graph: MindMapGraph,
  ids: string[],
  dx: number,
  dy: number,
  snap: boolean,
  grid: number,
): MindMapGraph {
  const idSet = new Set(ids);
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      if (!idSet.has(n.id)) return n;
      return {
        ...n,
        x: snapValue(n.x + dx, grid, snap),
        y: snapValue(n.y + dy, grid, snap),
      };
    }),
    edges: graph.edges.map((e) => {
      if (!idSet.has(e.from) && !idSet.has(e.to)) return e;
      // move waypoints that belong to edges touching moved nodes
      if (!e.points?.length) return e;
      if (idSet.has(e.from) && idSet.has(e.to)) {
        return {
          ...e,
          points: e.points.map((p) => ({
            x: snapValue(p.x + dx, grid, snap),
            y: snapValue(p.y + dy, grid, snap),
          })),
        };
      }
      return e;
    }),
  };
}
