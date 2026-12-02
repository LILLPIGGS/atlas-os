import { useDeferredValue, useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { calculatorById, searchCalculators } from "@/domain/calc/catalog";
import { solveFormula } from "@/domain/calc/formula";
import { QUANTITIES, type QuantityId } from "@/domain/calc/units";
import {
  CATEGORY_NAMES,
  type CalcCategory,
  type CalcResult,
  type CalculatorDef,
  type CustomCalc,
  type FieldDef,
  type FieldOption,
  type FormulaCalc,
} from "@/domain/calc/types";
import { cn } from "@/lib/utils";

const CATEGORIES = Object.keys(CATEGORY_NAMES) as CalcCategory[];

export function CalculationsPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CalcCategory | null>(null);
  const results = useMemo(() => searchCalculators(query, category), [query, category]);
  const selectedId = params.get("calc");
  const selected = selectedId ? calculatorById(selectedId) : undefined;

  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("calc", id);
    setParams(next, { replace: true });
  };

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(220px,300px)_1fr]">
      <aside className="space-y-3" aria-label="Lista de calculadoras">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar: nome, grandeza ou fórmula (ex.: V = R I)"
          aria-label="Buscar calculadora"
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por categoria">
          <Chip active={category === null} onClick={() => setCategory(null)}>
            Todas
          </Chip>
          {CATEGORIES.map((c) => (
            <Chip key={c} active={category === c} onClick={() => setCategory(category === c ? null : c)}>
              {CATEGORY_NAMES[c]}
            </Chip>
          ))}
        </div>
        <p className="text-xs text-[var(--color-text-faint)]" aria-live="polite">
          {results.length} calculadora{results.length === 1 ? "" : "s"}
        </p>
        {results.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma calculadora encontrada. Tente outro termo.</p>
        ) : (
          <ul className="max-h-[65vh] space-y-0.5 overflow-y-auto pr-1">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => select(c.id)}
                  aria-current={c.id === selectedId ? "true" : undefined}
                  className={cn(
                    "w-full rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                    c.id === selectedId
                      ? "bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                      : "hover:bg-[var(--color-bg-soft)]",
                  )}
                >
                  {c.name}
                  <span className="block text-[11px] text-[var(--color-text-faint)]">
                    {c.categories.map((k) => CATEGORY_NAMES[k]).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className="min-w-0 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        {selected ? (
          <CalculatorView key={selected.id} def={selected} />
        ) : (
          <div className="space-y-2 text-sm text-[var(--color-text-muted)]">
            <h2 className="text-lg font-semibold text-[var(--color-text)]">Cálculos</h2>
            <p>
              Escolha uma calculadora na lista. Cada uma mostra a fórmula, deixa escolher o que calcular e as unidades,
              e explica o resultado passo a passo.
            </p>
            <p>
              Tudo é calculado localmente e de forma determinística — sem IA e sem executar código digitado. Quando um
              cálculo não é suportado, a ferramenta avisa em vez de inventar um resultado.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
        active
          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
          : "border-[var(--color-border-subtle)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]",
      )}
    >
      {children}
    </button>
  );
}

