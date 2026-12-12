import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useOptionalAccount } from "./AccountProvider";
import { Avatar, connectivityView } from "./AccountUi";

/** Conta (ou modo local) no rodapé da barra lateral, com o estado da sessão verificado pelo host. */
export function AccountChip({ collapsed }: { collapsed: boolean }) {
  const ctx = useOptionalAccount();
  if (!ctx) return null;
  const { status, browserOnline } = ctx;
  if (!status.configured && status.mode === "local") return null;
  const account = status.account;
  const view = connectivityView(status, browserOnline);
  const dot =
    view.tone === "online"
      ? "bg-[var(--color-success)]"
      : view.tone === "offline"
        ? "bg-[var(--color-warning)]"
        : view.tone === "expired"
          ? "bg-[var(--color-danger)]"
          : "bg-[var(--color-text-faint)]";
  return (
    <NavLink
      to="/settings/account"
      title={`${account?.displayName || account?.email || "Modo local"} — ${view.label}`}
      className={({ isActive }) =>
        cn(
          "mx-2 mb-2 flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
          isActive ? "bg-[var(--color-accent-soft)]" : "hover:bg-[var(--color-bg-soft)]",
        )
      }
    >
      <span className="relative">
        <Avatar name={account?.displayName} email={account?.email} size={26} />
        <span className={cn("absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--color-sidebar)]", dot)} aria-hidden />
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium text-[var(--color-text)]">
            {account ? account.displayName || account.email : "Modo local"}
          </span>
          <span className="block truncate text-[10px] text-[var(--color-text-faint)]">{account ? view.label : "Entrar ou criar conta"}</span>
        </span>
      )}
    </NavLink>
  );
}
