import { Navigate } from "react-router-dom";
import { useAccountsVisible } from "./AccountProvider";

/** Rotas de conta: sem contas nesta build (Atlas normal sem Supabase), volta para `fallback`. */
export function AccountsOnly({ children, fallback = "/" }: { children: React.ReactNode; fallback?: string }) {
  if (!useAccountsVisible()) return <Navigate to={fallback} replace />;
  return <>{children}</>;
}
