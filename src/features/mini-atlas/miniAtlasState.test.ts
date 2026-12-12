/** Mini Atlas — geometria da janela, abas e persistência por perfil (funções puras). */
import { afterEach, describe, expect, it } from "vitest";
import { setStorageProfile } from "@/lib/profileStorage";
import {
  MAX_TABS,
  MIN_H,
  MIN_W,
  clampRect,
  closeTab,
  defaultState,
  deserialize,
  dockInset,
  loadState,
  moveRect,
  openTab,
  resizeRect,
  saveState,
  serialize,
  storageKey,
  toggle,
  touchRecent,
  type Edge,
} from "./miniAtlasState";

const vp = { w: 1400, h: 900 };

afterEach(() => setStorageProfile(null));

describe("geometria", () => {
  it("nunca deixa a janela sair totalmente da área visível", () => {
    const far = clampRect({ x: 5000, y: 5000, w: 500, h: 400 }, vp);
    expect(far.x).toBeLessThanOrEqual(vp.w - 120);
    expect(far.y).toBeLessThanOrEqual(vp.h - 40);
    const neg = clampRect({ x: -5000, y: -300, w: 500, h: 400 }, vp);
    expect(neg.x + neg.w).toBeGreaterThanOrEqual(120);
    expect(neg.y).toBe(0);
  });

  it("respeita o tamanho mínimo e nunca passa do tamanho da tela", () => {
    expect(clampRect({ x: 0, y: 0, w: 10, h: 10 }, vp)).toMatchObject({ w: MIN_W, h: MIN_H });
    expect(clampRect({ x: 0, y: 0, w: 9000, h: 9000 }, vp)).toMatchObject({ w: vp.w, h: vp.h });
  });

  it("tela menor (resolução alterada) reposiciona a janela", () => {
    const r = { x: 1300, y: 800, w: 460, h: 600 };
    const small = { w: 800, h: 600 };
    const c = clampRect(r, small);
    expect(c.x).toBeLessThanOrEqual(small.w - 120);
    expect(c.y).toBeLessThanOrEqual(small.h - 40);
    expect(c.h).toBeLessThanOrEqual(small.h);
  });

  it("redimensiona pelas 4 bordas e 4 cantos, com o lado oposto fixo", () => {
    const start = { x: 400, y: 200, w: 500, h: 400 };
    const cases: [Edge, number, number, Partial<typeof start>][] = [
      ["e", 50, 0, { x: 400, w: 550 }],
      ["s", 0, 60, { y: 200, h: 460 }],
      ["w", -40, 0, { x: 360, w: 540 }],
      ["n", 0, -30, { y: 170, h: 430 }],
      ["se", 20, 20, { w: 520, h: 420 }],
      ["nw", -10, -10, { x: 390, y: 190, w: 510, h: 410 }],
      ["ne", 10, -10, { x: 400, y: 190, w: 510, h: 410 }],
      ["sw", -10, 10, { x: 390, y: 200, w: 510, h: 410 }],
    ];
    for (const [edge, dx, dy, expected] of cases) expect(resizeRect(start, edge, dx, dy, vp), edge).toMatchObject(expected);
    // Encolher pela esquerda além do mínimo: largura mínima, borda direita parada.
    const shrunk = resizeRect(start, "w", 400, 0, vp);
    expect(shrunk.w).toBe(MIN_W);
    expect(shrunk.x + shrunk.w).toBe(start.x + start.w);
  });

  it("mover respeita os limites", () => {
    expect(moveRect({ x: 100, y: 100, w: 400, h: 400 }, 30, 40, vp)).toMatchObject({ x: 130, y: 140 });
    expect(moveRect({ x: 100, y: 100, w: 400, h: 400 }, 0, -500, vp).y).toBe(0);
  });
});

