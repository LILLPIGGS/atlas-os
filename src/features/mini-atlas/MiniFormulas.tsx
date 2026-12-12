/** Mini Atlas — consulta compacta de fórmulas e definições dos conteúdos (renderizadas em LaTeX). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Copy, ExternalLink } from "lucide-react";
import { api } from "@/services/api";
import type { Subject } from "@/types/models";
import { Input, Select } from "@/components/ui/Input";
import { Markdown } from "@/components/Markdown";
import { useToast } from "@/components/ui/Toast";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { buildFormulaIndex, filterFormulas, type FormulaEntry } from "./formulaIndex";

const SECTION: Record<FormulaEntry["section"], string> = {
  formulas: "Fórmulas",
  notes: "Anotações",
  summary: "Resumo",
  examples: "Exemplos",
};
const LIMIT = 80;

export function MiniFormulas() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const q = params.get("q") ?? "";
  const subjectId = params.get("subject");
  const [entries, setEntries] = useState<FormulaEntry[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [unitNames, setUnitNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([api.listContents(), api.listSubjects()])
      .then(async ([contents, subs]) => {
        setSubjects(subs);
        const index = buildFormulaIndex(contents);
        setEntries(index);
        const withUnits = [...new Set(index.filter((e) => e.unitId).map((e) => e.subjectId))];
        const lists = await Promise.all(withUnits.map((s) => api.listUnits(s).catch(() => [])));
        const names: Record<string, string> = {};
        for (const l of lists) for (const u of l) names[u.id] = u.name;
        setUnitNames(names);
      })
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);
  useEffect(load, [load]);
  // Fórmulas mudam quando o texto de um conteúdo é salvo (inclusive pelo Atlas principal).
  useDataChanged((m) => m === "saveContentNotes" || (DATA.academic as (m: string) => boolean)(m), load, 400);

  const names = useMemo(() => {
    const n: Record<string, string> = { ...unitNames };
    for (const s of subjects) n[s.id] = s.name;
    return n;
  }, [subjects, unitNames]);
  const results = useMemo(() => (entries ? filterFormulas(entries, q, { subjectId, names }) : []), [entries, q, subjectId, names]);

  const set = (key: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(key, v);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const copy = async (e: FormulaEntry) => {
    const text = e.latex ? `$${e.latex}$` : e.md;
    try {
      await navigator.clipboard.writeText(text);
      toast.push("Fórmula copiada. Cole na anotação ou na ferramenta.", "success");
    } catch {
      toast.push("Não foi possível copiar.", "error");
    }
  };

  return (
    <div className="space-y-2">
      <div className="grid gap-1.5">
        <Input aria-label="Pesquisar fórmulas" placeholder="Nome, palavra-chave, conteúdo…" value={q} onChange={(e) => set("q", e.target.value)} />
        <Select aria-label="Disciplina" value={subjectId ?? ""} onChange={(e) => set("subject", e.target.value || null)}>
          <option value="">Todas as disciplinas</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      {entries === null && !error && <p className="text-xs text-[var(--color-text-muted)]">Carregando fórmulas…</p>}
      {entries && results.length === 0 && <p className="text-xs text-[var(--color-text-muted)]">Nenhuma fórmula encontrada.</p>}
      <ul className="space-y-2" aria-label="Fórmulas">
        {results.slice(0, LIMIT).map((e) => (
          <li key={e.key} className="rounded-lg border border-[var(--color-border-subtle)] p-2" data-testid="mini-formula">
            <Markdown content={e.md} className="text-sm" />
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--color-text-faint)]">
              <span className="truncate">
                {names[e.subjectId] ?? "—"}
                {e.unitId && names[e.unitId] ? ` › ${names[e.unitId]}` : ""} › {e.contentTitle} · {SECTION[e.section]}
              </span>
              <span className="flex-1" />
              <button type="button" className="inline-flex items-center gap-1 hover:text-[var(--color-accent)]" onClick={() => void copy(e)}>
                <Copy size={11} /> Copiar
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 hover:text-[var(--color-accent)]"
                onClick={() => navigate(`/study/${e.contentId}?section=${e.section}`)}
              >
                <ExternalLink size={11} /> Abrir
              </button>
            </div>
          </li>
        ))}
      </ul>
      {results.length > LIMIT && (
        <p className="text-xs text-[var(--color-text-muted)]">Mostrando {LIMIT} de {results.length}. Refine a busca.</p>
      )}
    </div>
  );
}
