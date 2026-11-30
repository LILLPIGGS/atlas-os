import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  GripVertical,
  LayoutGrid,
  PlayCircle,
  Plus,
  Target,
  EyeOff,
  Trash2,
} from "lucide-react";
import { api } from "@/services/api";
import type { DashboardData, Task } from "@/types/models";
import { KIND_LABELS, MASTERY_LABELS } from "@/types/models";
import type { CustomWidget, CustomWidgetInput, DashboardItem } from "@/types/v2";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { formatDate, formatRelative } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { getWidgetCatalog, widgetTitle } from "./widgetCatalog";
import { t } from "@/i18n/pt-BR";

function sizeClass(size: string) {
  if (size === "lg") return "lg:col-span-2 xl:col-span-2";
  if (size === "sm") return "";
  return "";
}

function WidgetShell({
  title,
  children,
  action,
  edit,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  edit?: React.ReactNode;
  onDragStart?: () => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 animate-fade-up"
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {onDragStart && (
            <GripVertical size={14} className="cursor-grab text-[var(--color-text-faint)]" />
          )}
          <h2 className="text-sm font-semibold text-[var(--color-text)]">{title}</h2>
        </div>
        <div className="flex items-center gap-1">
          {action}
          {edit}
        </div>
      </div>
      {children}
    </section>
  );
}

const CUSTOM_TYPES = [
  { id: "notes", label: "Bloco de anotações" },
  { id: "tasks", label: "Lista de tarefas" },
  { id: "countdown", label: "Contador regressivo" },
  { id: "links", label: "Lista de links" },
  { id: "shortcuts", label: "Atalhos para conteúdos" },
  { id: "progress", label: "Indicador de progresso" },
  { id: "goal", label: "Meta pessoal" },
  { id: "text", label: "Texto personalizado" },
  { id: "data_stat", label: "Indicador acadêmico" },
];