function CalculatorView({ def }: { def: CalculatorDef }) {
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">{def.name}</h2>
        <p className="text-sm text-[var(--color-text-muted)]">{def.description}</p>
        {def.formula && (
          <div className="overflow-x-auto" data-testid="calc-formula">
            <Markdown content={`$$${def.formula}$$`} />
          </div>
        )}
      </header>
      {def.kind === "formula" ? <FormulaView def={def} /> : <CustomView def={def} />}
      {def.conditions && def.conditions.length > 0 && (
        <div className="rounded-md bg-[var(--color-bg-soft)] p-3 text-xs text-[var(--color-text-muted)]">
          <p className="mb-1 font-medium">Condições de aplicação</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {def.conditions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---- calculadoras de fórmula ----------------------------------------------------------------

function defaultUnit(q: QuantityId) {
  return QUANTITIES[q].default;
}

function FormulaView({ def }: { def: FormulaCalc }) {
  const unknowns = Object.keys(def.solvers);
  const [unknown, setUnknown] = useState(unknowns[0]);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(def.vars.map((v) => [v.id, v.default ?? ""])),
  );
  const [units, setUnits] = useState<Record<string, string>>(() =>
    Object.fromEntries(def.vars.map((v) => [v.id, defaultUnit(v.quantity)])),
  );
  const groupName = useId();
  const target = def.vars.find((v) => v.id === unknown)!;
  const inputs = def.vars.filter((v) => v.id !== unknown);
  const deferred = useDeferredValue({ values, units, unknown });

  const { missing, result } = useMemo(() => {
    const missing = def.vars
      .filter((v) => v.id !== deferred.unknown && !(deferred.values[v.id] ?? "").trim())
      .map((v) => v.label);
    const result: CalcResult | null = missing.length
      ? null
      : solveFormula(def, {
          values: deferred.values,
          units: deferred.units,
          unknown: deferred.unknown,
          outUnit: deferred.units[deferred.unknown],
        });
    return { missing, result };
  }, [def, deferred]);

  return (
    <div className="space-y-4">
      {unknowns.length > 1 && (
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-[var(--color-text-muted)]">Calcular</legend>
          <div className="flex flex-wrap gap-2">
            {unknowns.map((id) => {
              const v = def.vars.find((x) => x.id === id)!;
              return (
                <label
                  key={id}
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm",
                    unknown === id ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]" : "border-[var(--color-border-subtle)]",
                  )}
                >
                  <input type="radio" name={groupName} value={id} checked={unknown === id} onChange={() => setUnknown(id)} />
                  {v.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {inputs.map((v) => (
          <NumberWithUnit
            key={v.id}
            id={`${def.id}-${v.id}`}
            label={v.label}
            quantity={v.quantity}
            value={values[v.id] ?? ""}
            unit={units[v.id]}
            onValue={(x) => setValues((s) => ({ ...s, [v.id]: x }))}
            onUnit={(x) => setUnits((s) => ({ ...s, [v.id]: x }))}
          />
        ))}
        {QUANTITIES[target.quantity].units.length > 1 && (
          <UnitSelect
            id={`${def.id}-out`}
            label={`Resultado (${target.label}) em`}
            quantity={target.quantity}
            unit={units[target.id]}
            onUnit={(x) => setUnits((s) => ({ ...s, [target.id]: x }))}
          />
        )}
      </div>
      <ResultView result={result} missing={missing} />
    </div>
  );
}

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-[var(--color-text-muted)]">
      {children}
    </label>
  );
}

function UnitSelect({ id, label, quantity, unit, onUnit }: { id: string; label: string; quantity: QuantityId; unit?: string; onUnit: (u: string) => void }) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select id={id} value={unit ?? defaultUnit(quantity)} onChange={(e) => onUnit(e.target.value)}>
        {QUANTITIES[quantity].units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

function NumberWithUnit(props: {
  id: string;
  label: string;
  quantity?: QuantityId;
  value: string;
  unit?: string;
  placeholder?: string;
  help?: string;
  onValue: (v: string) => void;
  onUnit: (u: string) => void;
}) {
  const { id, label, quantity, value, unit, onValue, onUnit } = props;
  const units = quantity ? QUANTITIES[quantity].units : [];
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-1.5">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={props.placeholder ?? "0"}
          onChange={(e) => onValue(e.target.value)}
          aria-describedby={props.help ? `${id}-help` : undefined}
        />
        {units.length > 1 && (
          <Select
            aria-label={`Unidade de ${label}`}
            className="w-24 shrink-0"
            value={unit ?? defaultUnit(quantity!)}
            onChange={(e) => onUnit(e.target.value)}
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </Select>
        )}
        {units.length === 1 && units[0].label && units[0].label !== "—" && (
          <span className="self-center text-sm text-[var(--color-text-muted)]">{units[0].label}</span>
        )}
      </div>
      {props.help && (
        <p id={`${id}-help`} className="mt-1 text-[11px] text-[var(--color-text-faint)]">
          {props.help}
        </p>
      )}
    </div>
  );
}

// ---- calculadoras próprias -----------------------------------------------------------------

function optionsOf(f: FieldDef, values: Record<string, string>): FieldOption[] {
  if (!f.options) return [];
  return typeof f.options === "function" ? f.options(values) : f.options;
}

/**
 * Selects cujas opções dependem de outro campo (ex.: unidades de "De"/"Para" na conversão) podem ficar
 * com um valor que não existe mais: troca pela 1ª, 2ª… opção válida, na ordem dos campos.
 */
export function normalizeSelects(fields: FieldDef[], values: Record<string, string>): Record<string, string> {
  const out = { ...values };
  let fallback = 0;
  for (const f of fields) {
    if (f.type !== "select" || typeof f.options !== "function") continue;
    const opts = optionsOf(f, out);
    if (opts.length && !opts.some((o) => o.value === out[f.id])) {
      out[f.id] = opts[Math.min(fallback, opts.length - 1)].value;
      fallback++;
    }
  }
  return out;
}

function CustomView({ def }: { def: CustomCalc }) {
  const [rawValues, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(def.fields.map((f) => [f.id, f.default ?? ""])),
  );
  const [units, setUnits] = useState<Record<string, string>>(() =>
    Object.fromEntries(def.fields.filter((f) => f.quantity).map((f) => [f.id, defaultUnit(f.quantity!)])),
  );
  const values = useMemo(() => normalizeSelects(def.fields, rawValues), [def, rawValues]);
  const visible = def.fields.filter((f) => !f.visible || f.visible(values));
  const deferred = useDeferredValue({ values, units });
  const { missing, result } = useMemo(() => {
    const missing = def.fields
      .filter((f) => !f.visible || f.visible(deferred.values))
      .filter((f) => f.type !== "select" && !f.optional && !(deferred.values[f.id] ?? "").trim())
      .map((f) => f.dynamicLabel?.(deferred.values) ?? f.label);
    const result: CalcResult | null = missing.length ? null : def.compute({ values: deferred.values, units: deferred.units });
    return { missing, result };
  }, [def, deferred]);

  // A ajuda de sintaxe aparece uma vez, no primeiro campo de expressão sem ajuda própria.
  const helpFieldId = def.fields.find((f) => f.type === "expr" && !f.help)?.id;
  const set = (id: string, x: string) => setValues((s) => ({ ...normalizeSelects(def.fields, s), [id]: x }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((f) => {
          const id = `${def.id}-${f.id}`;
          const label = f.dynamicLabel?.(values) ?? f.label;
          if (f.type === "select") {
            return (
              <div key={f.id}>
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                <Select id={id} value={values[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value)}>
                  {optionsOf(f, values).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
            );
          }
          const wide = f.type === "expr" || f.type === "list";
          return (
            <div key={f.id} className={wide ? "sm:col-span-2" : undefined}>
              <NumberWithUnit
                id={id}
                label={label}
                quantity={f.quantity}
                value={values[f.id] ?? ""}
                unit={units[f.id]}
                placeholder={f.placeholder}
                help={f.help ?? (f.id === helpFieldId ? EXPR_HELP : undefined)}
                onValue={(x) => set(f.id, x)}
                onUnit={(x) => setUnits((s) => ({ ...s, [f.id]: x }))}
              />
            </div>
          );
        })}
      </div>
      <ResultView result={result} missing={missing} />
    </div>
  );
}

const EXPR_HELP = "Use ^ para potência, * para multiplicar, vírgula decimal e ; entre argumentos. Funções: sin, cos, tan, exp, ln, log, sqrt, abs; constantes pi e e.";

// ---- resultado ---------------------------------------------------------------------------

function ResultView({ result, missing }: { result: CalcResult | null; missing: string[] }) {
  if (!result) {
    return (
      <p className="rounded-md border border-dashed border-[var(--color-border-subtle)] p-3 text-sm text-[var(--color-text-muted)]">
        Preencha {missing.join(", ")} para calcular.
      </p>
    );
  }
  if (!result.ok) {
    return (
      <p role="alert" className="rounded-md border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 p-3 text-sm text-[var(--color-danger)]">
        {result.error}
      </p>
    );
  }
  return (
    <div className="space-y-3" aria-live="polite" data-testid="calc-result">
      <div className="rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] p-3">
        <div className="mb-1 flex items-center gap-2">
          <span className="text-xs font-medium text-[var(--color-text-muted)]">Resultado</span>
          {result.exact === true && <Badge tone="success">Exato</Badge>}
          {result.exact === false && <Badge tone="warning">Aproximado</Badge>}
        </div>
        <dl className="space-y-1">
          {result.lines.map((l) => (
            <div key={l.label} className="flex flex-wrap items-baseline gap-x-2">
              <dt className="text-sm text-[var(--color-text-muted)]">{l.label}:</dt>
              <dd className="font-mono text-base font-semibold">
                {l.tex ? <Markdown content={`$${l.tex}$`} /> : l.value}
                {l.unit ? <span className="ml-1 font-sans text-sm font-normal">{l.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        {result.exactNote && <p className="mt-1 text-xs text-[var(--color-text-muted)]">{result.exactNote}</p>}
      </div>
      {result.warnings?.map((w) => (
        <p key={w} className="text-xs text-[var(--color-warning)]">
          {w}
        </p>
      ))}
      {result.steps.length > 0 && (
        <details open className="text-sm">
          <summary className="cursor-pointer font-medium">Resolução passo a passo</summary>
          <ol className="mt-2 list-decimal space-y-1 overflow-x-auto pl-5">
            {result.steps.map((s, i) => (
              <li key={i}>
                <Markdown content={s} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
