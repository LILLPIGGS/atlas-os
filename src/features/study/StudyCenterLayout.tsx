import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/study/notes", label: "Anotações" },
  { to: "/study/doubts", label: "Dúvidas" },
  { to: "/study/exercises", label: "Exercícios" },
  { to: "/study/errors", label: "Erros" },
  { to: "/study/simulados", label: "Simulados" },
  { to: "/study/flashcards", label: "Flashcards" },
];

export function StudyCenterLayout() {
  const location = useLocation();
  const seg = location.pathname.split("/")[2] ?? "";
  const hubTabs = new Set(["notes", "doubts", "exercises", "errors", "simulados", "flashcards"]);
  const isContent = Boolean(seg) && !hubTabs.has(seg);

  if (isContent) return <Outlet />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Central de Estudos</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Ambiente unificado para anotações, dúvidas, prática e revisão.
        </p>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                isActive
                  ? "bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                  : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </div>
      <Outlet />
    </div>
  );
}
