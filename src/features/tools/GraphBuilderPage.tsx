import { useEffect, useMemo, useRef, useState } from "react";
import { create, all } from "mathjs";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/services/api";
import type { SavedGraph } from "@/services/db/browserV40";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

const math = create(all, {});

type FnRow = { id: string; expr: string; color: string };
type Point = { x: number; y: number };
type Series = { id: string; name: string; color: string; connected: boolean; points: Point[] };

type Payload = {
  mode: "functions" | "table" | "bars";
  title: string;
  xLabel: string;
  yLabel: string;
  showGrid: boolean;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  functions: FnRow[];
  series: Series[];
};

const COLORS = ["#5b8def", "#22c55e", "#e6b84d", "#e36d6d", "#a78bfa", "#06b6d4"];

function emptyPayload(): Payload {
  return {
    mode: "functions",
    title: "Gráfico",
    xLabel: "x",
    yLabel: "y",
    showGrid: true,
    xMin: -10,
    xMax: 10,
    yMin: -10,
    yMax: 10,
    functions: [{ id: crypto.randomUUID(), expr: "sin(x)", color: COLORS[0] }],
    series: [
      {
        id: crypto.randomUUID(),
        name: "Série 1",
        color: COLORS[1],
        connected: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 2 },
          { x: 2, y: 1.5 },
        ],
      },
    ],
  };
}

function evalFn(expr: string, x: number): number | null {
  try {
    const v = math.evaluate(expr, { x, pi: Math.PI, e: Math.E });
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    return v;
  } catch {
    return null;
  }
}

