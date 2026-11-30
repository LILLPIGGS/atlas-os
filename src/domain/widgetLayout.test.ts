import { describe, expect, it } from "vitest";
import {
  clampRect,
  collide,
  compactVertical,
  parseLayout,
  resolveOverlaps,
  writeLayout,
} from "./widgetLayout";

describe("widgetLayout", () => {
  it("clampa retângulos na grade", () => {
    expect(clampRect({ x: -2, y: -1, w: 20, h: 1 })).toEqual({
      x: 0,
      y: 0,
      w: 12,
      h: 2,
    });
  });

  it("detecta colisão", () => {
    expect(collide({ x: 0, y: 0, w: 4, h: 2 }, { x: 3, y: 1, w: 4, h: 2 })).toBe(true);
    expect(collide({ x: 0, y: 0, w: 4, h: 2 }, { x: 4, y: 0, w: 4, h: 2 })).toBe(false);
  });

  it("persiste layout em configJson", () => {
    const json = writeLayout(null, { x: 2, y: 1, w: 4, h: 3 });
    expect(parseLayout(json, "md", 0)).toEqual({ x: 2, y: 1, w: 4, h: 3 });
  });

  it("empacota sem sobreposição sem colapsar gaps", () => {
    const result = resolveOverlaps(
      [
        { id: "a", rect: { x: 0, y: 0, w: 6, h: 2 } },
        { id: "b", rect: { x: 0, y: 0, w: 6, h: 2 } },
        { id: "c", rect: { x: 0, y: 8, w: 4, h: 2 } },
      ],
      "a",
    );
    const byId = Object.fromEntries(result.map((r) => [r.id, r.rect]));
    expect(collide(byId.a, byId.b)).toBe(false);
    // Gap intencional em y=8 preservado se não houver colisão
    expect(byId.c.y).toBe(8);
  });

  it("compacta verticalmente (helper opcional)", () => {
    const result = compactVertical([
      { id: "a", rect: { x: 0, y: 5, w: 4, h: 2 } },
      { id: "b", rect: { x: 4, y: 5, w: 4, h: 2 } },
    ]);
    expect(result.every((r) => r.rect.y === 0)).toBe(true);
  });
});
