import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BookMarked,
  BookOpen,
  BookX,
  Brain,
  Calculator,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DatabaseBackup,
  GitBranch,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  MessageCircleQuestion,
  NotebookPen,
  Settings,
  Sparkles,
  Timer,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/i18n/pt-BR";

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const nav = t().nav;
  const links = [
    { to: "/", label: nav.dashboard, icon: LayoutDashboard },
    { to: "/academic", label: nav.academic, icon: BookOpen },
    { to: "/academic/semesters", label: "Semestres", icon: CalendarRange },
    { to: "/study", label: nav.study, icon: NotebookPen },
    { to: "/doubts", label: "Caderno de dúvidas", icon: MessageCircleQuestion },
    { to: "/exercises", label: nav.exercises, icon: ClipboardList },
    { to: "/errors", label: nav.errors, icon: BookX },
    { to: "/simulados", label: nav.simulados, icon: Timer },
    { to: "/flashcards", label: nav.flashcards, icon: Brain },
    { to: "/library", label: "Biblioteca", icon: BookMarked },
    { to: "/mindmaps", label: "Mapas mentais", icon: GitBranch },
    { to: "/tools", label: "Ferramentas", icon: Calculator },
    { to: "/planning", label: nav.planning, icon: CalendarDays },
    { to: "/stats", label: nav.stats, icon: BarChart3 },
    { to: "/ai", label: nav.ai, icon: Sparkles },
    { to: "/trash", label: nav.trash, icon: Trash2 },
    { to: "/help", label: nav.help, icon: HelpCircle },
    { to: "/whats-new", label: nav.whatsNew, icon: Megaphone },
    { to: "/backup", label: nav.backup, icon: DatabaseBackup },
    { to: "/settings", label: nav.settings, icon: Settings },
  ];

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-[var(--color-border-subtle)] bg-[var(--color-sidebar)] transition-[width] duration-200",
        collapsed ? "w-[68px]" : "w-[240px]",
      )}
    >
      <div className="flex h-14 items-center gap-2 border-b border-[var(--color-border-subtle)] px-3">
        <img
          src={`${import.meta.env.BASE_URL}atlas-mark.png`}
          alt="Atlas"
          className="h-8 w-8 shrink-0 object-contain"
          draggable={false}
        />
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
      </nav>
    </aside>
  );
}
