import { useEffect, useState } from "react";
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
  PlayCircle,
  Target,
  RefreshCw,
} from "lucide-react";
import { api } from "@/services/api";
import type { DashboardData } from "@/types/models";
import { KIND_LABELS, MASTERY_LABELS } from "@/types/models";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDate, formatRelative } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

function Widget({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 animate-fade-up">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--color-text)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getDashboard());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando dashboard…</div>;
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Não foi possível carregar o dashboard"
        description={error ?? "Erro desconhecido"}
        actionLabel="Tentar novamente"
        onAction={() => void load()}
      />
    );
  }

  const enabled = new Set(data.widgets.filter((w) => w.enabled).map((w) => w.widgetKey));
  const chartData = data.subjectProgress.map((s) => ({
    name: s.subjectName.length > 12 ? `${s.subjectName.slice(0, 12)}…` : s.subjectName,
    dominado: s.mastered + s.understood,
    pendente: s.studying + s.needsReview + s.notStarted,
  }));

  const isEmpty =
    !data.activeSubjects.length &&
    !data.pendingContents.length &&
    !data.upcomingAssessments.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Visão geral dos seus estudos e próximos compromissos.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          <RefreshCw size={14} /> Atualizar
        </Button>
      </div>

      {isEmpty && (
        <EmptyState
          icon={<BookOpen size={20} />}
          title="Comece sua jornada no Atlas"
          description="Cadastre um curso e disciplinas, importe materiais da IA ou crie conteúdos para o simulado."
          actionLabel="Ir para Acadêmico"
          onAction={() => navigate("/academic")}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {enabled.has("continue_study") && (
          <Widget title="Continuar estudando">
            {data.continueStudy ? (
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
              <p className="text-sm text-[var(--color-text-muted)]">
                Nenhum conteúdo em estudo no momento.
              </p>
            )}
          </Widget>
        )}

        {enabled.has("upcoming_assessments") && (
          <Widget
            title="Próximas provas e trabalhos"
            action={
              <Link to="/planning" className="text-xs text-[var(--color-accent)]">
                Ver tudo
              </Link>
            }
          >
            {data.upcomingAssessments.length ? (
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
            )}
          </Widget>
        )}

        {enabled.has("active_subjects") && (
          <Widget title="Disciplinas em andamento">
            {data.activeSubjects.length ? (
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
                      {s.code && <span className="text-xs text-[var(--color-text-faint)]">{s.code}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">Nenhuma disciplina ativa.</p>
            )}
          </Widget>
        )}

        {enabled.has("pending_contents") && (
          <Widget title="Conteúdos pendentes">
            {data.pendingContents.length ? (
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
            )}
          </Widget>
        )}

        {enabled.has("recommended_reviews") && (
          <Widget title="Revisões recomendadas">
            {data.recommendedReviews.length ? (
              <ul className="space-y-2">
                {data.recommendedReviews.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/study/${c.id}`}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-[var(--color-bg-soft)]"
                    >
                      <span>{c.title}</span>
                      <Badge tone="accent">Revisar</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">
                Sem revisões sugeridas ainda.
              </p>
            )}
          </Widget>
        )}

        {enabled.has("goals") && (
          <Widget title="Metas acadêmicas">
            {data.goals.length ? (
              <ul className="space-y-3">
                {data.goals.map((g) => (
                  <li key={g.id}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="flex items-center gap-1.5">
                        <Target size={14} /> {g.title}
                      </span>
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {Math.round(g.progress)}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-accent)] transition-all"
                        style={{ width: `${Math.min(100, g.progress)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">Nenhuma meta ativa.</p>
            )}
          </Widget>
        )}

        {enabled.has("recent_performance") && (
          <Widget title="Desempenho recente">
            {data.recentAttempts.length ? (
              <ul className="space-y-2">
                {data.recentAttempts.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="truncate pr-2">{a.exerciseTitle}</span>
                    <Badge tone={a.isCorrect ? "success" : a.isCorrect === false ? "danger" : "neutral"}>
                      {a.isCorrect ? "Acerto" : a.isCorrect === false ? "Erro" : "—"}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">
                Resolva exercícios para ver o desempenho.
              </p>
            )}
          </Widget>
        )}

        {enabled.has("subject_progress") && (
          <Widget title="Progresso por disciplina">
            {chartData.length ? (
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
                    <Bar dataKey="dominado" stackId="a" fill="var(--color-success)" name="Dominado/compreendido" />
                    <Bar dataKey="pendente" stackId="a" fill="var(--color-accent)" name="Pendente" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">Sem dados de progresso.</p>
            )}
          </Widget>
        )}

        {enabled.has("recent_activity") && (
          <Widget title="Atividades recentes">
            {data.recentActivity.length ? (
              <ul className="space-y-2">
                {data.recentActivity.map((a) => (
                  <li key={a.id} className="flex items-start gap-2 text-sm">
                    <CheckCircle2 size={14} className="mt-0.5 text-[var(--color-text-faint)]" />
                    <div>
                      <div>{a.title}</div>
                      <div className="text-xs text-[var(--color-text-faint)]">
                        {formatRelative(a.createdAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">Sem atividades ainda.</p>
            )}
          </Widget>
        )}
      </div>

      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <div className="mb-3 text-sm font-semibold">Personalizar widgets</div>
        <div className="flex flex-wrap gap-2">
          {data.widgets.map((w) => (
            <button
              key={w.id}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                w.enabled
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                  : "border-[var(--color-border)] text-[var(--color-text-muted)]"
              }`}
              onClick={async () => {
                const next = data.widgets.map((x) =>
                  x.id === w.id ? { ...x, enabled: !x.enabled } : x,
                );
                await api.updateDashboardWidgets(
                  next.map((x) => ({
                    widgetKey: x.widgetKey,
                    enabled: x.enabled,
                    position: x.position,
                  })),
                );
                setData({ ...data, widgets: next });
                toast.push("Dashboard atualizado");
              }}
            >
              {w.widgetKey.replaceAll("_", " ")}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
