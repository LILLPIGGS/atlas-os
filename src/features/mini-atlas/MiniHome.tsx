/**
 * Mini Atlas — aba Anotações: navegação acadêmica própria (não mexe na tela principal) e criação
 * de anotações em qualquer curso. Abrir um conteúdo usa a MESMA tela de conteúdo do Atlas principal.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FilePlus2, FileText } from "lucide-react";
import { api } from "@/services/api";
import type { Content } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MasteryBadge } from "@/components/MasteryBadge";
import { sortByAcademicOrder } from "@/domain/academicOrder";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { AcademicPicker, selectionFromParams, selectionToParams, type AcademicSelection } from "./AcademicPicker";

export function MiniHome() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const sel = selectionFromParams(params);
  const [contents, setContents] = useState<Content[]>([]);
  const [title, setTitle] = useState("");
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
      .catch((e) => setError(String(e?.message ?? e)));
  }, [sel.subjectId, sel.unitId]);

  useEffect(load, [load]);
  useDataChanged(DATA.academic, load);

  const change = (next: AcademicSelection) => setParams(selectionToParams(next));

  const create = async () => {
    if (!sel.subjectId || !title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const c = await api.createContent({ subjectId: sel.subjectId, unitId: sel.unitId ?? null, title: title.trim() });
      setTitle("");
      navigate(`/study/${c.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <AcademicPicker value={sel} onChange={change} />
      {!sel.subjectId && (
        <p className="text-xs text-[var(--color-text-muted)]">
          Escolha curso e disciplina para ver e escrever anotações. Esta navegação é só do Mini Atlas: a tela principal
          não muda.
        </p>
      )}
      {sel.subjectId && (
        <>
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <Input
              aria-label="Título da nova anotação"
              placeholder="Nova anotação (título)…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
            />
            <Button type="submit" size="sm" variant="primary" disabled={busy || !title.trim()}>
              <FilePlus2 size={14} /> Criar
            </Button>
          </form>
          {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
          <ul className="space-y-1" aria-label="Conteúdos">
            {contents.length === 0 && <li className="text-xs text-[var(--color-text-muted)]">Nenhum conteúdo aqui ainda.</li>}
            {contents.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--color-bg-soft)]"
                  onClick={() => navigate(`/study/${c.id}`)}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <FileText size={13} className="shrink-0 text-[var(--color-text-faint)]" />
                    <span className="truncate">{c.title}</span>
                  </span>
                  <MasteryBadge mastery={c.mastery} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
