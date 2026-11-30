import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BookOpenCheck, Search, Sparkles } from "lucide-react";
import { FAQ, HELP_CATEGORIES, HELP_TUTORIALS } from "./helpContent";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { startGuide } from "./guidedTour";

export function HelpPage() {
  const { tutorialId } = useParams();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Todas");
  const navigate = useNavigate();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_TUTORIALS.filter((t) => {
      if (category !== "Todas" && t.category !== category) return false;
      if (!q) return true;
      const hay = `${t.title} ${t.summary} ${t.sections.map((s) => s.body).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query, category]);

  const active = tutorialId ? HELP_TUTORIALS.find((t) => t.id === tutorialId) : null;

  if (active) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <button
          className="text-xs text-[var(--color-accent)]"
          onClick={() => navigate("/help")}
        >
          ← Central de dúvidas
        </button>
        <div>
          <Badge>{active.category}</Badge>
          <h1 className="mt-2 font-serif text-2xl font-semibold">{active.title}</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{active.summary}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {active.route && (
            <Button variant="primary" onClick={() => navigate(active.route!)}>
              Abrir funcionalidade
            </Button>
          )}
          {active.guideId && (
            <Button
              onClick={() => {
                navigate(active.route ?? "/");
                setTimeout(() => startGuide(active.guideId!), 200);
              }}
            >
              Iniciar visita guiada
            </Button>
          )}
        </div>
        <div className="space-y-4">
          {active.sections.map((s) => (
            <section
              key={s.heading}
              className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
            >
              <h2 className="text-sm font-semibold">{s.heading}</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-text-muted)]">
                {s.body}
              </p>
            </section>
          ))}
        </div>
      </div>
    );
  }

  const recommended = HELP_TUTORIALS.filter((t) =>
    ["getting-started", "dashboard-customize", "flashcards", "ai-hub", "updates"].includes(t.id),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          <BookOpenCheck size={22} /> Dúvidas
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Central de ajuda do Atlas — funciona offline. Tire dúvidas sobre o app, não sobre matérias.
        </p>
      </div>

      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-faint)]"
        />
        <Input
          className="pl-8"
          placeholder="Pesquisar tutoriais e FAQs…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Sparkles size={14} /> Guia de primeiros passos
        </h2>
        <p className="mb-3 text-sm text-[var(--color-text-muted)]">
          Novo no Atlas? Comece pelo tutorial de introdução e depois personalize o painel.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => navigate("/help/getting-started")}>
            Abrir primeiros passos
          </Button>
          <Button
            onClick={() => {
              navigate("/");
              setTimeout(() => startGuide("widgets"), 200);
            }}
          >
            Visita guiada do painel
          </Button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Tutoriais recomendados</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {recommended.map((t) => (
            <Link
              key={t.id}
              to={`/help/${t.id}`}
              className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-3 text-sm hover:border-[var(--color-accent)]"
            >
              <div className="font-medium">{t.title}</div>
              <div className="mt-1 text-xs text-[var(--color-text-muted)]">{t.summary}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          className={`rounded-md px-2.5 py-1 text-xs ${
            category === "Todas"
              ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
              : "bg-[var(--color-bg-soft)] text-[var(--color-text-muted)]"
          }`}
          onClick={() => setCategory("Todas")}
        >
          Todas
        </button>
        {HELP_CATEGORIES.map((c) => (
          <button
            key={c}
            className={`rounded-md px-2.5 py-1 text-xs ${
              category === c
                ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                : "bg-[var(--color-bg-soft)] text-[var(--color-text-muted)]"
            }`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Todos os tutoriais</h2>
        <ul className="space-y-2">
          {filtered.map((t) => (
            <li key={t.id}>
              <Link
                to={`/help/${t.id}`}
                className="flex items-start justify-between gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-3 hover:border-[var(--color-accent)]"
              >
                <div>
                  <div className="text-sm font-medium">{t.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">{t.summary}</div>
                </div>
                <Badge>{t.category}</Badge>
              </Link>
            </li>
          ))}
          {!filtered.length && (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhum tutorial encontrado.</p>
          )}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Perguntas frequentes</h2>
        <div className="space-y-2">
          {FAQ.filter(
            (f) =>
              !query ||
              `${f.q} ${f.a}`.toLowerCase().includes(query.trim().toLowerCase()),
          ).map((f) => (
            <details
              key={f.q}
              className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2"
            >
              <summary className="cursor-pointer text-sm font-medium">{f.q}</summary>
              <p className="mt-2 text-sm text-[var(--color-text-muted)]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
