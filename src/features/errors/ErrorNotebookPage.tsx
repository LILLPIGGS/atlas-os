import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookX, CheckCircle2 } from "lucide-react";
import { api } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { formatRelative } from "@/lib/utils";
import type { Subject } from "@/types/models";
import { MathText } from "@/components/SafeMarkdown";

type Row = {
  id: string;
  exerciseId: string;
  exerciseTitle: string;
  subjectId?: string | null;
  answerGiven?: string | null;
  createdAt: string;
};

const REVIEWED_KEY = "error_notebook_reviewed";

export function ErrorNotebookPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filter, setFilter] = useState({ subjectId: "", showReviewed: false });
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const toast = useToast();

  const load = async () => {
    const [list, subs, raw] = await Promise.all([
      api.listIncorrectAttempts(200),
      api.listSubjects(),
      api.getSetting(REVIEWED_KEY),
    ]);
    setRows(list);
    setSubjects(subs);
    try {
      const ids = raw ? (JSON.parse(raw) as string[]) : [];
      setReviewed(new Set(ids));
    } catch {
      setReviewed(new Set());
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const persistReviewed = async (next: Set<string>) => {
    setReviewed(next);
    await api.setSetting(REVIEWED_KEY, JSON.stringify([...next]));
  };

  const visible = useMemo(() => {
    return rows.filter((r) => {
      if (filter.subjectId && r.subjectId !== filter.subjectId) return false;
      const isRev = reviewed.has(r.id);
      return filter.showReviewed ? isRev : !isRev;
    });
  }, [rows, filter, reviewed]);

  const subjectName = (id?: string | null) =>
    subjects.find((s) => s.id === id)?.name ?? "Sem disciplina";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Caderno de erros</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Revisite tentativas incorretas e marque o que já foi reforçado.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          className="max-w-xs"
          value={filter.subjectId}
          onChange={(e) => setFilter({ ...filter, subjectId: e.target.value })}
        >
          <option value="">Todas as disciplinas</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select
          className="max-w-xs"
          value={filter.showReviewed ? "reviewed" : "open"}
          onChange={(e) =>
            setFilter({ ...filter, showReviewed: e.target.value === "reviewed" })
          }
        >
          <option value="open">Pendentes de revisão</option>
          <option value="reviewed">Já revisados</option>
        </Select>
      </div>

      {!visible.length ? (
        <EmptyState
          icon={<BookX size={20} />}
          title={filter.showReviewed ? "Nenhum erro marcado como revisado" : "Nenhum erro pendente"}
          description="Erros aparecem aqui depois de responder exercícios incorretamente."
          actionLabel="Ir para exercícios"
          onAction={() => {
            window.location.hash = "#/exercises";
          }}
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
            >
              <div className="min-w-0">
                <Link
                  to={`/exercises/${r.exerciseId}`}
                  className="font-medium hover:text-[var(--color-accent)]"
                >
                  <MathText text={r.exerciseTitle} />
                </Link>
                <div className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                  {subjectName(r.subjectId)} · {formatRelative(r.createdAt)}
                  {r.answerGiven ? (
                    <>
                      {" · resposta: "}
                      <MathText text={r.answerGiven} />
                    </>
                  ) : null}
                </div>
              </div>
              <div className="flex gap-2">
                <Link to={`/exercises/${r.exerciseId}`}>
                  <Button size="sm">Repraticar</Button>
                </Link>
                {!reviewed.has(r.id) ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      const next = new Set(reviewed);
                      next.add(r.id);
                      await persistReviewed(next);
                      toast.push("Marcado como revisado");
                    }}
                  >
                    <CheckCircle2 size={14} /> Revisado
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const next = new Set(reviewed);
                      next.delete(r.id);
                      await persistReviewed(next);
                    }}
                  >
                    Reabrir
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
