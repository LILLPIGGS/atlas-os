import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NotebookPen } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Course, Subject, Unit } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { MasteryBadge } from "@/components/MasteryBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Select } from "@/components/ui/Input";

export function StudyHubPage() {
  const [contents, setContents] = useState<Content[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [allUnits, setAllUnits] = useState<Unit[]>([]);
  const [filter, setFilter] = useState({
    courseId: "",
    subjectId: "",
    unitId: "",
    mastery: "",
  });

  useEffect(() => {
    void api.listCourses().then(setCourses);
    void api.listSubjects().then(setSubjects);
  }, []);

  useEffect(() => {
    void (async () => {
      const subs = await api.listSubjects();
      const list: Unit[] = [];
      for (const s of subs) list.push(...(await api.listUnits(s.id)));
      setAllUnits(list);
    })();
  }, []);

  useEffect(() => {
    if (!filter.subjectId) {
      setUnits([]);
      return;
    }
    void api.listUnits(filter.subjectId).then(setUnits);
  }, [filter.subjectId]);

  useEffect(() => {
    void api
      .listContents(filter.subjectId || undefined, filter.mastery || undefined)
      .then(setContents);
  }, [filter.subjectId, filter.mastery]);

  const subjectsFiltered = useMemo(() => {
    if (!filter.courseId) return subjects;
    return subjects.filter((s) => s.courseId === filter.courseId);
  }, [subjects, filter.courseId]);

  const visible = useMemo(() => {
    return contents.filter((c) => {
      if (filter.unitId && c.unitId !== filter.unitId) return false;
      if (filter.courseId) {
        const sub = subjects.find((s) => s.id === c.subjectId);
        if (!sub || sub.courseId !== filter.courseId) return false;
      }
      return true;
    });
  }, [contents, filter.unitId, filter.courseId, subjects]);

  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name ?? "—";
  const unitName = (id?: string | null) =>
    id ? (allUnits.find((u) => u.id === id)?.name ?? null) : null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Anotações</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Abra um conteúdo para estudar e registrar o material.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Curso">
          <Select
            value={filter.courseId}
            onChange={(e) =>
              setFilter({ ...filter, courseId: e.target.value, subjectId: "", unitId: "" })
            }
          >
            <option value="">Todos</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Disciplina">
          <Select
            value={filter.subjectId}
            onChange={(e) => setFilter({ ...filter, subjectId: e.target.value, unitId: "" })}
          >
            <option value="">Todas</option>
            {subjectsFiltered.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unidade">
          <Select
            value={filter.unitId}
            onChange={(e) => setFilter({ ...filter, unitId: e.target.value })}
            disabled={!filter.subjectId}
          >
            <option value="">Todas</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estado">
          <Select
            value={filter.mastery}
            onChange={(e) => setFilter({ ...filter, mastery: e.target.value })}
          >
            <option value="">Todos</option>
            {Object.entries(MASTERY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {!visible.length ? (
        <EmptyState
          icon={<NotebookPen size={20} />}
          title="Nenhum material neste filtro"
          description="Ajuste os filtros ou crie conteúdos no módulo Acadêmico."
        />
      ) : (
        <div className="space-y-2">
          {visible.map((c) => (
            <Link
              key={c.id}
              to={`/study/${c.id}`}
              className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 hover:border-[var(--color-border)]"
            >
              <div className="min-w-0">
                <div className="font-medium">{c.title}</div>
                <div className="truncate text-xs text-[var(--color-text-muted)]">
                  {subjectName(c.subjectId)}
                  {c.unitId ? ` · ${unitName(c.unitId) ?? "Unidade"}` : ""}
                </div>
              </div>
              <MasteryBadge mastery={c.mastery} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
