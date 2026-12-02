import { NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/tools/mindmaps", label: "Mapas mentais" },
  { to: "/tools/calculator", label: "Calculadora" },
  { to: "/tools/calculos", label: "Cálculos" },
  { to: "/tools/graphs", label: "Gráficos" },
  { to: "/tools/converter", label: "Conversor" },
  { to: "/tools/extras", label: "Bases e constantes" },
];

export function ToolsLayout() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Ferramentas</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Mapas, calculadora, cálculos com fórmulas, gráficos e conversões acadêmicas.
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