export function GraphBuilderPage() {
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [payload, setPayload] = useState<Payload>(emptyPayload);
  const [saved, setSaved] = useState<SavedGraph[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panZoom, setPanZoom] = useState({ scale: 1, ox: 0, oy: 0 });

  const reloadSaved = async () => setSaved(await api.listSavedGraphs());
  useEffect(() => {
    void reloadSaved();
  }, []);

  // Plot functions on canvas
  useEffect(() => {
    if (payload.mode !== "functions") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--color-bg-soft").trim() || "#1b2230";
    const grid = getComputedStyle(document.documentElement).getPropertyValue("--color-border").trim() || "#2a3344";
    const text = getComputedStyle(document.documentElement).getPropertyValue("--color-text-muted").trim() || "#93a0b5";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const xMin = payload.xMin;
    const xMax = payload.xMax;
    const yMin = payload.yMin;
    const yMax = payload.yMax;
    const sx = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
    const sy = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

    if (payload.showGrid) {
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      for (let x = Math.ceil(xMin); x <= xMax; x++) {
        ctx.beginPath();
        ctx.moveTo(sx(x), 0);
        ctx.lineTo(sx(x), h);
        ctx.stroke();
      }
      for (let y = Math.ceil(yMin); y <= yMax; y++) {
        ctx.beginPath();
        ctx.moveTo(0, sy(y));
        ctx.lineTo(w, sy(y));
        ctx.stroke();
      }
    }
    // axes
    ctx.strokeStyle = text;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx(0), 0);
    ctx.lineTo(sx(0), h);
    ctx.moveTo(0, sy(0));
    ctx.lineTo(w, sy(0));
    ctx.stroke();

    const step = (xMax - xMin) / w;
    for (const fn of payload.functions) {
      ctx.strokeStyle = fn.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let drawing = false;
      for (let px = 0; px < w; px++) {
        const x = xMin + px * step;
        const y = evalFn(fn.expr, x);
        if (y == null || y < yMin - 50 || y > yMax + 50) {
          drawing = false;
          continue;
        }
        const yy = sy(y);
        if (!drawing) {
          ctx.moveTo(px, yy);
          drawing = true;
        } else ctx.lineTo(px, yy);
      }
      ctx.stroke();
    }

    ctx.fillStyle = text;
    ctx.font = "12px sans-serif";
    ctx.fillText(payload.title, 12, 18);
    ctx.fillText(payload.xLabel, w - 24, h - 8);
    ctx.fillText(payload.yLabel, 8, 36);
  }, [payload, panZoom]);

  const tableChartData = useMemo(() => {
    const map = new Map<number, Record<string, number>>();
    for (const s of payload.series) {
      for (const p of s.points) {
        const row = map.get(p.x) ?? { x: p.x };
        row[s.name] = p.y;
        map.set(p.x, row);
      }
    }
    return [...map.values()].sort((a, b) => a.x - b.x);
  }, [payload.series]);

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      toast.push("Exporte PNG no modo funções", "error");
      return;
    }
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${payload.title || "grafico"}.png`;
    a.click();
  };

  const exportCsv = () => {
    const lines = ["serie,x,y"];
    for (const s of payload.series) {
      for (const p of s.points) lines.push(`${JSON.stringify(s.name)},${p.x},${p.y}`);
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${payload.title || "tabela"}.csv`;
    a.click();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
      <div className="space-y-2">
        <Button
          variant="primary"
          className="w-full"
          onClick={async () => {
            const row = await api.createSavedGraph({
              title: payload.title || "Gráfico",
              kind: payload.mode,
              payloadJson: JSON.stringify(payload),
            });
            setActiveId((row as SavedGraph).id);
            toast.push("Gráfico salvo");
            await reloadSaved();
          }}
        >
          Salvar gráfico
        </Button>
        {activeId && (
          <Button
            className="w-full"
            onClick={async () => {
              await api.updateSavedGraph(activeId, {
                title: payload.title,
                kind: payload.mode,
                payloadJson: JSON.stringify(payload),
              });
              toast.push("Atualizado");
              await reloadSaved();
            }}
          >
            Atualizar atual
          </Button>
        )}
        <ul className="max-h-64 space-y-1 overflow-auto text-sm">
          {saved.map((g) => (
            <li key={g.id} className="flex gap-1">
              <button
                type="button"
                className="flex-1 truncate rounded-md px-2 py-1.5 text-left hover:bg-[var(--color-bg-soft)]"
                onClick={() => {
                  try {
                    setPayload({ ...emptyPayload(), ...JSON.parse(g.payloadJson) });
                    setActiveId(g.id);
                  } catch {
                    toast.push("Payload inválido", "error");
                  }
                }}
              >
                {g.title}
              </button>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  await api.deleteSavedGraph(g.id);
                  if (activeId === g.id) setActiveId(null);
                  await reloadSaved();
                }}
              >
                ×
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <div className="grid gap-2 md:grid-cols-4">
          <Field label="Título">
            <Input
              value={payload.title}
              onChange={(e) => setPayload({ ...payload, title: e.target.value })}
            />
          </Field>
          <Field label="Modo">
            <Select
              value={payload.mode}
              onChange={(e) =>
                setPayload({ ...payload, mode: e.target.value as Payload["mode"] })
              }
            >
              <option value="functions">Funções</option>
              <option value="table">Tabela / linhas</option>
              <option value="bars">Barras</option>
            </Select>
          </Field>
          <Field label="Eixo X">
            <Input
              value={payload.xLabel}
              onChange={(e) => setPayload({ ...payload, xLabel: e.target.value })}
            />
          </Field>
          <Field label="Eixo Y">
            <Input
              value={payload.yLabel}
              onChange={(e) => setPayload({ ...payload, yLabel: e.target.value })}
            />
          </Field>
        </div>

        {payload.mode === "functions" && (
          <>
            <div className="flex flex-wrap gap-2">
              {(["xMin", "xMax", "yMin", "yMax"] as const).map((k) => (
                <Field key={k} label={k}>
                  <Input
                    type="number"
                    className="w-24"
                    value={payload[k]}
                    onChange={(e) =>
                      setPayload({ ...payload, [k]: Number(e.target.value) })
                    }
                  />
                </Field>
              ))}
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input
                  type="checkbox"
                  checked={payload.showGrid}
                  onChange={(e) => setPayload({ ...payload, showGrid: e.target.checked })}
                />
                Grade
              </label>
              <div className="flex items-end gap-1 pb-1">
                <Button size="sm" onClick={() => setPanZoom({ scale: 1, ox: 0, oy: 0 })}>
                  Reset view
                </Button>
                <Button size="sm" onClick={exportPng}>
                  PNG
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {payload.functions.map((fn, i) => (
                <div key={fn.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--color-text-muted)]">y=</span>
                  <Input
                    className="max-w-xs font-mono"
                    value={fn.expr}
                    onChange={(e) => {
                      const functions = [...payload.functions];
                      functions[i] = { ...fn, expr: e.target.value };
                      setPayload({ ...payload, functions });
                    }}
                  />
                  <input
                    type="color"
                    value={fn.color}
                    onChange={(e) => {
                      const functions = [...payload.functions];
                      functions[i] = { ...fn, color: e.target.value };
                      setPayload({ ...payload, functions });
                    }}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      setPayload({
                        ...payload,
                        functions: payload.functions.filter((f) => f.id !== fn.id),
                      })
                    }
                  >
                    Remover
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                onClick={() =>
                  setPayload({
                    ...payload,
                    functions: [
                      ...payload.functions,
                      {
                        id: crypto.randomUUID(),
                        expr: "x^2",
                        color: COLORS[payload.functions.length % COLORS.length],
                      },
                    ],
                  })
                }
              >
                + Função
              </Button>
            </div>
            <canvas
              ref={canvasRef}
              width={900}
              height={420}
              className="w-full rounded-xl border border-[var(--color-border)]"
              onWheel={(e) => {
                e.preventDefault();
                const factor = e.deltaY > 0 ? 1.1 : 0.9;
                setPayload((p) => {
                  const mx = (p.xMin + p.xMax) / 2;
                  const my = (p.yMin + p.yMax) / 2;
                  const hx = ((p.xMax - p.xMin) / 2) * factor;
                  const hy = ((p.yMax - p.yMin) / 2) * factor;
                  return { ...p, xMin: mx - hx, xMax: mx + hx, yMin: my - hy, yMax: my + hy };
                });
              }}
            />
          </>
        )}

        {(payload.mode === "table" || payload.mode === "bars") && (
          <>
            <div className="flex gap-2">
              <Button size="sm" onClick={exportCsv}>
                Exportar CSV
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  const text = await navigator.clipboard.readText().catch(() => "");
                  const rows = text
                    .trim()
                    .split(/\r?\n/)
                    .map((l) => l.split(/[\t,;]/).map((c) => c.trim()))
                    .filter((r) => r.length >= 2);
                  const points = rows
                    .map((r) => ({ x: Number(r[0]), y: Number(r[1]) }))
                    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
                  if (!points.length) {
                    toast.push("Cole uma tabela x,y da área de transferência", "error");
                    return;
                  }
                  const series = [...payload.series];
                  series[0] = {
                    ...(series[0] ?? {
                      id: crypto.randomUUID(),
                      name: "Colado",
                      color: COLORS[0],
                      connected: true,
                      points: [],
                    }),
                    points,
                  };
                  setPayload({ ...payload, series });
                  toast.push(`${points.length} pontos colados`);
                }}
              >
                Colar tabela
              </Button>
            </div>
            {payload.series.map((s, si) => (
              <div key={s.id} className="rounded-lg border border-[var(--color-border-subtle)] p-2">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Input
                    className="max-w-[160px]"
                    value={s.name}
                    onChange={(e) => {
                      const series = [...payload.series];
                      series[si] = { ...s, name: e.target.value };
                      setPayload({ ...payload, series });
                    }}
                  />
                  <input
                    type="color"
                    value={s.color}
                    onChange={(e) => {
                      const series = [...payload.series];
                      series[si] = { ...s, color: e.target.value };
                      setPayload({ ...payload, series });
                    }}
                  />
                  <label className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={s.connected}
                      onChange={(e) => {
                        const series = [...payload.series];
                        series[si] = { ...s, connected: e.target.checked };
                        setPayload({ ...payload, series });
                      }}
                    />
                    Conectar
                  </label>
                  <Button
                    size="sm"
                    onClick={() => {
                      const series = [...payload.series];
                      series[si] = {
                        ...s,
                        points: [...s.points, { x: s.points.length, y: 0 }],
                      };
                      setPayload({ ...payload, series });
                    }}
                  >
                    + ponto
                  </Button>
                </div>
                <div className="max-h-40 space-y-1 overflow-auto">
                  {s.points.map((p, pi) => (
                    <div key={pi} className="flex gap-1">
                      <Input
                        type="number"
                        className="w-24"
                        value={p.x}
                        onChange={(e) => {
                          const series = [...payload.series];
                          const points = [...s.points];
                          points[pi] = { ...p, x: Number(e.target.value) };
                          series[si] = { ...s, points };
                          setPayload({ ...payload, series });
                        }}
                      />
                      <Input
                        type="number"
                        className="w-24"
                        value={p.y}
                        onChange={(e) => {
                          const series = [...payload.series];
                          const points = [...s.points];
                          points[pi] = { ...p, y: Number(e.target.value) };
                          series[si] = { ...s, points };
                          setPayload({ ...payload, series });
                        }}
                      />
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          const series = [...payload.series];
                          series[si] = {
                            ...s,
                            points: s.points.filter((_, i) => i !== pi),
                          };
                          setPayload({ ...payload, series });
                        }}
                      >
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="h-[360px] rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-2">
              <ResponsiveContainer width="100%" height="100%">
                {payload.mode === "bars" ? (
                  <BarChart data={tableChartData}>
                    {payload.showGrid && <CartesianGrid strokeDasharray="3 3" />}
                    <XAxis dataKey="x" label={{ value: payload.xLabel, position: "insideBottom" }} />
                    <YAxis label={{ value: payload.yLabel, angle: -90, position: "insideLeft" }} />
                    <Tooltip />
                    <Legend />
                    {payload.series.map((s) => (
                      <Bar key={s.id} dataKey={s.name} fill={s.color} />
                    ))}
                  </BarChart>
                ) : payload.series.every((s) => !s.connected) ? (
                  <ScatterChart>
                    {payload.showGrid && <CartesianGrid strokeDasharray="3 3" />}
                    <XAxis type="number" dataKey="x" name={payload.xLabel} />
                    <YAxis type="number" dataKey="y" name={payload.yLabel} />
                    <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                    <Legend />
                    {payload.series.map((s) => (
                      <Scatter key={s.id} name={s.name} data={s.points} fill={s.color} />
                    ))}
                  </ScatterChart>
                ) : (
                  <LineChart data={tableChartData}>
                    {payload.showGrid && <CartesianGrid strokeDasharray="3 3" />}
                    <XAxis dataKey="x" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    {payload.series.map((s) => (
                      <Line
                        key={s.id}
                        type="monotone"
                        dataKey={s.name}
                        stroke={s.color}
                        dot
                        connectNulls={false}
                      />
                    ))}
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
