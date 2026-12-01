import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";

const CONSTANTS = [
  { name: "c (luz)", value: 299_792_458, unit: "m/s" },
  { name: "g", value: 9.80665, unit: "m/s²" },
  { name: "e", value: Math.E, unit: "—" },
  { name: "π", value: Math.PI, unit: "—" },
  { name: "k (Boltzmann)", value: 1.380649e-23, unit: "J/K" },
  { name: "h (Planck)", value: 6.62607015e-34, unit: "J·s" },
  { name: "ε₀", value: 8.8541878128e-12, unit: "F/m" },
  { name: "μ₀", value: 1.25663706212e-6, unit: "N/A²" },
];

const BASES = [
  { id: "2", label: "Binário" },
  { id: "8", label: "Octal" },
  { id: "10", label: "Decimal" },
  { id: "16", label: "Hexadecimal" },
];

export function EngineeringExtrasPage() {
  const [baseIn, setBaseIn] = useState("10");
  const [baseOut, setBaseOut] = useState("2");
  const [baseVal, setBaseVal] = useState("42");
  const [baseResult, setBaseResult] = useState("");

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Conversor de bases</h2>
        <div className="grid gap-2 sm:grid-cols-2">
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
        <Field label="Valor" className="mt-2">
          <Input value={baseVal} onChange={(e) => setBaseVal(e.target.value)} />
        </Field>
        <div className="mt-2 flex gap-2">
          <Button
            variant="primary"
            onClick={() => {
              try {
                const n = parseInt(baseVal.trim(), Number(baseIn));
                if (!Number.isFinite(n)) throw new Error("inválido");
                setBaseResult(n.toString(Number(baseOut)).toUpperCase());
              } catch {
                setBaseResult("Erro");
              }
            }}
          >
            Converter
          </Button>
          <div className="rounded-md bg-[var(--color-bg-soft)] px-3 py-2 font-mono text-sm">
            {baseResult || "—"}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Constantes</h2>
        <ul className="space-y-1 text-sm">
          {CONSTANTS.map((c) => (
            <li
              key={c.name}
              className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--color-bg-soft)]"
            >
              <span>{c.name}</span>
              <button
                type="button"
                className="font-mono text-xs text-[var(--color-accent)]"
                title="Copiar"
                onClick={() => void navigator.clipboard.writeText(String(c.value))}
              >
                {c.value} {c.unit}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
