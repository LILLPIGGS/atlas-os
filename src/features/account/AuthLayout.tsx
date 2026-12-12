import { Link, Outlet, useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, HardDrive, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAccount } from "./AccountProvider";
import { ConnectivityBadge, Notice } from "./AccountUi";

const MARK = `${import.meta.env.BASE_URL}${__ATLAS_CHANNEL__ === "test" ? "atlas-mark-test.png" : "atlas-mark.png"}`;

/** Moldura das telas de conta (fora do AppShell), responsiva e nos temas do Atlas. */
export function AuthLayout() {
  const { status, browserOnline } = useAccount();
  const navigate = useNavigate();
  return (
    <div className="flex h-full overflow-y-auto bg-[var(--color-bg)] text-[var(--color-text)]">
      <aside className="hidden w-[38%] max-w-md shrink-0 flex-col justify-between border-r border-[var(--color-border-subtle)] bg-[var(--color-sidebar)] p-8 lg:flex">
        <div className="flex items-center gap-2.5">
          <img src={MARK} alt="" className="h-9 w-9 object-contain" draggable={false} />
          <div>
            <div className="text-sm font-semibold tracking-tight">Atlas</div>
            <div className="text-[11px] text-[var(--color-text-faint)]">Personal Learning System</div>
          </div>
        </div>
        <div className="space-y-5">
          <h2 className="font-serif text-2xl font-semibold leading-snug">Seu acervo de estudos, do seu jeito.</h2>
          <ul className="space-y-3 text-sm text-[var(--color-text-muted)]">
            <li className="flex gap-2.5">
              <HardDrive size={16} className="mt-0.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
              Seus dados ficam neste computador. A conta é opcional.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
              Cada conta tem um espaço separado neste PC; a senha nunca é guardada.
            </li>
            <li className="flex gap-2.5">
              <BookOpen size={16} className="mt-0.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
              A IATLAS e todo o estudo continuam funcionando sem internet.
            </li>
          </ul>
        </div>
        <p className="text-[11px] text-[var(--color-text-faint)]">Login, cadastro e recuperação de senha precisam de internet.</p>
      </aside>

      <main className="flex flex-1 justify-center px-5 py-8 sm:items-center">
        <div className="w-full max-w-sm space-y-5 animate-fade-up">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 lg:hidden">
              <img src={MARK} alt="" className="h-7 w-7 object-contain" draggable={false} />
              <span className="text-sm font-semibold">Atlas</span>
            </div>
            <span className="hidden lg:block" />
            <ConnectivityBadge status={status} browserOnline={browserOnline} />
          </div>
          {status.configured ? (
            <Outlet />
          ) : (
            <div className="space-y-4">
              <h1 className="font-serif text-xl font-semibold">Contas indisponíveis</h1>
              <Notice tone="info">
                As contas ainda não estão configuradas nesta instalação. O Atlas funciona normalmente no modo local,
                com todos os seus dados neste computador.
              </Notice>
              <Button variant="primary" onClick={() => navigate("/", { replace: true })}>
                Continuar no modo local
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export function AuthHeader({ title, subtitle, back }: { title: string; subtitle?: React.ReactNode; back?: string }) {
  return (
    <div className="space-y-1.5">
      {back && (
        <Link
          to={back}
          className="mb-2 inline-flex items-center gap-1 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
        >
          <ArrowLeft size={12} aria-hidden /> Voltar
        </Link>
      )}
      <h1 className="font-serif text-xl font-semibold">{title}</h1>
      {subtitle && <p className="text-sm text-[var(--color-text-muted)]">{subtitle}</p>}
    </div>
  );
}

export function OfflineHint() {
  const { browserOnline } = useAccount();
  if (browserOnline) return null;
  return <Notice tone="warning">Sem internet. Entrar, criar conta e recuperar a senha precisam de conexão.</Notice>;
}
