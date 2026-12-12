import { NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAccountsVisible } from "@/features/account/AccountProvider";

const TABS = [
  { to: "/settings", label: "Preferências", end: true },
  { to: "/settings/account", label: "Minha conta" },
  { to: "/settings/diagnostics", label: "Diagnóstico / IA" },
  { to: "/settings/backup", label: "Backup" },
  { to: "/settings/trash", label: "Lixeira" },
  { to: "/settings/help", label: "Ajuda" },
  { to: "/settings/whats-new", label: "Novidades" },
];

export function SettingsLayout() {
  const accounts = useAccountsVisible();
  const tabs = accounts ? TABS : TABS.filter((t) => t.to !== "/settings/account");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Configurações</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          {accounts ? "Preferências, conta, backup, lixeira e ajuda do aplicativo." : "Preferências, backup, lixeira e ajuda do aplicativo."}
        </p>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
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
