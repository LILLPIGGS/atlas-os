/**
 * CUR-001 (pré-release 0.6.0): numa conta sem dados neste PC, quando o modo local tem estudos,
 * o Painel avisa que eles continuam no modo local e oferece a cópia — até copiar ou dispensar.
 * Antes, o aviso existia só na tela de boas-vindas e em Minha conta: quem entrava via um Atlas vazio.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Database } from "lucide-react";
import { accountApi } from "./accountApi";
import { useOptionalAccount } from "./AccountProvider";
import { profileKey } from "@/lib/profileStorage";

const DISMISS_KEY = "atlas.localDataBanner.dismissed";

export function LocalDataBanner() {
  const ctx = useOptionalAccount();
  const accountId = ctx?.status.mode === "account" ? ctx.status.account?.id : undefined;
  const [items, setItems] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(profileKey(DISMISS_KEY)) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!accountId || dismissed) return;
    let alive = true;
    accountApi
      .localData()
      .then((d) => alive && setItems(d.canMigrate ? d.local.total : 0))
      .catch(() => alive && setItems(0));
    return () => {
      alive = false;
    };
  }, [accountId, dismissed]);

  if (!accountId || dismissed || !items) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] p-3 text-sm"
    >
      <span className="flex items-start gap-2">
        <Database size={16} className="mt-0.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
        <span>
          Esta conta ainda não tem dados neste computador. Seus {items} {items === 1 ? "item" : "itens"} do modo local
          continuam lá, intactos (saia da conta para vê-los) — ou copie-os para esta conta.
        </span>
      </span>
      <span className="flex gap-2">
        <Link
          to="/settings/account"
          className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-xs font-medium text-[var(--color-accent-contrast,#fff)]"
        >
          Copiar dados locais…
        </Link>
        <button
          type="button"
          className="rounded-md px-3 py-1.5 text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]"
          onClick={() => {
            try {
              localStorage.setItem(profileKey(DISMISS_KEY), "1");
            } catch {
              /* sem armazenamento: some só nesta sessão */
            }
            setDismissed(true);
          }}
        >
          Agora não
        </button>
      </span>
    </div>
  );
}
