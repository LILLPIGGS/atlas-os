import { describe, expect, it } from "vitest";
import {
  createEdge,
  createNode,
  deleteEdge,
  deleteNode,
  parseGraph,
  reconnectEdge,
  sanitizeEdges,
  stringifyGraph,
  updateNode,
} from "./mindMapGraph";

describe("mindMapGraph", () => {
  it("parseGraph tolerates JSON inválido e normaliza defaults", () => {
    expect(parseGraph("not-json")).toEqual({ nodes: [], edges: [] });
    const g = parseGraph(
      JSON.stringify({
        nodes: [{ id: "a", x: 10, y: 20, label: "A" }],
        edges: [{ id: "e1", from: "a", to: "missing" }],
      }),
    );
    expect(g.nodes).toHaveLength(1);
    expect(g.nodes[0].color).toBeTruthy();
    expect(g.nodes[0].shape).toBe("rounded");
    expect(g.edges).toHaveLength(0);
  });

  it("deleteNode remove só arestas do nó", () => {
    const a = createNode({ x: 0, y: 0, label: "A", id: "a" });
    const b = createNode({ x: 1, y: 1, label: "B", id: "b" });
    const c = createNode({ x: 2, y: 2, label: "C", id: "c" });
    const e1 = createEdge("a", "b");
    const e2 = createEdge("b", "c");
    const next = deleteNode({ nodes: [a, b, c], edges: [e1, e2] }, "b");
    expect(next.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(next.edges).toHaveLength(0);
  });

  it("deleteEdge e reconnectEdge funcionam", () => {
    const a = createNode({ x: 0, y: 0, id: "a" });
    const b = createNode({ x: 1, y: 1, id: "b" });
    const c = createNode({ x: 2, y: 2, id: "c" });
    const e = { id: "e1", from: "a", to: "b", width: 2 };
    let g = reconnectEdge({ nodes: [a, b, c], edges: [e] }, "e1", "to", "c");
    expect(g.edges[0]).toMatchObject({ from: "a", to: "c" });
    g = deleteEdge(g, "e1");
    expect(g.edges).toHaveLength(0);
  });

  it("sanitizeEdges remove self-loops e órfãs", () => {
    const nodes = [createNode({ x: 0, y: 0, id: "a" })];
    const edges = sanitizeEdges(nodes, [
      { id: "1", from: "a", to: "a" },
      { id: "2", from: "a", to: "z" },
    ]);
    expect(edges).toHaveLength(0);
  });

  it("stringifyGraph round-trip preserva estilo", () => {
    const node = updateNode(
      { nodes: [createNode({ x: 5, y: 6, id: "n1", label: "X" })], edges: [] },
      "n1",
      { color: "#112233", textColor: "#eee", borderColor: "#000", shape: "oval" },
    ).nodes[0];
    const edge = { id: "e", from: "n1", to: "n1", color: "#ff0", width: 4 };
    // self-loop must be dropped
    const json = stringifyGraph({ nodes: [node], edges: [edge] });
    const again = parseGraph(json);
    expect(again.nodes[0]).toMatchObject({
      label: "X",
      color: "#112233",
      shape: "oval",
    });
    expect(again.edges).toHaveLength(0);
  });
});