export function DashboardPage() {
  const copy = t().widgets;
  const [data, setData] = useState<DashboardData | null>(null);
  const [items, setItems] = useState<DashboardItem[]>([]);
  const [custom, setCustom] = useState<CustomWidget[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dueFlash, setDueFlash] = useState(0);
  const [editing, setEditing] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [customForm, setCustomForm] = useState<CustomWidgetInput>({
    name: "",
    icon: "sparkles",
    color: "#3d8bfd",
    size: "md",
    contentType: "notes",
    configJson: JSON.stringify({ text: "" }),
  });
  const toast = useToast();
  const navigate = useNavigate();
  const catalog = getWidgetCatalog();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, layout, customs, taskList, due] = await Promise.all([
        api.getDashboard(),
        api.listDashboardItems(),
        api.listCustomWidgets(),
        api.listTasks("todo"),
        api.getDueFlashcards(undefined, 100),
      ]);
      setData(dash);
      setItems(layout);
      setCustom(customs);
      setTasks(taskList);
      setDueFlash(due.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const persist = async (next: DashboardItem[]) => {
    setItems(next);
    await api.saveDashboardLayout(
      next.map((i, position) => ({
        id: i.id,
        position,
        enabled: i.enabled,
        hidden: i.hidden,
        size: i.size,
        titleOverride: i.titleOverride ?? undefined,
        configJson: i.configJson ?? undefined,
      })),
    );
  };

  const visible = useMemo(
    () => items.filter((i) => i.enabled && !i.hidden).sort((a, b) => a.position - b.position),
    [items],
  );

  const presentTypes = useMemo(
    () => new Set(items.filter((i) => i.enabled && !i.hidden).map((i) => i.widgetType)),
    [items],
  );

  if (loading) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando painel…</div>;
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Não foi possível carregar o painel"
        description={error ?? "Erro desconhecido"}
        actionLabel="Tentar novamente"
        onAction={() => void load()}
      />
    );
  }

  const chartData = data.subjectProgress.map((s) => ({
    name: s.subjectName.length > 12 ? `${s.subjectName.slice(0, 12)}…` : s.subjectName,
    dominado: s.mastered + s.understood,
    pendente: s.studying + s.needsReview + s.notStarted,
  }));

  const nextExam = data.upcomingAssessments[0];
  const daysToExam = nextExam?.dueDate
    ? Math.ceil(
        (new Date(nextExam.dueDate.length === 10 ? `${nextExam.dueDate}T12:00:00` : nextExam.dueDate).getTime() -
          Date.now()) /
          86400000,
      )
    : null;

  const renderBody = (type: string, item: DashboardItem) => {
    switch (type) {
      case "continue_study":
        return data.continueStudy ? (
          <div className="space-y-3">
            <div>
              <div className="font-medium">{data.continueStudy.title}</div>
              <div className="mt-1 text-xs text-[var(--color-text-muted)]">
                {MASTERY_LABELS[data.continueStudy.mastery] ?? data.continueStudy.mastery}
              </div>
            </div>
            <Link to={`/study/${data.continueStudy.id}`}>
              <Button variant="primary" size="sm">
                <PlayCircle size={14} /> Abrir conteúdo
              </Button>
            </Link>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhum conteúdo em estudo.</p>
        );
      case "upcoming_assessments":
        return data.upcomingAssessments.length ? (
          <ul className="space-y-2">
            {data.upcomingAssessments.map((a) => (
              <li
                key={a.id}
                className="flex items-start justify-between gap-2 rounded-md bg-[var(--color-bg-soft)] px-3 py-2"
              >
                <div>
                  <div className="text-sm font-medium">{a.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {a.subjectName ?? "Disciplina"} · {KIND_LABELS[a.kind] ?? a.kind}
                  </div>
                </div>
                <Badge tone="warning">
                  <CalendarClock size={12} className="mr-1" />
                  {formatDate(a.dueDate)}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma avaliação próxima.</p>
        );
      case "active_subjects":
        return data.activeSubjects.length ? (
          <ul className="space-y-2">
            {data.activeSubjects.slice(0, 6).map((s) => (
              <li key={s.id}>
                <Link
                  to={`/academic/subjects/${s.id}`}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-[var(--color-bg-soft)]"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ background: s.color || "var(--color-accent)" }}
                    />
                    {s.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma disciplina ativa.</p>
        );
      case "pending_contents":
        return data.pendingContents.length ? (
          <ul className="space-y-2">
            {data.pendingContents.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/study/${c.id}`}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-[var(--color-bg-soft)]"
                >
                  <span>{c.title}</span>
                  <Badge>{MASTERY_LABELS[c.mastery] ?? c.mastery}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nada pendente.</p>
        );
      case "recommended_reviews":
        return data.recommendedReviews.length ? (
          <ul className="space-y-2">
            {data.recommendedReviews.map((c) => (
              <li key={c.id}>
                <Link to={`/study/${c.id}`} className="flex justify-between text-sm hover:underline">
                  <span>{c.title}</span>
                  <Badge tone="accent">Revisar</Badge>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Sem revisões sugeridas.</p>
        );
      case "goals":
        return data.goals.length ? (
          <ul className="space-y-3">
            {data.goals.map((g) => (
              <li key={g.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="flex items-center gap-1.5">
                    <Target size={14} /> {g.title}
                  </span>
                  <span className="text-xs">{Math.round(g.progress)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-accent)]"
                    style={{ width: `${Math.min(100, g.progress)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma meta ativa.</p>
        );
      case "recent_performance":
        return data.recentAttempts.length ? (
          <ul className="space-y-2">
            {data.recentAttempts.map((a) => (
              <li key={a.id} className="flex justify-between text-sm">
                <span className="truncate pr-2">{a.exerciseTitle}</span>
                <Badge tone={a.isCorrect ? "success" : a.isCorrect === false ? "danger" : "neutral"}>
                  {a.isCorrect ? "Acerto" : a.isCorrect === false ? "Erro" : "—"}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Resolva exercícios para ver o desempenho.</p>
        );
      case "subject_progress":
        return chartData.length ? (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fill: "var(--color-text-faint)", fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-faint)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--color-bg-elevated)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                  }}
                />
                <Bar dataKey="dominado" stackId="a" fill="var(--color-success)" name="Dominado" />
                <Bar dataKey="pendente" stackId="a" fill="var(--color-accent)" name="Pendente" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Sem dados de progresso.</p>
        );
      case "recent_activity":
        return data.recentActivity.length ? (
          <ul className="space-y-2">
            {data.recentActivity.map((a) => (
              <li key={a.id} className="flex gap-2 text-sm">
                <CheckCircle2 size={14} className="mt-0.5 text-[var(--color-text-faint)]" />
                <div>
                  <div>{a.title}</div>
                  <div className="text-xs text-[var(--color-text-faint)]">{formatRelative(a.createdAt)}</div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Sem atividades ainda.</p>
        );
      case "flashcards_due":
        return (
          <div className="space-y-3">
            <div className="font-serif text-3xl font-semibold tabular-nums">{dueFlash}</div>
            <p className="text-sm text-[var(--color-text-muted)]">cartões vencidos para revisar</p>
            <Link to="/flashcards">
              <Button size="sm" variant="primary">
                Abrir flashcards
              </Button>
            </Link>
          </div>
        );
      case "tasks_today":
        return tasks.length ? (
          <ul className="space-y-2">
            {tasks.slice(0, 6).map((task) => (
              <li key={task.id} className="text-sm">
                {task.title}
                {task.dueDate && (
                  <span className="ml-2 text-xs text-[var(--color-text-faint)]">
                    {formatDate(task.dueDate)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma tarefa pendente.</p>
        );
      case "countdown_next_exam":
        return nextExam ? (
          <div>
            <div className="font-serif text-3xl font-semibold tabular-nums">
              {daysToExam != null ? Math.max(0, daysToExam) : "—"}
            </div>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">
              dias até {nextExam.title}
            </p>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhuma prova próxima.</p>
        );
      case "weekly_stats":
        return (
          <div className="space-y-1 text-sm">
            <div>Tentativas recentes: {data.recentAttempts.length}</div>
            <div>Conteúdos pendentes: {data.pendingContents.length}</div>
            <div>Flashcards vencidos: {dueFlash}</div>
            <Link to="/stats" className="mt-2 inline-block text-xs text-[var(--color-accent)]">
              Ver estatísticas →
            </Link>
          </div>
        );
      case "hardest_contents":
        return data.recommendedReviews.length ? (
          <ul className="space-y-2">
            {data.recommendedReviews.slice(0, 5).map((c) => (
              <li key={c.id}>
                <Link to={`/study/${c.id}`} className="text-sm hover:underline">
                  {c.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Sem conteúdos destacados.</p>
        );
      case "custom": {
        const cw = custom.find((c) => c.id === item.customWidgetId);
        if (!cw) return <p className="text-sm text-[var(--color-text-muted)]">Widget removido.</p>;
        let cfg: Record<string, unknown> = {};
        try {
          cfg = JSON.parse(cw.configJson || "{}");
        } catch {
          /* ignore */
        }
        if (cw.contentType === "notes" || cw.contentType === "text") {
          return (
            <p className="whitespace-pre-wrap text-sm text-[var(--color-text-muted)]">
              {String(cfg.text ?? "Sem texto ainda.")}
            </p>
          );
        }
        if (cw.contentType === "countdown") {
          const target = String(cfg.date ?? "");
          const days = target
            ? Math.ceil((new Date(target).getTime() - Date.now()) / 86400000)
            : null;
          return (
            <div>
              <div className="font-serif text-3xl font-semibold">{days ?? "—"}</div>
              <p className="text-xs text-[var(--color-text-muted)]">{String(cfg.label ?? "dias")}</p>
            </div>
          );
        }
        if (cw.contentType === "links") {
          const links = Array.isArray(cfg.links) ? (cfg.links as { label: string; url: string }[]) : [];
          return (
            <ul className="space-y-1 text-sm">
              {links.map((l, i) => (
                <li key={i}>
                  <a className="text-[var(--color-accent)]" href={l.url} target="_blank" rel="noreferrer">
                    {l.label || l.url}
                  </a>
                </li>
              ))}
              {!links.length && <li className="text-[var(--color-text-muted)]">Sem links.</li>}
            </ul>
          );
        }
        if (cw.contentType === "progress" || cw.contentType === "goal") {
          const pct = Number(cfg.progress ?? 0);
          return (
            <div>
              <div className="mb-1 text-sm">{String(cfg.label ?? cw.name)}</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.min(100, pct)}%`, background: cw.color || "var(--color-accent)" }}
                />
              </div>
            </div>
          );
        }
        if (cw.contentType === "data_stat") {
          return (
            <div className="text-sm">
              <div className="font-serif text-2xl font-semibold">{data.activeSubjects.length}</div>
              <div className="text-[var(--color-text-muted)]">disciplinas ativas</div>
            </div>
          );
        }
        return (
          <p className="text-sm text-[var(--color-text-muted)]">
            Tipo “{cw.contentType}” — edite a configuração no modo de personalização.
          </p>
        );
      }
      default:
        return <p className="text-sm text-[var(--color-text-muted)]">Widget desconhecido.</p>;
    }
  };

  const isEmpty =
    !data.activeSubjects.length &&
    !data.pendingContents.length &&
    !data.upcomingAssessments.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Painel</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Visão geral dos seus estudos e próximos compromissos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!editing ? (
            <Button
              data-tour="customize-dashboard"
              variant="primary"
              size="sm"
              onClick={() => setEditing(true)}
            >
              <LayoutGrid size={14} /> {copy.customize}
            </Button>
          ) : (
            <>
              <Button
                data-tour="widget-library"
                size="sm"
                onClick={() => setLibraryOpen(true)}
              >
                <Plus size={14} /> {copy.addWidget}
              </Button>
              <Button size="sm" onClick={() => setCustomOpen(true)}>
                {copy.createCustom}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const next = await api.resetDashboardLayout();
                  setItems(next);
                  toast.push("Layout padrão restaurado");
                }}
              >
                {copy.resetLayout}
              </Button>
              <Button size="sm" variant="primary" onClick={() => setEditing(false)}>
                {copy.doneEditing}
              </Button>
            </>
          )}
        </div>
      </div>

      {isEmpty && (
        <EmptyState
          icon={<BookOpen size={20} />}
          title="Comece sua jornada no Atlas"
          description="Cadastre um curso e disciplinas, importe materiais da IA ou crie conteúdos."
          actionLabel="Ir para Acadêmico"
          onAction={() => navigate("/academic")}
        />
      )}

      {!visible.length && (
        <EmptyState title={copy.empty} description="Use Adicionar widget no modo de edição." />
      )}

      <div data-tour="dashboard-grid" className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {visible.map((item) => {
          const title =
            item.widgetType === "custom"
              ? custom.find((c) => c.id === item.customWidgetId)?.name ?? "Personalizado"
              : widgetTitle(item.widgetType, item.titleOverride);
          return (
            <div key={item.id} className={sizeClass(item.size)}>
              <WidgetShell
                title={title}
                onDragStart={
                  editing
                    ? () => setDragId(item.id)
                    : undefined
                }
                onDragOver={
                  editing
                    ? (e) => {
                        e.preventDefault();
                      }
                    : undefined
                }
                onDrop={
                  editing
                    ? () => {
                        if (!dragId || dragId === item.id) return;
                        const next = [...items].sort((a, b) => a.position - b.position);
                        const from = next.findIndex((i) => i.id === dragId);
                        const to = next.findIndex((i) => i.id === item.id);
                        if (from < 0 || to < 0) return;
                        const [moved] = next.splice(from, 1);
                        next.splice(to, 0, moved);
                        void persist(next.map((i, position) => ({ ...i, position })));
                        setDragId(null);
                      }
                    : undefined
                }
                edit={
                  editing ? (
                    <div className="flex gap-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Tamanho"
                        onClick={async () => {
                          const cycle = item.size === "sm" ? "md" : item.size === "md" ? "lg" : "sm";
                          await persist(
                            items.map((i) => (i.id === item.id ? { ...i, size: cycle } : i)),
                          );
                        }}
                      >
                        {item.size}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title={copy.hideWidget}
                        onClick={async () => {
                          await persist(
                            items.map((i) =>
                              i.id === item.id ? { ...i, hidden: true } : i,
                            ),
                          );
                        }}
                      >
                        <EyeOff size={14} />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title={copy.removeWidget}
                        onClick={async () => {
                          await api.removeDashboardItem(item.id);
                          await load();
                          toast.push("Widget removido (dados preservados)");
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ) : undefined
                }
              >
                {renderBody(item.widgetType, item)}
              </WidgetShell>
            </div>
          );
        })}
      </div>

      {editing && items.some((i) => i.hidden || !i.enabled) && (
        <section className="rounded-xl border border-dashed border-[var(--color-border)] p-4">
          <div className="mb-2 text-sm font-semibold">Widgets ocultos / removidos</div>
          <div className="flex flex-wrap gap-2">
            {items
              .filter((i) => i.hidden || !i.enabled)
              .map((i) => (
                <Button
                  key={i.id}
                  size="sm"
                  onClick={async () => {
                    await persist(
                      items.map((x) =>
                        x.id === i.id ? { ...x, enabled: true, hidden: false } : x,
                      ),
                    );
                  }}
                >
                  {copy.restoreWidget}: {widgetTitle(i.widgetType, i.titleOverride)}
                </Button>
              ))}
          </div>
        </section>
      )}

      <Modal open={libraryOpen} onClose={() => setLibraryOpen(false)} title={copy.library} wide>
        <div className="grid gap-3 sm:grid-cols-2">
          {catalog.map((w) => {
            const present = presentTypes.has(w.type);
            return (
              <div
                key={w.type}
                className="rounded-lg border border-[var(--color-border-subtle)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium">{w.name}</div>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">{w.description}</p>
                    <div className="mt-2 text-[11px] text-[var(--color-text-faint)]">
                      Tamanho: {w.defaultSize}
                    </div>
                  </div>
                  {present ? (
                    <Badge>{copy.alreadyAdded}</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        await api.addDashboardItem(w.type, undefined, w.defaultSize);
                        await load();
                        toast.push(`${w.name} adicionado`);
                      }}
                    >
                      Adicionar
                    </Button>
                  )}
                </div>
                <div className="mt-3 h-16 rounded-md bg-[var(--color-bg-soft)] p-2 text-[10px] text-[var(--color-text-faint)]">
                  Prévia · {w.name}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal open={customOpen} onClose={() => setCustomOpen(false)} title={copy.createCustom}>
        <div className="space-y-3">
          <Field label="Nome">
            <Input
              value={customForm.name}
              onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })}
            />
          </Field>
          <Field label="Cor de destaque">
            <Input
              type="color"
              value={customForm.color ?? "#3d8bfd"}
              onChange={(e) => setCustomForm({ ...customForm, color: e.target.value })}
            />
          </Field>
          <Field label="Tamanho">
            <Select
              value={customForm.size ?? "md"}
              onChange={(e) => setCustomForm({ ...customForm, size: e.target.value })}
            >
              <option value="sm">Pequeno</option>
              <option value="md">Médio</option>
              <option value="lg">Grande</option>
            </Select>
          </Field>
          <Field label="Tipo de conteúdo">
            <Select
              value={customForm.contentType}
              onChange={(e) => setCustomForm({ ...customForm, contentType: e.target.value })}
            >
              {CUSTOM_TYPES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Texto / configuração simples">
            <Textarea
              value={(() => {
                try {
                  return JSON.parse(customForm.configJson ?? "{}").text ?? "";
                } catch {
                  return "";
                }
              })()}
              onChange={(e) =>
                setCustomForm({
                  ...customForm,
                  configJson: JSON.stringify({ text: e.target.value, label: customForm.name }),
                })
              }
            />
          </Field>
          <Button
            variant="primary"
            onClick={async () => {
              if (!customForm.name.trim()) {
                toast.push("Informe um nome", "error");
                return;
              }
              const w = await api.createCustomWidget(customForm);
              await api.addDashboardItem("custom", w.id, customForm.size);
              setCustomOpen(false);
              await load();
              toast.push("Widget personalizado criado");
            }}
          >
            Criar e adicionar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
