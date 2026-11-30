import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NotebookPen } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Subject } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Input";

export function StudyHubPage() {
  const [contents, setContents] = useState<Content[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filter, setFilter] = useState({ subjectId: "", mastery: "" });

  useEffect(() => {
    api.listSubjects().then(setSubjects);
  }, []);

  useEffect(() => {
    api
      .listContents(filter.subjectId || undefined, filter.mastery || undefined)
      .then(setContents);
  }, [filter]);

  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name ?? "—";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Central de estudos</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Anotações, resumos, fórmulas e domínio por conteúdo.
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
          value={filter.mastery}
          onChange={(e) => setFilter({ ...filter, mastery: e.target.value })}
        >
          <option value="">Todos os estados</option>
          {Object.entries(MASTERY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </div>

      {!contents.length ? (
        <EmptyState
          icon={<NotebookPen size={20} />}
          title="Nenhum conteúdo para estudar"
          description="Crie conteúdos no módulo Acadêmico ou importe materiais pela Central de IA."
        />
      ) : (
        <div className="space-y-2">
          {contents.map((c) => (
            <Link
              key={c.id}
              to={`/study/${c.id}`}
              className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 hover:border-[var(--color-border)]"
            >
              <div>
                <div className="font-medium">{c.title}</div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  {subjectName(c.subjectId)}
                </div>
              </div>
              <Badge>{MASTERY_LABELS[c.mastery] ?? c.mastery}</Badge>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
