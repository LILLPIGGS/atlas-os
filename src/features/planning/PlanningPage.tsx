import { useEffect, useState } from "react";
import { Archive, CalendarDays, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Goal, StudyPlan, StudyPlanItem, Task } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/utils";
import { pendingCount } from "@/domain/studyPlan";

export function PlanningPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [contents, setContents] = useState<Content[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<string>("");
  const [planItems, setPlanItems] = useState<StudyPlanItem[]>([]);
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([]);
  const [taskModal, setTaskModal] = useState(false);
  const [goalModal, setGoalModal] = useState(false);
  const [planModal, setPlanModal] = useState(false);
  const [deletePlanId, setDeletePlanId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: "", dueDate: "", priority: 3, description: "" });
  const [goalForm, setGoalForm] = useState({ title: "", targetDate: "", progress: 0, description: "" });
  const [planForm, setPlanForm] = useState({
    title: "",
    targetDate: "",
    notes: "",
    contentIds: [] as string[],
  });
  const toast = useToast();

  const load = async () => {
    setTasks(await api.listTasks());
    setGoals(await api.listGoals());
    const ps = await api.listStudyPlans();
    setPlans(ps);
    setContents(await api.listContents());
    if (selectedPlan) {
      setPlanItems(await api.listStudyPlanItems(selectedPlan));
    } else if (ps[0]) {
      setSelectedPlan(ps[0].id);
      setPlanItems(await api.listStudyPlanItems(ps[0].id));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (selectedPlan) api.listStudyPlanItems(selectedPlan).then(setPlanItems);
  }, [selectedPlan]);

  const contentTitle = (id: string) => contents.find((c) => c.id === id)?.title ?? id;
  const counts = pendingCount(planItems);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Planejamento</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Tarefas, metas e planos de estudo sem horários fixos.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setGoalModal(true)}>
            <Plus size={14} /> Meta
          </Button>
          <Button onClick={() => setPlanModal(true)}>
            <Plus size={14} /> Plano
          </Button>
          <Button variant="primary" onClick={() => setTaskModal(true)}>
            <Plus size={14} /> Tarefa
          </Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Tarefas</h2>
          {!tasks.length ? (
            <EmptyState
              icon={<CalendarDays size={20} />}
              title="Nenhuma tarefa"
              description="Organize prazos de provas, revisões e entregas."
              actionLabel="Nova tarefa"
              onAction={() => setTaskModal(true)}
            />
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
              >
                <div>
                  <div className="font-medium">{t.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {t.dueDate ? formatDate(t.dueDate) : "Sem prazo"} · prioridade {t.priority}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    className="w-28"
                    value={t.status}
                    onChange={async (e) => {
                      await api.updateTask(t.id, {
                        title: t.title,
                        description: t.description ?? undefined,
                        dueDate: t.dueDate ?? undefined,
                        priority: t.priority,
                        status: e.target.value,
                        subjectId: t.subjectId ?? undefined,
                        contentId: t.contentId ?? undefined,
                      });
                      await load();
                    }}
                  >
                    <option value="todo">A fazer</option>
                    <option value="doing">Fazendo</option>
                    <option value="done">Feito</option>
                    <option value="cancelled">Cancelado</option>
                  </Select>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await api.deleteTask(t.id);
                      toast.push("Tarefa removida");
                      await load();
                    }}
                  >
                    ×
                  </Button>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Metas</h2>
          {!goals.length ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhuma meta cadastrada.</p>
          ) : (
            goals.map((g) => (
              <div
                key={g.id}
                className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-medium">{g.title}</div>
                  <Badge>{g.status}</Badge>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={g.progress}
                  className="w-full"
                  onChange={async (e) => {
                    await api.updateGoal(g.id, {
                      title: g.title,
                      description: g.description ?? undefined,
                      targetDate: g.targetDate ?? undefined,
                      status: g.status,
                      progress: Number(e.target.value),
                    });
                    await load();
                  }}
                />
                <div className="mt-1 text-xs text-[var(--color-text-muted)]">
                  {Math.round(g.progress)}%
                  {g.targetDate ? ` · até ${formatDate(g.targetDate)}` : ""}
                </div>
              </div>
            ))
          )}
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Planos de estudo</h2>
          {!!plans.length && (
            <div className="flex flex-wrap gap-2">
              <Select
                className="w-56"
                value={selectedPlan}
                onChange={(e) => setSelectedPlan(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
              <Button
                size="sm"
                onClick={async () => {
                  if (!selectedPlan) return;
                  setPlanItems(await api.redistributeStudyPlan(selectedPlan));
                  toast.push("Conteúdos redistribuídos");
                }}
              >
                <RefreshCw size={14} /> Redistribuir
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="Arquivar plano"
                onClick={async () => {
                  if (!selectedPlan) return;
                  await api.archiveStudyPlan(selectedPlan, true);
                  toast.push("Plano arquivado");
                  setSelectedPlan("");
                  setPlanItems([]);
                  await load();
                }}
              >
                <Archive size={14} /> Arquivar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="Excluir plano"
                onClick={() => selectedPlan && setDeletePlanId(selectedPlan)}
              >
                <Trash2 size={14} />
              </Button>
              {selectedPlanIds.length > 0 && (
                <Button size="sm" variant="danger" onClick={() => setBulkDeleteOpen(true)}>
                  Excluir {selectedPlanIds.length} selecionados
                </Button>
              )}
            </div>
          )}
        </div>

        {!!plans.length && (
          <ul className="flex flex-wrap gap-2">
            {plans.map((p) => (
              <li
                key={p.id}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${
                  selectedPlan === p.id
                    ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                    : "border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"
                }`}
              >
                <input
                  type="checkbox"
                  className="accent-[var(--color-accent)]"
                  checked={selectedPlanIds.includes(p.id)}
                  onChange={(e) =>
                    setSelectedPlanIds((ids) =>
                      e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                    )
                  }
                  aria-label={`Selecionar ${p.title}`}
                />
                <button type="button" className="px-1" onClick={() => setSelectedPlan(p.id)}>
                  {p.title}
                  {p.archived ? (
                    <span className="ml-1 text-[10px] text-[var(--color-text-faint)]">(arquivado)</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="rounded p-1 text-[var(--color-text-faint)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-danger)]"
                  title={`Excluir ${p.title}`}
                  aria-label={`Excluir plano ${p.title}`}
                  onClick={() => setDeletePlanId(p.id)}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {!plans.length ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Crie um plano selecionando conteúdos e uma data-alvo.
          </p>
        ) : (
          <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
            <div className="mb-3 text-xs text-[var(--color-text-muted)]">
              {counts.done}/{counts.total} concluídos · {counts.pending} pendentes
            </div>
            <ul className="space-y-2">
              {planItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between rounded-md bg-[var(--color-bg-soft)] px-3 py-2 text-sm"
                >
                  <div>
                    <div className="font-medium">{contentTitle(item.contentId)}</div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {item.scheduledDate ? formatDate(item.scheduledDate) : "Sem data"}
                    </div>
                  </div>
                  <Select
                    className="w-32"
                    value={item.status}
                    onChange={async (e) => {
                      await api.updateStudyPlanItemStatus(item.id, e.target.value);
                      setPlanItems(await api.listStudyPlanItems(selectedPlan));
                    }}
                  >
                    <option value="pending">Pendente</option>
                    <option value="done">Feito</option>
                    <option value="skipped">Pulado</option>
                  </Select>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Modal open={taskModal} title="Nova tarefa" onClose={() => setTaskModal(false)}>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
          </Field>
          <Field label="Prazo">
            <Input type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} />
          </Field>
          <Field label="Descrição">
            <Textarea value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setTaskModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!taskForm.title.trim()) return;
                await api.createTask({
                  title: taskForm.title,
                  dueDate: taskForm.dueDate || undefined,
                  description: taskForm.description || undefined,
                  priority: taskForm.priority,
                });
                toast.push("Tarefa criada");
                setTaskModal(false);
                await load();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={goalModal} title="Nova meta" onClose={() => setGoalModal(false)}>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} />
          </Field>
          <Field label="Data-alvo">
            <Input type="date" value={goalForm.targetDate} onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })} />
          </Field>
          <Field label="Descrição">
            <Textarea value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setGoalModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!goalForm.title.trim()) return;
                await api.createGoal({
                  title: goalForm.title,
                  targetDate: goalForm.targetDate || undefined,
                  description: goalForm.description || undefined,
                });
                toast.push("Meta criada");
                setGoalModal(false);
                await load();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!deletePlanId}
        title="Excluir plano de estudo?"
        onClose={() => setDeletePlanId(null)}
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--color-text-muted)]">
            O plano{" "}
            <strong className="text-[var(--color-text)]">
              {plans.find((p) => p.id === deletePlanId)?.title ?? ""}
            </strong>{" "}
            irá para a lixeira. Disciplinas, conteúdos e anotações{" "}
            <strong className="text-[var(--color-text)]">não</strong> serão apagados.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDeletePlanId(null)}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!deletePlanId) return;
                const removed = deletePlanId;
                await api.deleteStudyPlan(removed);
                setDeletePlanId(null);
                toast.push("Plano enviado para a lixeira");
                const remaining = plans.filter((p) => p.id !== removed);
                setSelectedPlan(remaining[0]?.id ?? "");
                setPlanItems([]);
                await load();
              }}
            >
              <Trash2 size={14} /> Excluir plano
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={bulkDeleteOpen}
        title={`Excluir ${selectedPlanIds.length} planos?`}
        onClose={() => setBulkDeleteOpen(false)}
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--color-text-muted)]">
            {selectedPlanIds.length} plano(s) irão para a lixeira. Conteúdos acadêmicos não são
            removidos.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setBulkDeleteOpen(false)}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={async () => {
                for (const id of selectedPlanIds) {
                  await api.deleteStudyPlan(id);
                }
                setBulkDeleteOpen(false);
                setSelectedPlanIds([]);
                toast.push("Planos enviados para a lixeira");
                setSelectedPlan("");
                setPlanItems([]);
                await load();
              }}
            >
              Excluir selecionados
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={planModal} title="Novo plano de estudos" onClose={() => setPlanModal(false)} wide>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} />
          </Field>
          <Field label="Data-alvo">
            <Input type="date" value={planForm.targetDate} onChange={(e) => setPlanForm({ ...planForm, targetDate: e.target.value })} />
          </Field>
          <Field label="Conteúdos">
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-[var(--color-border)] p-2">
              {contents.map((c) => {
                const checked = planForm.contentIds.includes(c.id);
                return (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setPlanForm({
                          ...planForm,
                          contentIds: e.target.checked
                            ? [...planForm.contentIds, c.id]
                            : planForm.contentIds.filter((id) => id !== c.id),
                        });
                      }}
                    />
                    {c.title}
                  </label>
                );
              })}
              {!contents.length && (
                <div className="text-xs text-[var(--color-text-muted)]">
                  Cadastre conteúdos antes de montar o plano.
                </div>
              )}
            </div>
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setPlanModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!planForm.title.trim()) return;
                const plan = await api.createStudyPlan({
                  title: planForm.title,
                  targetDate: planForm.targetDate || undefined,
                  notes: planForm.notes || undefined,
                  contentIds: planForm.contentIds,
                });
                toast.push("Plano criado");
                setPlanModal(false);
                setSelectedPlan(plan.id);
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
