import { useEffect, useState } from "react";
import { CalendarRange } from "lucide-react";
import { api } from "@/services/api";
import type { Course, Semester } from "@/types/models";
import type { GradeEntry } from "@/services/db/browserV40";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export function SemestersPage() {
  const toast = useToast();
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [name, setName] = useState("");
  const [gradeForm, setGradeForm] = useState({
    subjectId: "",
    title: "",
    weight: "1",
    maxScore: "10",
    score: "",
  });
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    void api.listCourses().then((c) => {
      setCourses(c);
      if (c[0]) setCourseId(c[0].id);
    });
  }, []);

  useEffect(() => {
    if (!courseId) return;
    void (async () => {
      setSemesters(await api.listSemesters(courseId));
      setSubjects(await api.listSubjects(courseId));
      setGrades(await api.listGrades());
    })();
  }, [courseId]);

  const subjectGrades = grades.filter((g) =>
    subjects.some((s) => s.id === g.subjectId),
  );

  const weightedAverage = (subjectId: string) => {
    const rows = subjectGrades.filter((g) => g.subjectId === subjectId && g.score != null);
    if (!rows.length) return null;
    const w = rows.reduce((a, g) => a + g.weight, 0);
    const s = rows.reduce((a, g) => a + (g.score! / g.maxScore) * g.weight, 0);
    return w ? (s / w) * 10 : null;
  };

  return (
    <div className="space-y-4">
      <div>
        <BackButton fallbackTo="/academic" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <CalendarRange size={22} /> Semestres e notas
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Períodos acadêmicos com histórico de avaliações. Estudos independentes continuam
          opcionais.
        </p>
      </div>

      <Field label="Curso">
        <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Períodos</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: 2026.1"
          />
          <Button
            variant="primary"
            onClick={async () => {
              if (!name.trim() || !courseId) return;
              await api.createSemester({ courseId, name: name.trim() });
              toast.push("Semestre adicionado");
              setName("");
              setSemesters(await api.listSemesters(courseId));
            }}
          >
            Adicionar semestre
          </Button>
        </div>
        <ul className="space-y-1 text-sm">
          {semesters.length === 0 && (
            <li className="text-[var(--color-text-muted)]">
              Nenhum semestre listado ainda (disponível no app desktop com SQLite).
            </li>
          )}
          {semesters.map((s) => (
            <li key={s.id} className="rounded-md bg-[var(--color-bg-soft)] px-3 py-2">
              {s.name}
              {s.archived ? " (arquivado)" : ""}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold">Registrar nota</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Disciplina">
            <Select
              value={gradeForm.subjectId}
              onChange={(e) => setGradeForm({ ...gradeForm, subjectId: e.target.value })}
            >
              <option value="">Selecione…</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Avaliação">
            <Input
              value={gradeForm.title}
              onChange={(e) => setGradeForm({ ...gradeForm, title: e.target.value })}
            />
          </Field>
          <Field label="Peso">
            <Input
              value={gradeForm.weight}
              onChange={(e) => setGradeForm({ ...gradeForm, weight: e.target.value })}
            />
          </Field>
          <Field label="Nota / Máximo">
            <div className="flex gap-2">
              <Input
                value={gradeForm.score}
                onChange={(e) => setGradeForm({ ...gradeForm, score: e.target.value })}
                placeholder="Nota"
              />
              <Input
                value={gradeForm.maxScore}
                onChange={(e) => setGradeForm({ ...gradeForm, maxScore: e.target.value })}
                placeholder="Máx"
              />
            </div>
          </Field>
        </div>
        <Button
          className="mt-3"
          variant="primary"
          onClick={async () => {
            if (!gradeForm.subjectId || !gradeForm.title.trim()) {
              toast.push("Preencha disciplina e título", "error");
              return;
            }
            await api.createGrade({
              subjectId: gradeForm.subjectId,
              title: gradeForm.title.trim(),
              kind: "exam",
              weight: Number(gradeForm.weight) || 1,
              maxScore: Number(gradeForm.maxScore) || 10,
              score: gradeForm.score === "" ? null : Number(gradeForm.score),
            });
            toast.push("Nota registrada");
            setGrades(await api.listGrades());
          }}
        >
          Salvar nota
        </Button>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Médias ponderadas (escala 0–10)</h2>
        {subjects.map((s) => {
          const avg = weightedAverage(s.id);
          return (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-lg border border-[var(--color-border-subtle)] px-3 py-2 text-sm"
            >
              <span>{s.name}</span>
              <span className="font-mono">{avg == null ? "—" : avg.toFixed(2)}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
