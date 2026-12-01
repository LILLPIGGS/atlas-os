import { useMemo, useState } from "react";
import { Field, Input, Select } from "@/components/ui/Input";
import {
  CATEGORY_LABELS,
  type UnitCategory,
  UNITS,
  convert,
} from "@/domain/unitConversions";

export function UnitConverterPage() {
  const categories = Object.keys(CATEGORY_LABELS) as UnitCategory[];
  const [category, setCategory] = useState<UnitCategory>("length");
  const units = UNITS[category];
  const [fromId, setFromId] = useState(units[0]?.id ?? "");
  const [toId, setToId] = useState(units[1]?.id ?? units[0]?.id ?? "");
  const [value, setValue] = useState("1");

  const result = useMemo(() => {
    const n = Number(value);
    try {
      if (!Number.isFinite(n)) return { ok: false as const, text: "Valor inválido" };
      const out = convert(category, n, fromId, toId);
      return { ok: true as const, text: String(out) };
    } catch (e) {
      return { ok: false as const, text: e instanceof Error ? e.message : "Erro" };
    }
  }, [category, value, fromId, toId]);

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
      <div>
        <h2 className="text-lg font-semibold">Conversor de unidades</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Conversão imediata com prefixos SI e temperaturas.
        </p>
      </div>
      <Field label="Categoria">
        <Select
          value={category}
          onChange={(e) => {
            const c = e.target.value as UnitCategory;
            setCategory(c);
            const u = UNITS[c];
            setFromId(u[0]?.id ?? "");
            setToId(u[1]?.id ?? u[0]?.id ?? "");
          }}
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="De">
          <Select value={fromId} onChange={(e) => setFromId(e.target.value)}>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Para">
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Valor">
        <Input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" />
      </Field>
      <div
        className={`rounded-lg px-3 py-3 font-mono text-lg ${
          result.ok ? "bg-[var(--color-bg-soft)]" : "bg-[var(--color-danger)]/10 text-[var(--color-danger)]"
        }`}
      >
        {result.text}
      </div>
    </div>
  );
}
