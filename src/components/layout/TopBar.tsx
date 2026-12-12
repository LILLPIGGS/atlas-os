import { lazy, Suspense, useEffect, useState } from "react";
import { MiniAtlasButton } from "@/features/mini-atlas/MiniAtlasHost";
import { useNavigate } from "react-router-dom";
import { Moon, Search, Sun } from "lucide-react";
import { useTheme } from "@/app/ThemeProvider";
import { api } from "@/services/api";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { MathText } from "@/components/SafeMarkdown";
import { isTauri } from "@/lib/utils";

/** Selo "TEST · build N" (flag ui.build-badge); inexistente na build Stable. */
const TestBuildBadge =
  __ATLAS_CHANNEL__ === "test"
    ? lazy(() => import("@/features/devcenter/TestChrome").then((m) => ({ default: m.TestBuildBadge })))
    : null;

export function TopBar() {
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{
    subjects: { id: string; name: string; type: string }[];
    contents: { id: string; name: string; type: string }[];
    exercises: { id: string; name: string; type: string }[];
  } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      api.searchGlobal(query.trim()).then((r) => {
        setResults(r);
        setOpen(true);
      });
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  const go = (type: string, id: string) => {
    setOpen(false);
    setQuery("");
    if (type === "subject") navigate(`/academic/subjects/${id}`);
    if (type === "content") navigate(`/study/${id}`);
    if (type === "exercise") navigate(`/exercises/${id}`);
  };

  return (
    // z-40: o backdrop-blur cria um contexto de empilhamento próprio; sem z-index, os cartões posicionados do painel
    // (WidgetGrid, até z-30) eram pintados por cima da lista da busca. Fica abaixo de modais (z-50) e toasts (z-60).
    <header className="relative z-40 flex h-14 items-center gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]/80 px-4 backdrop-blur">
      <div className="relative max-w-xl flex-1">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-faint)]"
        />
        <Input
          id="global-search"
          className="pl-9"
          placeholder="Pesquisar disciplinas, conteúdos, exercícios… (Ctrl+K)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {open && results && (
          <div className="absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] shadow-xl">
            {!results.subjects.length && !results.contents.length && !results.exercises.length ? (
              <div className="px-3 py-4 text-sm text-[var(--color-text-muted)]">
                Nenhum resultado.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto py-1">
                {[
                  ["Disciplinas", results.subjects],
                  ["Conteúdos", results.contents],
                  ["Exercícios", results.exercises],
                ].map(([label, items]) =>
                  (items as { id: string; name: string; type: string }[]).length ? (
                    <div key={label as string}>
                      <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
                        {label as string}
                      </div>
                      {(items as { id: string; name: string; type: string }[]).map((item) => (
                        <button
                          key={item.id}
                          className="flex w-full px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-soft)]"
                          onMouseDown={() => go(item.type, item.id)}
                        >
                          <MathText text={item.name} className="min-w-0" />
                        </button>
                      ))}
                    </div>
                  ) : null,
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <MiniAtlasButton />
        {TestBuildBadge && (
          <Suspense fallback={null}>
            <TestBuildBadge />
          </Suspense>
        )}
        {!isTauri() && (
          <span className="hidden rounded-md bg-[var(--color-warning)]/15 px-2 py-1 text-[11px] text-[var(--color-warning)] sm:inline">
            Modo navegador
          </span>
        )}
        <Button variant="ghost" size="sm" onClick={toggle} aria-label="Alternar tema">
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
      </div>
    </header>
  );
}
