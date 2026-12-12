import { useEffect, useState } from "react";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { api } from "@/services/api";
import type { StatsPayload } from "@/types/v2";
import type { ContentPerformance } from "@/types/study";
import type { Subject } from "@/types/models";
import { MASTERY_LABELS } from "@/types/models";
import { Field, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { MasteryBadge } from "@/components/MasteryBadge";
import { HelpTip } from "@/features/help/HelpTip";
import { Link } from "react-router-dom";

const PERIODS = [
  { id: "7", label: "Últimos 7 dias", days: 7 },
  { id: "30", label: "Últimos 30 dias", days: 30 },
  { id: "semester", label: "Semestre (~120 dias)", days: 120 },
  { id: "all", label: "Todo o histórico", days: undefined },
];

function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-text-faint)]">
        {label}
      </div>
      <div className="mt-1 font-serif text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-[var(--color-text-muted)]">{hint}</div>}
    </div>
  );
}

/**
 * 0.6.0 — desempenho por conteúdo. Um exercício que aborda vários conteúdos conta uma vez em cada
 * um deles (e nunca duas vezes no mesmo). Mostra só conteúdos com exercícios.
 */
export function ContentPerformanceSection({ rows }: { rows: ContentPerformance[] }) {
  const withExercises = rows.filter((r) => r.exercises > 0);
  if (!withExercises.length) return null;
  const sorted = [...withExercises].sort(
    (a, b) => Number(b.needsReview) - Number(a.needsReview) || b.wrong - a.wrong || a.title.localeCompare(b.title, "pt-BR"),
  );
  return (
    <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
      <h2 className="mb-1 text-sm font-semibold">Desempenho por conteúdo</h2>
      <p className="mb-3 text-xs text-[var(--color-text-muted)]">
        Exercícios que abordam vários conteúdos contam para cada um deles.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--color-text-faint)]">
            <tr>
              <th className="py-1 pr-2 font-medium">Conteúdo</th>
              <th className="py-1 pr-2 font-medium">Exercícios</th>
              <th className="py-1 pr-2 font-medium">Acertos</th>
              <th className="py-1 pr-2 font-medium">Erros</th>
              <th className="py-1 pr-2 font-medium">Domínio</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.contentId} className="border-t border-[var(--color-border-subtle)]">
                <td className="py-1.5 pr-2">
                  <Link to={`/study/${r.contentId}`} className="hover:text-[var(--color-accent)]">
                    {r.title}
                  </Link>
                  <span className="ml-2 text-xs text-[var(--color-text-faint)]">{r.subjectName}</span>
                  {r.needsReview && (
                    <span className="ml-2 rounded bg-[var(--color-bg-soft)] px-1.5 py-0.5 text-[11px] text-[var(--color-warning)]">
                      revisar
                    </span>
                  )}
                </td>
                <td className="py-1.5 pr-2">{r.exercises}</td>
                <td className="py-1.5 pr-2">{r.correct}</td>
                <td className="py-1.5 pr-2">{r.wrong}</td>
                <td className="py-1.5 pr-2">
                  <MasteryBadge mastery={r.mastery} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StatsPage() {
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [performance, setPerformance] = useState<ContentPerformance[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [period, setPeriod] = useState("30");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const days = PERIODS.find((p) => p.id === period)?.days;
      const [s, subs] = await Promise.all([
        api.getStats(subjectId || undefined, days),
        api.listSubjects(),
      ]);
      setStats(s);
      setSubjects(subs);
      // 0.6.0: desempenho por conteúdo (não derruba a página se falhar).
      setPerformance(await api.getContentPerformance(subjectId || undefined, days).catch(() => []));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar estatísticas");
    } finally {
      setLoading(false);
    }
  };

  // 0.6.0 (Mini Atlas): mudança feita na outra interface (ou em outra tela) atualiza esta.
  useDataChanged(DATA.stats, () => {
    void load();
  });

  useEffect(() => {
    void load();
  }, [subjectId, period]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !stats) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando estatísticas…</div>;
  }

  if (error) {
    return (
      <EmptyState
        title="Não foi possível carregar as estatísticas"
        description={error}
        actionLabel="Tentar novamente"
        onAction={() => void load()}
      />
    );
  }

  if (!stats) return null;

  const o = stats.overview;
  const hasActivity =
    o.exercisesAttempted > 0 ||
    o.flashcardsStudied > 0 ||
    o.contentsTotal > 0 ||
    o.reviewsCount > 0;

  const masteryData = stats.masteryDistribution.map((m) => ({
    name: MASTERY_LABELS[m.mastery] ?? m.mastery,
    count: m.count,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
            Estatísticas <HelpTip tutorialId="stats" />
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Entenda seu desempenho para estudar com mais foco — sem pressão artificial.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Field label="Período" className="min-w-[180px]">
          <Select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Disciplina" className="min-w-[200px]">
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Todas</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {!hasActivity ? (
        <EmptyState
          icon={<BarChart3 size={20} />}
          title="Ainda não há dados suficientes"
          description="Cadastre disciplinas, estude conteúdos, resolva exercícios ou revise flashcards. As estatísticas nascem do seu uso real — nada é inventado."
          actionLabel="Ir para Central de estudos"
          onAction={() => {
            window.location.hash = "#/study";
          }}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard label="Disciplinas" value={o.subjects} />
            <StatCard label="Conteúdos" value={o.contentsTotal} />
            <StatCard label="Dominados / compreendidos" value={o.contentsMastered} />
            <StatCard label="Pendentes" value={o.contentsPending} />
            <StatCard
              label="Exercícios"
              value={o.exercisesAttempted}
              hint={
                o.accuracy != null
                  ? `Taxa de acertos: ${o.accuracy.toFixed(0)}%`
                  : "Sem tentativas ainda"
              }
            />
            <StatCard label="Revisões (conteúdo)" value={o.reviewsCount} />
            <StatCard
              label="Flashcards estudados"
              value={o.flashcardsStudied}
              hint={`${o.flashcardsDue} vencidos agora`}
            />
            <StatCard label="Metas concluídas" value={o.goalsCompleted} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
              <h2 className="mb-3 text-sm font-semibold">Distribuição de domínio</h2>
              {masteryData.length ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={masteryData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
                      <XAxis dataKey="name" tick={{ fill: "var(--color-text-faint)", fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-faint)", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          background: "var(--color-bg-elevated)",
                          border: "1px solid var(--color-border)",
                          borderRadius: 8,
                        }}
                      />
                      <Bar dataKey="count" fill="var(--color-accent)" name="Conteúdos" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)]">Sem distribuição ainda.</p>
              )}
            </section>

            <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
              <h2 className="mb-3 text-sm font-semibold">Acertos por disciplina</h2>
              {stats.subjectAccuracy.length ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.subjectAccuracy}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
                      <XAxis
                        dataKey="subjectName"
                        tick={{ fill: "var(--color-text-faint)", fontSize: 10 }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: "var(--color-text-faint)", fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "var(--color-bg-elevated)",
                          border: "1px solid var(--color-border)",
                          borderRadius: 8,
                        }}
                      />
                      <Bar dataKey="accuracy" fill="var(--color-success)" name="Acertos %" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)]">
                  Resolva exercícios associados a disciplinas para ver este gráfico.
                </p>
              )}
            </section>

            <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 lg:col-span-2">
              <h2 className="mb-3 text-sm font-semibold">Evolução no período</h2>
              {stats.timeline.length ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
                      <XAxis dataKey="day" tick={{ fill: "var(--color-text-faint)", fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fill: "var(--color-text-faint)", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          background: "var(--color-bg-elevated)",
                          border: "1px solid var(--color-border)",
                          borderRadius: 8,
                        }}
                      />
                      <Line type="monotone" dataKey="attempts" stroke="var(--color-accent)" name="Exercícios" />
                      <Line type="monotone" dataKey="correct" stroke="var(--color-success)" name="Acertos" />
                      <Line
                        type="monotone"
                        dataKey="flashcardReviews"
                        stroke="var(--color-warning)"
                        name="Flashcards"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)]">
                  Sem atividade registrada neste intervalo.
                </p>
              )}
            </section>
          </div>

          <ContentPerformanceSection rows={performance} />

          <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
            <h2 className="mb-3 text-sm font-semibold">Conteúdos com maior dificuldade</h2>
            {stats.hardestContents.length ? (
              <ul className="space-y-2">
                {stats.hardestContents.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/study/${c.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-[var(--color-bg-soft)]"
                    >
                      <span>
                        {c.title}
                        <span className="ml-2 text-xs text-[var(--color-text-faint)]">
                          {c.subjectName}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                        dificuldade {c.difficulty} · {c.wrongAttempts} erro(s)
                        <MasteryBadge mastery={c.mastery} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">
                Ainda não há conteúdos destacados por dificuldade.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
