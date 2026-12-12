import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Calculator,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  LayoutDashboard,
  Settings,
  Sparkles,
  Wrench,
  NotebookPen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_VERSION } from "@/lib/appVersion";
import { BUILD_INFO, buildLabel, TEST_EDITION_LABEL } from "@/lib/channel";
import { AccountChip } from "@/features/account/AccountChip";
import { useAccountsVisible } from "@/features/account/AccountProvider";

type NavItem = { to: string; label: string; end?: boolean };
type NavGroup = {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  to?: string;
  end?: boolean;
  children?: NavItem[];
};

const GROUPS: NavGroup[] = [
  { id: "panel", label: "Painel", icon: LayoutDashboard, to: "/", end: true },
  {
    id: "academic",
    label: "Acadêmico",
    icon: BookOpen,
    children: [
      { to: "/academic", label: "Cursos e disciplinas", end: true },
      { to: "/planning", label: "Planejamento" },
    ],
  },
  {
    id: "semester",
    label: "Semestre",
    icon: CalendarRange,
    to: "/academic/semesters",
  },
  {
    id: "study",
    label: "Central de Estudos",
    icon: NotebookPen,
    children: [
      { to: "/study/notes", label: "Anotações" },
      { to: "/study/doubts", label: "Dúvidas" },
      { to: "/study/exercises", label: "Exercícios" },
      { to: "/study/errors", label: "Caderno de erros" },
      { to: "/study/simulados", label: "Simulados" },
      { to: "/study/flashcards", label: "Flashcards" },
    ],
  },
  { id: "library", label: "Biblioteca", icon: BookMarked, to: "/library" },
  {
    id: "tools",
    label: "Ferramentas",
    icon: Wrench,
    children: [
      { to: "/tools/mindmaps", label: "Mapas mentais" },
      { to: "/tools/calculator", label: "Calculadora" },
      { to: "/tools/graphs", label: "Gráficos" },
      { to: "/tools/converter", label: "Conversor" },
      { to: "/tools/extras", label: "Bases e constantes" },
    ],
  },
  { id: "stats", label: "Estatísticas", icon: BarChart3, to: "/stats" },
  // 0.5.3: Developer Center só no Atlas Test. A comparação com a constante do Vite remove
  // este grupo da build Stable (verificado por scripts/check-stable-bundle.mjs).
  ...(__ATLAS_CHANNEL__ === "test"
    ? [
        {
          id: "dev",
          label: "Developer Center",
          icon: FlaskConical,
          children: [
            { to: "/dev", label: "Painel", end: true },
            { to: "/dev/console", label: "Debug Console" },
            { to: "/dev/bugs", label: "Bugs" },
            { to: "/dev/flags", label: "Feature Flags" },
            { to: "/dev/database", label: "Banco de dados" },
            { to: "/dev/testdata", label: "Dados fictícios" },
            { to: "/dev/performance", label: "Desempenho" },
            { to: "/dev/tests", label: "Testes" },
            { to: "/dev/release", label: "Release Readiness" },
            { to: "/dev/updates", label: "Atualização local" },
          ],
        },
      ]
    : []),
  { id: "ai", label: "Central de IA", icon: Sparkles, to: "/ai" },
  {
    id: "settings",
    label: "Configurações",
    icon: Settings,
    children: [
      { to: "/settings", label: "Preferências", end: true },
      { to: "/settings/account", label: "Minha conta" },
      { to: "/settings/diagnostics", label: "Diagnóstico / IA" },
      { to: "/settings/backup", label: "Backup" },
      { to: "/settings/trash", label: "Lixeira" },
      { to: "/settings/help", label: "Ajuda" },
      { to: "/settings/whats-new", label: "Novidades" },
    ],
  },
];

