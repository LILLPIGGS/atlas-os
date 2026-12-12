/**
 * Atlas 0.6.0 — estado da conta para a interface.
 *
 * - Lê o estado no host antes de montar o app (o perfil já foi escolhido na partida) e define o
 *   espaço de nomes do localStorage do perfil.
 * - Renova a sessão sozinho: antes de expirar, quando a janela volta ao foco e quando a conexão volta.
 *   Falha de rede só muda o estado para "offline"; nunca desconecta.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { accountApi, LOCAL_ONLY_STATUS, type AccountStatus } from "./accountApi";
import { setStorageProfile } from "@/lib/profileStorage";
import { IS_TEST_CHANNEL } from "@/lib/channel";
import { isTauri } from "@/lib/utils";

type AccountCtx = {
  status: AccountStatus;
  /** Conectividade do sistema (navigator.onLine): só um indício; a verdade vem do servidor. */
  browserOnline: boolean;
  refresh: (force?: boolean) => Promise<AccountStatus>;
  reload: () => Promise<AccountStatus>;
};

const Ctx = createContext<AccountCtx | null>(null);

const RETRY_OFFLINE_MS = 60_000;

/** Quando renovar: 90 s antes de expirar (mínimo 15 s, máximo 30 min). */
export function nextRefreshDelay(status: AccountStatus, nowSec = Date.now() / 1000): number | null {
  if (status.mode !== "account" || !status.configured) return null;
  if (status.session === "expired") return null;
  if (status.session === "offline" || status.session === "checking") return RETRY_OFFLINE_MS;
  if (!status.expiresAt) return RETRY_OFFLINE_MS;
  const ms = (status.expiresAt - nowSec - 90) * 1000;
  return Math.min(30 * 60_000, Math.max(15_000, ms));
}

export function AccountProvider({ children, initial }: { children: React.ReactNode; initial?: AccountStatus }) {
  const [status, setStatus] = useState<AccountStatus | null>(initial ?? null);
  const [startError, setStartError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const inflight = useRef<Promise<AccountStatus> | null>(null);

  const apply = useCallback((s: AccountStatus) => {
    setStorageProfile(s.mode === "account" ? s.account?.id : null);
    setStatus(s);
    return s;
  }, []);

  const refresh = useCallback(
    (force = false) => {
      // Uma renovação por vez: chamadas simultâneas recebem a mesma promessa.
      if (inflight.current) return inflight.current;
      const p = accountApi
        .refresh(force)
        .then(apply)
        .catch(() => accountApi.status().then(apply))
        .finally(() => {
          inflight.current = null;
        });
      inflight.current = p;
      return p;
    },
    [apply],
  );

  const reload = useCallback(() => accountApi.status().then(apply), [apply]);

  useEffect(() => {
    if (initial) {
      apply(initial);
      return;
    }
    let alive = true;
    accountApi
      .status()
      .then((s) => {
        if (!alive) return;
        setStartError(null);
        apply(s);
        // Na conta: renova a sessão. No modo local com contas configuradas: envia as revogações
        // pendentes de uma saída feita sem internet (ATL-064).
        if (s.mode === "account" || (s.configured && s.pendingRevocations > 0)) void refresh(false);
      })
      .catch((e) => {
        if (!alive) return;
        // CDX-011: no desktop, sem saber qual perfil o host abriu, a interface não monta (os
        // rascunhos seriam lidos do perfil errado). Fora do desktop não há contas.
        if (isTauri()) setStartError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
        else apply(LOCAL_ONLY_STATUS);
      });
    return () => {
      alive = false;
    };
  }, [apply, initial, refresh, attempt]);

  useEffect(() => {
    const on = () => {
      setBrowserOnline(true);
      void refresh(true);
    };
    const off = () => setBrowserOnline(false);
    const focus = () => {
      if (document.visibilityState === "visible") void refresh(false);
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    document.addEventListener("visibilitychange", focus);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!status) return;
    const delay = nextRefreshDelay(status);
    if (delay == null) return;
    const t = setTimeout(() => void refresh(false), delay);
    return () => clearTimeout(t);
  }, [status, refresh]);

  const value = useMemo(
    () => (status ? { status, browserOnline, refresh, reload } : null),
    [status, browserOnline, refresh, reload],
  );

  if (!value && startError !== null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm" role="alert">
        <p className="max-w-md">
          O Atlas não conseguiu confirmar qual perfil de dados está aberto. Para não misturar anotações de contas
          diferentes, a interface não foi carregada.
        </p>
        {startError && <p className="max-w-md text-xs text-[var(--color-text-muted)]">{startError}</p>}
        <button
          type="button"
          className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-sm"
          onClick={() => {
            setStartError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!value) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-[var(--color-text-muted)]" role="status">
        Abrindo o Atlas…
      </div>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAccount(): AccountCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAccount fora do AccountProvider");
  return ctx;
}

/**
 * 0.5.5: a interface de contas só aparece no Atlas Test (onde o projeto Supabase é configurado pela
 * tela Minha conta) ou numa build com Supabase embutido. O Atlas normal 0.5.5 é compilado sem
 * Supabase, então fica sem "Minha conta", sem o chip de conta e sem as telas de login.
 */
export function accountsVisible(status: AccountStatus | null | undefined, testChannel: boolean = IS_TEST_CHANNEL): boolean {
  return testChannel || !!status?.configured;
}

export function useAccountsVisible(): boolean {
  return accountsVisible(useContext(Ctx)?.status);
}

/** Versão tolerante (componentes que também aparecem em testes sem o provedor). */
export function useOptionalAccount(): AccountCtx | null {
  return useContext(Ctx);
}
