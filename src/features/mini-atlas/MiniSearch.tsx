/**
 * Mini Atlas — pesquisa acadêmica compacta. Reusa a busca global do Atlas (disciplinas, conteúdos,
 * exercícios) e completa com cursos, unidades e biblioteca. Resultados abrem DENTRO do Mini Atlas.
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookMarked, Dumbbell, FileText, GraduationCap, Layers, Sigma } from "lucide-react";
import { api } from "@/services/api";
import { Input } from "@/components/ui/Input";
import { MathText } from "@/components/SafeMarkdown";
import { fold } from "./formulaIndex";

type Hit = { id: string; label: string; to: string; kind: "course" | "subject" | "unit" | "content" | "exercise" | "library" };

const GROUPS: { kind: Hit["kind"]; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { kind: "course", label: "Cursos", icon: GraduationCap },
  { kind: "subject", label: "Disciplinas", icon: Layers },
  { kind: "unit", label: "Unidades", icon: Layers },
  { kind: "content", label: "Conteúdos e anotações", icon: FileText },
  { kind: "exercise", label: "Exercícios", icon: Dumbbell },
  { kind: "library", label: "Biblioteca", icon: BookMarked },
];

export async function searchAcademic(query: string): Promise<Hit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const f = fold(q);
  const [global, courses, library, subjects] = await Promise.all([
    api.searchGlobal(q),
    api.listCourses().catch(() => []),
    api.listLibrary().catch(() => []),
    api.listSubjects().catch(() => []),
  ]);
  const units = (await Promise.all(subjects.map((s) => api.listUnits(s.id).catch(() => [])))).flat();
  const hits: Hit[] = [];
  for (const c of courses) if (fold(c.name).includes(f)) hits.push({ id: c.id, label: c.name, to: `/?course=${c.id}`, kind: "course" });
  for (const s of global.subjects) hits.push({ id: s.id, label: s.name, to: `/academic/subjects/${s.id}`, kind: "subject" });
  for (const u of units) if (fold(u.name).includes(f)) hits.push({ id: u.id, label: u.name, to: `/units/${u.id}`, kind: "unit" });
  for (const c of global.contents) hits.push({ id: c.id, label: c.name, to: `/study/${c.id}`, kind: "content" });
  for (const e of global.exercises) hits.push({ id: e.id, label: e.name, to: `/study/exercises/${e.id}`, kind: "exercise" });
  for (const l of library as { id: string; title: string }[])
    if (fold(l.title ?? "").includes(f)) hits.push({ id: l.id, label: l.title, to: "/library", kind: "library" });
  return hits;
}

export function MiniSearch() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get("q") ?? "";
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const my = ++seq.current;
    const t = setTimeout(() => {
      searchAcademic(q)
        .then((h) => my === seq.current && (setHits(h), setError(null)))
        .catch((e) => my === seq.current && setError(String(e?.message ?? e)));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="space-y-2">
      <Input
        aria-label="Pesquisar no Atlas"
        placeholder="Cursos, disciplinas, conteúdos, exercícios…"
        value={q}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
        autoFocus
      />
      {q.trim().length >= 2 && (
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs text-[var(--color-accent)] hover:underline"
          onClick={() => navigate(`/formulas?q=${encodeURIComponent(q)}`)}
        >
          <Sigma size={12} /> Procurar “{q}” nas fórmulas
        </button>
      )}
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      {hits && hits.length === 0 && q.trim().length >= 2 && <p className="text-xs text-[var(--color-text-muted)]">Nenhum resultado.</p>}
      {hits &&
        GROUPS.map(({ kind, label, icon: Icon }) => {
          const items = hits.filter((h) => h.kind === kind);
          if (!items.length) return null;
          return (
            <section key={kind}>
              <h3 className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">{label}</h3>
              <ul>
                {items.slice(0, 20).map((h) => (
                  <li key={`${kind}:${h.id}`}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-sm hover:bg-[var(--color-bg-soft)]"
                      onClick={() => navigate(h.to)}
                    >
                      <Icon size={13} />
                      <MathText text={h.label} className="min-w-0 truncate" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </div>
  );
}
