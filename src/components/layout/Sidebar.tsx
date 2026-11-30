import { NavLink } from "react-router-dom";
import {
  BookOpen,
  Brain,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  DatabaseBackup,
  LayoutDashboard,
  NotebookPen,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/academic", label: "Acadêmico", icon: BookOpen },
  { to: "/study", label: "Central de estudos", icon: NotebookPen },
  { to: "/exercises", label: "Exercícios", icon: ClipboardList },
  { to: "/planning", label: "Planejamento", icon: CalendarDays },
  { to: "/ai", label: "Central de IA", icon: Sparkles },
  { to: "/backup", label: "Backup", icon: DatabaseBackup },
  { to: "/settings", label: "Configurações", icon: Settings },
];

const upcoming = [
  { label: "Flashcards", icon: Brain },
  { label: "Estatísticas", icon: Compass },
];

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-[var(--color-border-subtle)] bg-[var(--color-sidebar)] transition-[width] duration-200",
        collapsed ? "w-[68px]" : "w-[240px]",
      )}
    >
      <div className="flex h-14 items-center gap-2 border-b border-[var(--color-border-subtle)] px-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--color-accent)] text-sm font-bold text-white">
          A
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight">Atlas</div>
            <div className="truncate text-[11px] text-[var(--color-text-faint)]">
              Personal Learning
            </div>
          </div>
        )}
        <button
          className="ml-auto rounded-md p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]"
          onClick={onToggle}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                isActive
                  ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                  : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
              )
            }
            title={label}
          >
            <Icon size={18} className="shrink-0" />
            {!collapsed && <span className="truncate">{label}</span>}
          </NavLink>
        ))}

        {!collapsed && (
          <div className="px-2.5 pt-4 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
            Em breve
          </div>
        )}
        {upcoming.map(({ label, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-[var(--color-text-faint)] opacity-60"
            title={`${label} (Fase 2)`}
          >
            <Icon size={18} className="shrink-0" />
            {!collapsed && <span className="truncate">{label}</span>}
          </div>
        ))}
      </nav>
    </aside>
  );
}
