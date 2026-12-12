import { useEffect, useState } from "react";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { Link } from "react-router-dom";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Course, Subject } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";

export function AcademicPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<string>("");
  const [courseModal, setCourseModal] = useState(false);
  const [subjectModal, setSubjectModal] = useState(false);
  const [courseForm, setCourseForm] = useState({ name: "", description: "", kind: "formal" });
  const [subjectForm, setSubjectForm] = useState({
    name: "",
    code: "",
    professor: "",
    syllabus: "",
    color: "#5b8def",
  });
  const toast = useToast();

  const refresh = async () => {
    const cs = await api.listCourses();
    setCourses(cs);
    const courseId = selectedCourse || cs[0]?.id;
    if (!selectedCourse && cs[0]?.id) setSelectedCourse(cs[0].id);
    setSubjects(await api.listSubjects(courseId));
  };

  // 0.6.0 (Mini Atlas): mudança feita na outra interface (ou em outra tela) atualiza esta.
  useDataChanged(DATA.academic, () => {
    void refresh();
  });

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (selectedCourse) {
      api.listSubjects(selectedCourse).then(setSubjects);
    }
  }, [selectedCourse]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Acadêmico</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Curso → semestre → disciplina → unidade → conteúdo.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setCourseModal(true)}>
            <Plus size={14} /> Curso
          </Button>
          <Button
            variant="primary"
            disabled={!selectedCourse}
            onClick={() => setSubjectModal(true)}
          >
            <Plus size={14} /> Disciplina
          </Button>
        </div>
      </div>

      {!courses.length ? (
        <EmptyState
          icon={<BookOpen size={20} />}
          title="Nenhum curso cadastrado"
          description="Crie um curso formal, vestibular, curso livre ou estudos independentes."
          actionLabel="Criar curso"
          onAction={() => setCourseModal(true)}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
            <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
              Cursos
            </div>
            <ul className="space-y-1">
              {courses.map((c) => (
                <li key={c.id}>
                  <button
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm ${
                      selectedCourse === c.id
                        ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                        : "hover:bg-[var(--color-bg-soft)]"
                    }`}
                    onClick={() => setSelectedCourse(c.id)}
                  >
                    <span>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-[11px] opacity-70">{c.kind}</div>
                    </span>
                    <button
                      className="rounded p-1 text-[var(--color-text-faint)] hover:text-[var(--color-danger)]"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!confirm("Excluir este curso e dados relacionados?")) return;
                        await api.deleteCourse(c.id);
                        toast.push("Curso excluído");
                        setSelectedCourse("");
                        await refresh();
                      }}
                      aria-label="Excluir curso"
                    >
                      <Trash2 size={14} />
                    </button>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            {!subjects.length ? (
              <EmptyState
                title="Nenhuma disciplina neste curso"
                description="Cadastre as disciplinas do simulado, do semestre ou do vestibular."
                actionLabel="Nova disciplina"
                onAction={() => setSubjectModal(true)}
              />
            ) : (
              subjects.map((s) => (
                <Link
                  key={s.id}
                  to={`/academic/subjects/${s.id}`}
                  className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 transition hover:border-[var(--color-border)]"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ background: s.color || "var(--color-accent)" }}
                    />
                    <div>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {[s.code, s.professor].filter(Boolean).join(" · ") || "Sem código"}
                      </div>
                    </div>
                  </div>
                  <Badge>{s.status}</Badge>
                </Link>
              ))
            )}
          </div>
        </div>
      )}

      <Modal open={courseModal} title="Novo curso" onClose={() => setCourseModal(false)}>
        <div className="space-y-3">
          <Field label="Nome">
            <Input
              value={courseForm.name}
              onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
              placeholder="Ex.: Preparação ENEM / Engenharia"
            />
          </Field>
          <Field label="Tipo">
            <Select
              value={courseForm.kind}
              onChange={(e) => setCourseForm({ ...courseForm, kind: e.target.value })}
            >
              <option value="formal">Formal / faculdade</option>
              <option value="vestibular">Vestibular / simulado</option>
              <option value="independent">Estudos independentes</option>
              <option value="free">Curso livre</option>
            </Select>
          </Field>
          <Field label="Descrição">
            <Textarea
              value={courseForm.description}
              onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setCourseModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!courseForm.name.trim()) return;
                const c = await api.createCourse(courseForm);
                toast.push("Curso criado");
                setCourseModal(false);
                setCourseForm({ name: "", description: "", kind: "formal" });
                setSelectedCourse(c.id);
                await refresh();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={subjectModal} title="Nova disciplina" onClose={() => setSubjectModal(false)}>
        <div className="space-y-3">
          <Field label="Nome">
            <Input
              value={subjectForm.name}
              onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código">
              <Input
                value={subjectForm.code}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
              />
            </Field>
            <Field label="Cor">
              <Input
                type="color"
                value={subjectForm.color}
                onChange={(e) => setSubjectForm({ ...subjectForm, color: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Professor">
            <Input
              value={subjectForm.professor}
              onChange={(e) => setSubjectForm({ ...subjectForm, professor: e.target.value })}
            />
          </Field>
          <Field label="Ementa">
            <Textarea
              value={subjectForm.syllabus}
              onChange={(e) => setSubjectForm({ ...subjectForm, syllabus: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setSubjectModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!subjectForm.name.trim() || !selectedCourse) return;
                await api.createSubject({ courseId: selectedCourse, ...subjectForm });
                toast.push("Disciplina criada");
                setSubjectModal(false);
                setSubjectForm({
                  name: "",
                  code: "",
                  professor: "",
                  syllabus: "",
                  color: "#5b8def",
                });
                await refresh();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
