/**
 * Mini Atlas — "Enviar para anotação": o trecho selecionado no Atlas principal entra no FIM da
 * anotação escolhida, citado e com a origem. Nada é sobrescrito; o destino é confirmado antes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Quote } from "lucide-react";
import { api } from "@/services/api";
import type { Content } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { sortByAcademicOrder } from "@/domain/academicOrder";
import { appendToContentNotes, quoteHtml } from "@/lib/contentNotes";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { AcademicPicker, selectionFromParams, selectionToParams } from "./AcademicPicker";

export type SendToNoteState = { text: string; origin?: string | null };

export function readSendState(s: unknown): SendToNoteState | null {
  if (!s || typeof s !== "object") return null;
  const t = (s as SendToNoteState).text;
  if (typeof t !== "string" || !t.trim()) return null;
  const o = (s as SendToNoteState).origin;
  return { text: t.slice(0, 20_000), origin: typeof o === "string" ? o.slice(0, 300) : null };
}

export function MiniSendToNote() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // O trecho pode chegar depois da montagem (pedido do Atlas principal com a aba já aberta).
  const payload = useMemo(() => readSendState(location.state), [location.state]);
  const sel = selectionFromParams(params);
  const [contents, setContents] = useState<Content[]>([]);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!sel.subjectId) {
      setContents([]);
      return;
    }
    const unitId = sel.unitId;
    api
      .listContents(sel.subjectId)
      .then((all) => setContents(sortByAcademicOrder(unitId ? all.filter((c) => c.unitId === unitId) : all)))
      .catch(() => setContents([]));
  }, [sel.subjectId, sel.unitId]);
  useEffect(load, [load]);
  useDataChanged(DATA.academic, load);

  if (!payload) {
    return <p className="text-sm text-[var(--color-text-muted)]">Selecione um trecho no Atlas principal e escolha “Anotar no Mini Atlas”.</p>;
  }

  const send = async () => {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      await appendToContentNotes(target, quoteHtml(payload.text, payload.origin));
      navigate(`/study/${target}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const chosen = contents.find((c) => c.id === target);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border-l-4 border-[var(--color-accent)] bg-[var(--color-bg-soft)] p-2 text-sm">
        <p className="mb-1 flex items-center gap-1 text-xs font-medium text-[var(--color-text-muted)]">
          <Quote size={12} /> Trecho selecionado
        </p>
        <p className="max-h-32 overflow-auto whitespace-pre-wrap">{payload.text}</p>
        {payload.origin && <p className="mt-1 text-xs italic text-[var(--color-text-faint)]">Origem: {payload.origin}</p>}
      </div>
      <p className="text-xs font-medium">Para qual anotação?</p>
      <AcademicPicker value={sel} onChange={(v) => setParams(selectionToParams(v), { replace: true, state: location.state })} />
      {sel.subjectId && (
        <ul className="max-h-48 space-y-0.5 overflow-auto" role="radiogroup" aria-label="Anotação de destino">
          {contents.length === 0 && <li className="text-xs text-[var(--color-text-muted)]">Nenhum conteúdo nesta disciplina/unidade.</li>}
          {contents.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-[var(--color-bg-soft)]">
                <input type="radio" name="mini-send-target" checked={target === c.id} onChange={() => setTarget(c.id)} />
                <span className="truncate">{c.title}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {chosen && (
        <p className="text-xs text-[var(--color-text-muted)]">
          O trecho entra no fim das Anotações de “{chosen.title}”. O texto que já está lá não muda.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
      <Button variant="primary" size="sm" onClick={() => void send()} disabled={!target || busy} aria-busy={busy}>
        Adicionar à anotação
      </Button>
    </div>
  );
}
