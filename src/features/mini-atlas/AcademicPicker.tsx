/**
 * Seletor acadêmico compacto do Mini Atlas: curso → período (se houver) → disciplina → unidade.
 * Lê os mesmos dados do Atlas principal e se atualiza sozinho quando eles mudam (dataEvents).
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";
import type { Course, Semester, Subject, Unit } from "@/types/models";
import { Select } from "@/components/ui/Input";
import { sortByAcademicOrder } from "@/domain/academicOrder";
import { DATA, useDataChanged } from "@/lib/dataEvents";

export type AcademicSelection = {
  courseId: string | null;
  semesterId: string | null;
  subjectId: string | null;
  unitId: string | null;
};

export const EMPTY_SELECTION: AcademicSelection = { courseId: null, semesterId: null, subjectId: null, unitId: null };

type Props = {
  value: AcademicSelection;
  onChange: (v: AcademicSelection) => void;
  /** Mostra o seletor de unidade (padrão: sim). */
  withUnit?: boolean;
};

export function AcademicPicker({ value, onChange, withUnit = true }: Props) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadCourses = useCallback(() => {
    api.listCourses().then(setCourses).catch((e) => setError(String(e?.message ?? e)));
  }, []);
  const loadCourse = useCallback(() => {
    if (!value.courseId) {
      setSemesters([]);
      setSubjects([]);
      return;
    }
    const id = value.courseId;
    Promise.all([api.listSemesters(id).catch(() => [] as Semester[]), api.listSubjects(id)])
      .then(([sem, sub]) => {
        setSemesters(sem);
        setSubjects(sub);
      })
      .catch((e) => setError(String(e?.message ?? e)));
  }, [value.courseId]);
  const loadUnits = useCallback(() => {
    if (!value.subjectId) {
      setUnits([]);
      return;
    }
    api.listUnits(value.subjectId).then((u) => setUnits(sortByAcademicOrder(u))).catch(() => setUnits([]));
  }, [value.subjectId]);

  useEffect(loadCourses, [loadCourses]);
  useEffect(loadCourse, [loadCourse]);
  useEffect(loadUnits, [loadUnits]);
  useDataChanged(DATA.academic, () => {
    loadCourses();
    loadCourse();
    loadUnits();
  });

  const visibleSubjects = value.semesterId ? subjects.filter((s) => s.semesterId === value.semesterId) : subjects;

  return (
    <div className="grid gap-1.5" data-testid="academic-picker">
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      <Select
        aria-label="Curso"
        value={value.courseId ?? ""}
        onChange={(e) => onChange({ ...EMPTY_SELECTION, courseId: e.target.value || null })}
      >
        <option value="">Curso…</option>
        {courses.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      {semesters.length > 0 && (
        <Select
          aria-label="Período"
          value={value.semesterId ?? ""}
          onChange={(e) => onChange({ ...value, semesterId: e.target.value || null, subjectId: null, unitId: null })}
        >
          <option value="">Todos os períodos</option>
          {semesters.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      {value.courseId && (
        <Select
          aria-label="Disciplina"
          value={value.subjectId ?? ""}
          onChange={(e) => onChange({ ...value, subjectId: e.target.value || null, unitId: null })}
        >
          <option value="">Disciplina…</option>
          {visibleSubjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      {withUnit && value.subjectId && (
        <Select aria-label="Unidade" value={value.unitId ?? ""} onChange={(e) => onChange({ ...value, unitId: e.target.value || null })}>
          <option value="">Sem unidade / todas</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}

/** Seleção ↔ query string (a navegação da aba lembra onde o estudante estava). */
export function selectionFromParams(p: URLSearchParams): AcademicSelection {
  return {
    courseId: p.get("course"),
    semesterId: p.get("semester"),
    subjectId: p.get("subject"),
    unitId: p.get("unit"),
  };
}

export function selectionToParams(s: AcademicSelection): URLSearchParams {
  const p = new URLSearchParams();
  if (s.courseId) p.set("course", s.courseId);
  if (s.semesterId) p.set("semester", s.semesterId);
  if (s.subjectId) p.set("subject", s.subjectId);
  if (s.unitId) p.set("unit", s.unitId);
  return p;
}
