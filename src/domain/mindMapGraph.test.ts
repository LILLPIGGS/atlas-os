import { describe, expect, it } from "vitest";
import {
  alignNodes,
  autoLayout,
  createEdge,
  createNode,
  deleteEdge,
  deleteNode,
  edgePath,
  parseGraph,
  snapValue,
  stringifyGraph,
} from "./mindMapGraph";

describe("mindMapGraph 0.4.5", () => {
  it("parseGraph aceita mapas antigos sem meta/style", () => {
    const g = parseGraph(
      JSON.stringify({
        nodes: [{ id: "a", x: 10, y: 20, label: "A" }],
        edges: [{ id: "e1", from: "a", to: "b" }],
      }),
    );
    expect(g.nodes[0].shape).toBe("rounded");
    expect(g.edges).toHaveLength(0);
    expect(g.meta?.defaultEdgeStyle).toBe("orthogonal");
  });

  it("deleteNode remove só arestas do nó", () => {
    const a = createNode({ x: 0, y: 0, id: "a" });
    const b = createNode({ x: 1, y: 1, id: "b" });
    const c = createNode({ x: 2, y: 2, id: "c" });
    const next = deleteNode(
      { nodes: [a, b, c], edges: [createEdge("a", "b"), createEdge("b", "c")] },
      "b",
    );
    expect(next.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(next.edges).toHaveLength(0);
  });

  it("edgePath gera retas, curvas e ortogonais", () => {
    const a = createNode({ x: 0, y: 0, id: "a" });
    const b = createNode({ x: 100, y: 80, id: "b" });
    expect(edgePath(a, b, { id: "1", from: "a", to: "b", style: "straight" })).toContain("L");
    expect(edgePath(a, b, { id: "2", from: "a", to: "b", style: "curve" })).toContain("Q");
    expect(edgePath(a, b, { id: "3", from: "a", to: "b", style: "orthogonal" })).toMatch(/M /);
  });

  it("alignNodes e autoLayout repositionam sem perder nós", () => {
    const nodes = [
      createNode({ x: 10, y: 10, id: "a" }),
      createNode({ x: 50, y: 80, id: "b" }),
      createNode({ x: 90, y: 20, id: "c" }),
    ];
    const edges = [createEdge("a", "b"), createEdge("a", "c")];
    const aligned = alignNodes({ nodes, edges }, ["a", "b", "c"], "centerX");
    expect(new Set(aligned.nodes.map((n) => n.x)).size).toBe(1);
    const laid = autoLayout({ nodes, edges }, "hierarchicalV");
    expect(laid.nodes).toHaveLength(3);
  });

  it("snapValue e round-trip preservam estilo de aresta", () => {
    expect(snapValue(23, 20, true)).toBe(20);
    expect(snapValue(23, 20, false)).toBe(23);
    const node = createNode({ x: 5, y: 6, id: "n1" });
    const edge = createEdge("n1", "n2", { style: "curve" });
    const json = stringifyGraph({
      nodes: [node, createNode({ x: 1, y: 1, id: "n2" })],
      edges: [edge],
      meta: { defaultEdgeStyle: "curve", grid: false, snap: false },
    });
    const again = parseGraph(json);
    expect(again.edges[0].style).toBe("curve");
    expect(again.meta?.grid).toBe(false);
  });

  it("deleteEdge funciona", () => {
    const g = deleteEdge(
      {
        nodes: [createNode({ x: 0, y: 0, id: "a" }), createNode({ x: 1, y: 1, id: "b" })],
        edges: [{ id: "e1", from: "a", to: "b" }],
      },
      "e1",
    );
    expect(g.edges).toHaveLength(0);
  });
});