function pathInGroup(pathname: string, group: NavGroup): boolean {
  if (group.to) {
    if (group.end) return pathname === group.to || pathname === `${group.to}/`;
    return pathname === group.to || pathname.startsWith(`${group.to}/`);
  }
  return (group.children ?? []).some(
    (c) => pathname === c.to || pathname.startsWith(`${c.to}/`) || (c.end && pathname === c.to),
  );
}

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const location = useLocation();
  const accounts = useAccountsVisible();
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const g of GROUPS) {
      if (g.children) init[g.id] = pathInGroup(location.pathname, g);
    }
    return init;
  });

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
      isActive
        ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
        : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
    );

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-[var(--color-border-subtle)] bg-[var(--color-sidebar)] transition-[width] duration-200",
        collapsed ? "w-[68px]" : "w-[240px]",
      )}
    >
      <div className="flex h-14 items-center gap-2 border-b border-[var(--color-border-subtle)] px-3">
        <img
          src={`${import.meta.env.BASE_URL}${__ATLAS_CHANNEL__ === "test" ? "atlas-mark-test.png" : "atlas-mark.png"}`}
          alt={__ATLAS_CHANNEL__ === "test" ? "Atlas Test" : "Atlas"}
          className="h-8 w-8 shrink-0 object-contain"
          draggable={false}
        />
        {!collapsed && (
          <div className="min-w-0">
            {__ATLAS_CHANNEL__ === "test" ? (
              <>
                <div className="flex items-center gap-1.5 truncate text-sm font-semibold tracking-tight">
                  Atlas Test
                  <span className="rounded bg-[#6a4ce6] px-1 text-[9px] font-bold leading-4 text-white">TEST</span>
                </div>
                <div className="truncate text-[11px] text-[var(--color-text-faint)]">Developer Edition</div>
              </>
            ) : (
              <>
                <div className="truncate text-sm font-semibold tracking-tight">Atlas</div>
                <div className="truncate text-[11px] text-[var(--color-text-faint)]">
                  Personal Learning
                </div>
              </>
            )}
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

      <nav className="flex-1 space-y-1 overflow-y-auto p-2">
        {GROUPS.map((group) => {
          const Icon = group.icon;
          const active = pathInGroup(location.pathname, group);

          if (!group.children) {
            return (
              <NavLink
                key={group.id}
                to={group.to!}
                end={group.end}
                className={linkClass}
                title={group.label}
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span className="truncate">{group.label}</span>}
              </NavLink>
            );
          }

          if (collapsed) {
            const first = group.children[0];
            return (
              <NavLink key={group.id} to={first.to} className={linkClass} title={group.label}>
                <Icon size={18} className="shrink-0" />
              </NavLink>
            );
          }

          const expanded = open[group.id] ?? active;
          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                  active
                    ? "text-[var(--color-text)]"
                    : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
                )}
                onClick={() => setOpen((s) => ({ ...s, [group.id]: !expanded }))}
              >
                <Icon size={18} className="shrink-0" />
                <span className="flex-1 truncate text-left font-medium">{group.label}</span>
                <ChevronDown
                  size={14}
                  className={cn("shrink-0 transition-transform", expanded ? "rotate-0" : "-rotate-90")}
                />
              </button>
              {expanded && (
                <div className="ml-3 space-y-0.5 border-l border-[var(--color-border-subtle)] pl-2">
                  {group.children.filter((child) => accounts || child.to !== "/settings/account").map((child) => (
                    <NavLink
                      key={child.to}
                      to={child.to}
                      end={child.end}
                      className={({ isActive }) =>
                        cn(
                          "block rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                          isActive
                            ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                            : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
                        )
                      }
                    >
                      {child.label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <AccountChip collapsed={collapsed} />

      {!collapsed && (
        <div className="border-t border-[var(--color-border-subtle)] px-3 py-2 text-[10px] text-[var(--color-text-faint)]">
          <span className="inline-flex items-center gap-1">
            <Calculator size={10} />{" "}
            {__ATLAS_CHANNEL__ === "test"
              ? `Atlas Test ${TEST_EDITION_LABEL} · ${buildLabel(BUILD_INFO)}`
              : APP_VERSION}
          </span>
        </div>
      )}
    </aside>
  );
}
