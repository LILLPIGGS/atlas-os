import { useMemo, useState } from "react";
import { Calculator, Ruler } from "lucide-react";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";

const CONSTANTS = [
  { name: "c (luz)", value: 299_792_458, unit: "m/s" },
  { name: "g", value: 9.80665, unit: "m/s²" },
  { name: "e", value: Math.E, unit: "—" },
  { name: "π", value: Math.PI, unit: "—" },
  { name: "k (Boltzmann)", value: 1.380649e-23, unit: "J/K" },
  { name: "h (Planck)", value: 6.62607015e-34, unit: "J·s" },
];

const LENGTH: Record<string, number> = {
  m: 1,
  km: 1000,
  cm: 0.01,
  mm: 0.001,
  in: 0.0254,
  ft: 0.3048,
};

const BASES = [
  { id: "2", label: "Binário" },
  { id: "8", label: "Octal" },
  { id: "10", label: "Decimal" },
  { id: "16", label: "Hexadecimal" },
];

export function EngineeringToolsPage() {
  const [expr, setExpr] = useState("2 * (3 + 4)");
  const [calcOut, setCalcOut] = useState<string>("");
  const [calcErr, setCalcErr] = useState<string>("");

  const [lenVal, setLenVal] = useState("1");
  const [fromU, setFromU] = useState("m");
  const [toU, setToU] = useState("cm");

  const [baseIn, setBaseIn] = useState("10");
  const [baseOut, setBaseOut] = useState("2");
  const [baseVal, setBaseVal] = useState("42");
  const [baseResult, setBaseResult] = useState("");

  const lengthResult = useMemo(() => {
    const n = Number(lenVal);
    if (!Number.isFinite(n)) return "—";
    const meters = n * (LENGTH[fromU] ?? 1);
    return String(meters / (LENGTH[toU] ?? 1));
  }, [lenVal, fromU, toU]);

  const safeEval = (raw: string) => {
    setCalcErr("");
    try {
      const cleaned = raw.replace(/[^0-9+\-*/().,eE\s]/g, "");
      if (!cleaned.trim()) throw new Error("Expressão vazia");
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${cleaned});`)();
      if (typeof result !== "number" || !Number.isFinite(result)) {
        throw new Error("Resultado inválido");
      }
      setCalcOut(String(result));
    } catch (e) {
      setCalcOut("");
      setCalcErr(e instanceof Error ? e.message : "Erro na expressão");
    }
  };

  const convertBase = () => {
    try {
      const n = parseInt(baseVal.trim(), Number(baseIn));
      if (!Number.isFinite(n)) throw new Error("Valor inválido");
      setBaseResult(n.toString(Number(baseOut)).toUpperCase());
    } catch {
      setBaseResult("Erro");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <BackButton fallbackTo="/" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <Calculator size={22} /> Ferramentas de engenharia
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Calculadora, conversões e constantes — com validação básica das operações.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Calculadora científica (básica)</h2>
        <Field label="Expressão">
          <Input value={expr} onChange={(e) => setExpr(e.target.value)} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => safeEval(expr)}>
            Calcular
          </Button>
          {calcOut && <span className="self-center text-sm">= {calcOut}</span>}
          {calcErr && (
            <span className="self-center text-sm text-[var(--color-danger)]">{calcErr}</span>
          )}
        </div>
        <p className="mt-2 text-xs text-[var(--color-text-faint)]">
          Aceita +, −, *, /, parênteses e notação científica. Caracteres inválidos são rejeitados.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Ruler size={16} /> Conversor de unidades (comprimento)
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Valor">
            <Input value={lenVal} onChange={(e) => setLenVal(e.target.value)} />
          </Field>
          <Field label="De">
            <Select value={fromU} onChange={(e) => setFromU(e.target.value)}>
              {Object.keys(LENGTH).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Para">
            <Select value={toU} onChange={(e) => setToU(e.target.value)}>
              {Object.keys(LENGTH).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="mt-3 text-sm">
          Resultado: <strong>{lengthResult}</strong> {toU}
        </p>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Conversor de bases</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Valor">
            <Input value={baseVal} onChange={(e) => setBaseVal(e.target.value)} />
          </Field>
          <Field label="De">
            <Select value={baseIn} onChange={(e) => setBaseIn(e.target.value)}>
              {BASES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Para">
            <Select value={baseOut} onChange={(e) => setBaseOut(e.target.value)}>
              {BASES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Button onClick={convertBase}>Converter</Button>
          {baseResult && <span className="font-mono text-sm">{baseResult}</span>}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Constantes físicas</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {CONSTANTS.map((c) => (
            <li
              key={c.name}
              className="rounded-lg bg-[var(--color-bg-soft)] px-3 py-2 text-sm"
            >
              <div className="font-medium">{c.name}</div>
              <div className="font-mono text-xs text-[var(--color-text-muted)]">
                {c.value} {c.unit}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
