import { useEffect, useState } from "react";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Assessment, Content, Subject, Unit } from "@/types/models";
import { KIND_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { MasteryBadge } from "@/components/MasteryBadge";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackButton } from "@/components/BackButton";
import { QuickEditTitle } from "@/components/QuickEditTitle";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { weightedAverage } from "@/domain/mastery";

export function SubjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [subject, setSubject] = useState<Subject | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [contents, setContents] = useState<Content[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(new Set());
  const [contentModal, setContentModal] = useState(false);
  const [unitModal, setUnitModal] = useState(false);
  const [assessmentModal, setAssessmentModal] = useState(false);
  const [contentForm, setContentForm] = useState({
    title: "",
    description: "",
    difficulty: 3,
    priority: 3,
    unitId: "",
  });
  const [unitName, setUnitName] = useState("");
  const [assessmentForm, setAssessmentForm] = useState({
    title: "",
    kind: "exam",
    dueDate: "",
    weight: 1,
    maxScore: 10,
    score: "",
  });

  const load = async () => {
    if (!id) return;
    const s = await api.getSubject(id);
    if (!s) {
      navigate("/academic");
      return;
    }
    setSubject(s);
    setUnits(await api.listUnits(id));
    setContents(await api.listContents(id));
    setAssessments(await api.listAssessments(id));
  };

  // 0.6.0 (Mini Atlas): mudança feita na outra interface (ou em outra tela) atualiza esta.
  useDataChanged(DATA.academic, () => {
    void load();
  });

  useEffect(() => {
    void load();
  }, [id]);

  if (!subject) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando…</div>;
  }

  const average = weightedAverage(
    assessments
      .filter((a) => a.score != null)
      .map((a) => ({ score: a.score!, weight: a.weight, maxScore: a.maxScore })),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <BackButton fallbackTo="/academic" />
          <div className="mt-1 flex items-center gap-2">
            {subject.color && (
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ background: subject.color }}
              />
            )}
            <h1 className="font-serif text-2xl font-semibold">{subject.name}</h1>
            <QuickEditTitle
              name={subject.name}
              color={subject.color}
              entityLabel="disciplina"
              onSave={async ({ name, color }) => {
                const updated = await api.updateSubject(subject.id, {
                  courseId: subject.courseId,
                  name,
                  code: subject.code ?? undefined,
                  professor: subject.professor ?? undefined,
                  syllabus: subject.syllabus ?? undefined,
                  color,
                  semesterId: subject.semesterId ?? undefined,
                });
                setSubject(updated);
                toast.push("Disciplina atualizada");
              }}
            />
          </div>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            {[subject.code, subject.professor].filter(Boolean).join(" · ") || "Disciplina"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setUnitModal(true)}>
            <Plus size={14} /> Unidade
          </Button>
          <Button onClick={() => setAssessmentModal(true)}>
            <Plus size={14} /> Avaliação
          </Button>
          <Button variant="primary" onClick={() => setContentModal(true)}>
            <Plus size={14} /> Conteúdo
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Excluir disciplina e conteúdos?")) return;
              await api.deleteSubject(subject.id);
              toast.push("Disciplina excluída");
              navigate("/academic");
            }}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>

      {subject.syllabus && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 text-sm text-[var(--color-text-muted)]">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
            Ementa
          </div>
          {subject.syllabus}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Conteúdos</div>
          <div className="mt-1 text-2xl font-semibold">{contents.length}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Avaliações</div>
          <div className="mt-1 text-2xl font-semibold">{assessments.length}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Média ponderada</div>
          <div className="mt-1 text-2xl font-semibold">
            {average != null ? average.toFixed(2) : "—"}
          </div>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Unidades</h2>
        {!units.length ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Nenhuma unidade. Crie unidades para organizar os tópicos.
          </p>
        ) : (
          <div className="space-y-2">
            {units.map((u) => {
              const unitContents = contents.filter((c) => c.unitId === u.id);
              const open = expandedUnits.has(u.id);
              return (
                <div
                  key={u.id}
                  className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
                >
                  <div className="flex items-center gap-2 px-4 py-3">
                    <button
                      type="button"
                      className="rounded p-0.5 text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]"
                      aria-label={open ? "Recolher unidade" : "Expandir unidade"}
                      onClick={() =>
                        setExpandedUnits((prev) => {
                          const next = new Set(prev);
                          if (next.has(u.id)) next.delete(u.id);
                          else next.add(u.id);
                          return next;
                        })
                      }
                    >
                      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    <Link
                      to={`/units/${u.id}`}
                      className="min-w-0 flex-1 font-medium hover:text-[var(--color-accent)]"
                    >
                      {u.name}
                    </Link>
                    <Badge>{unitContents.length} conteúdos</Badge>
                  </div>
                  {open && (
                    <div className="space-y-1 border-t border-[var(--color-border-subtle)] px-4 py-2">
                      {!unitContents.length ? (
                        <p className="py-2 text-xs text-[var(--color-text-muted)]">
                          Sem conteúdos nesta unidade.
                        </p>
                      ) : (
                        unitContents.map((c) => (
                          <Link
                            key={c.id}
                            to={`/study/${c.id}`}
                            className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-[var(--color-bg-soft)]"
                          >
                            <span>{c.title}</span>
                            <MasteryBadge mastery={c.mastery} />
                          </Link>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Conteúdos</h2>
        {!contents.length ? (
          <EmptyState
            title="Nenhum conteúdo"
            description="Adicione tópicos para estudar nesta disciplina."
            actionLabel="Criar conteúdo"
            onAction={() => setContentModal(true)}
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
                    Dificuldade {c.difficulty} · Prioridade {c.priority}
                    {c.unitId
                      ? ` · ${units.find((u) => u.id === c.unitId)?.name ?? "Unidade"}`
                      : ""}
                  </div>
                </div>
                <MasteryBadge mastery={c.mastery} />
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Avaliações</h2>
        {!assessments.length ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma avaliação cadastrada.</p>
        ) : (
          <div className="space-y-2">
            {assessments.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
              >
                <div>
                  <div className="font-medium">{a.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {KIND_LABELS[a.kind] ?? a.kind} · peso {a.weight}
                    {a.dueDate ? ` · ${formatDate(a.dueDate)}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>
                    {a.score != null ? `${a.score}/${a.maxScore}` : "Sem nota"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await api.deleteAssessment(a.id);
                      toast.push("Avaliação removida");
                      await load();
                    }}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={contentModal} title="Novo conteúdo" onClose={() => setContentModal(false)}>
        <div className="space-y-3">
          <Field label="Título">
            <Input
              value={contentForm.title}
              onChange={(e) => setContentForm({ ...contentForm, title: e.target.value })}
            />
          </Field>
          <Field label="Descrição">
            <Textarea
              value={contentForm.description}
              onChange={(e) => setContentForm({ ...contentForm, description: e.target.value })}
            />
          </Field>
          {!!units.length && (
            <Field label="Unidade">
              <Select
                value={contentForm.unitId}
                onChange={(e) => setContentForm({ ...contentForm, unitId: e.target.value })}
              >
                <option value="">Sem unidade</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dificuldade (1-5)">
              <Input
                type="number"
                min={1}
                max={5}
                value={contentForm.difficulty}
                onChange={(e) =>
                  setContentForm({ ...contentForm, difficulty: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Prioridade (1-5)">
              <Input
                type="number"
                min={1}
                max={5}
                value={contentForm.priority}
                onChange={(e) =>
                  setContentForm({ ...contentForm, priority: Number(e.target.value) })
                }
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setContentModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!contentForm.title.trim()) return;
                const created = await api.createContent({
                  subjectId: subject.id,
                  title: contentForm.title,
                  description: contentForm.description,
                  difficulty: contentForm.difficulty,
                  priority: contentForm.priority,
                  unitId: contentForm.unitId || undefined,
                });
                toast.push("Conteúdo criado");
                setContentModal(false);
                navigate(`/study/${created.id}`);
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={unitModal} title="Nova unidade" onClose={() => setUnitModal(false)}>
        <div className="space-y-3">
          <Field label="Nome">
            <Input value={unitName} onChange={(e) => setUnitName(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setUnitModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!unitName.trim()) return;
                await api.createUnit({ subjectId: subject.id, name: unitName });
                toast.push("Unidade criada");
                setUnitName("");
                setUnitModal(false);
                await load();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={assessmentModal} title="Nova avaliação" onClose={() => setAssessmentModal(false)}>
        <div className="space-y-3">
          <Field label="Título">
            <Input
              value={assessmentForm.title}
              onChange={(e) => setAssessmentForm({ ...assessmentForm, title: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <Select
                value={assessmentForm.kind}
                onChange={(e) => setAssessmentForm({ ...assessmentForm, kind: e.target.value })}
              >
                <option value="exam">Prova</option>
                <option value="assignment">Trabalho</option>
                <option value="quiz">Quiz</option>
                <option value="simulation">Simulado</option>
              </Select>
            </Field>
            <Field label="Data">
              <Input
                type="date"
                value={assessmentForm.dueDate}
                onChange={(e) => setAssessmentForm({ ...assessmentForm, dueDate: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Peso">
              <Input
                type="number"
                step="0.1"
                value={assessmentForm.weight}
                onChange={(e) =>
                  setAssessmentForm({ ...assessmentForm, weight: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Nota máx.">
              <Input
                type="number"
                value={assessmentForm.maxScore}
                onChange={(e) =>
                  setAssessmentForm({ ...assessmentForm, maxScore: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Nota">
              <Input
                type="number"
                value={assessmentForm.score}
                onChange={(e) => setAssessmentForm({ ...assessmentForm, score: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAssessmentModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!assessmentForm.title.trim()) return;
                await api.createAssessment({
                  subjectId: subject.id,
                  title: assessmentForm.title,
                  kind: assessmentForm.kind,
                  dueDate: assessmentForm.dueDate || undefined,
                  weight: assessmentForm.weight,
                  maxScore: assessmentForm.maxScore,
                  score: assessmentForm.score ? Number(assessmentForm.score) : undefined,
                });
                toast.push("Avaliação criada");
                setAssessmentModal(false);
                await load();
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