describe("abas e estados da janela", () => {
  it("atalho: fechado → abre com a aba de anotações; visível → oculta; oculto → mostra", () => {
    let s = defaultState(vp);
    s = toggle(s);
    expect(s.open).toBe(true);
    expect(s.tabs.map((t) => t.kind)).toEqual(["notes"]);
    s = toggle(s);
    expect(s.minimized).toBe(true);
    expect(s.tabs).toHaveLength(1);
    s = toggle(s);
    expect(s.minimized).toBe(false);
  });

  it("abrir um tipo existente ativa a mesma aba (sem duplicar) e navega se pedido", () => {
    let s = openTab(defaultState(vp), "ai");
    const id = s.activeTab;
    s = openTab(s, "notes");
    s = openTab(s, "ai", "/ai");
    expect(s.tabs.filter((t) => t.kind === "ai")).toHaveLength(1);
    expect(s.activeTab).toBe(id);
  });

  it("fechar uma aba ativa passa para a vizinha; limite de abas", () => {
    let s = defaultState(vp);
    for (const k of ["notes", "ai", "tools"] as const) s = openTab(s, k);
    s = closeTab(s, s.activeTab!);
    expect(s.tabs.map((t) => t.kind)).toEqual(["notes", "ai"]);
    expect(s.tabs.find((t) => t.id === s.activeTab)?.kind).toBe("ai");
    let many = defaultState(vp);
    for (const k of ["notes", "ai", "tools", "formulas", "library", "search", "exercises"] as const) many = openTab(many, k);
    expect(many.tabs.length).toBeLessThanOrEqual(MAX_TABS);
  });

  it("fixada na lateral, o Atlas principal recua a largura da janela; maximizada/oculta, não", () => {
    const s = { ...toggle(defaultState(vp)), dock: "right" as const };
    expect(dockInset(s)).toEqual({ left: 0, right: s.rect.w });
    expect(dockInset({ ...s, dock: "left" })).toEqual({ left: s.rect.w, right: 0 });
    expect(dockInset({ ...s, minimized: true })).toEqual({ left: 0, right: 0 });
    expect(dockInset({ ...s, maximized: true })).toEqual({ left: 0, right: 0 });
  });

  it("recentes: a ativa vai para o começo", () => {
    expect(touchRecent(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
  });
});

describe("persistência", () => {
  it("ida e volta preserva posição, tamanho, fixação, abas e caminhos", () => {
    let s = openTab(openTab(defaultState(vp), "notes", "/study/abc"), "formulas", "/formulas?q=area");
    s = { ...s, dock: "left", rect: { x: 10, y: 20, w: 500, h: 600 }, maximized: false };
    const back = deserialize(serialize(s), vp);
    expect(back).toMatchObject({ open: true, dock: "left", rect: { x: 10, y: 20, w: 500, h: 600 } });
    expect(back.tabs.map((t) => [t.kind, t.path])).toEqual([
      ["notes", "/study/abc"],
      ["formulas", "/formulas?q=area"],
    ]);
  });

  it("dados corrompidos ou maliciosos voltam ao padrão, sem caminhos externos", () => {
    expect(deserialize("{nao json", vp)).toEqual(defaultState(vp));
    const evil = JSON.stringify({ v: 1, open: true, tabs: [{ id: "x", kind: "ai", path: "//evil.example/x" }, { id: "y", kind: "nada", path: "/" }] });
    const s = deserialize(evil, vp);
    expect(s.tabs).toEqual([{ id: "x", kind: "ai", path: "/ai" }]);
  });

  it("cada perfil tem a sua chave: a conta B não vê as abas da conta A", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    setStorageProfile("11111111-1111-4111-8111-111111111111");
    const keyA = storageKey();
    saveState(openTab(defaultState(vp), "notes", "/study/segredo-da-conta-a"), storage);
    setStorageProfile("22222222-2222-4222-8222-222222222222");
    expect(storageKey()).not.toBe(keyA);
    expect(loadState(vp, storage).tabs).toEqual([]);
    setStorageProfile(null);
    expect(loadState(vp, storage).tabs).toEqual([]);
    setStorageProfile("11111111-1111-4111-8111-111111111111");
    expect(loadState(vp, storage).tabs[0].path).toBe("/study/segredo-da-conta-a");
  });
});
