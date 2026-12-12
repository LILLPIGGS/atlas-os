import { Navigate } from "react-router-dom";
import { useAccount } from "./AccountProvider";

/** Primeiro acesso com contas configuradas: mostra as boas-vindas antes do app (uma vez só). */
export function WelcomeGate({ children }: { children: React.ReactNode }) {
  const { status } = useAccount();
  if (status.needsWelcome) return <Navigate to="/conta/boas-vindas" replace />;
  return <>{children}</>;
}
