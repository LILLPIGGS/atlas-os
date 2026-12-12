/**
 * Atlas 0.6.0 — Mini Atlas: estado compartilhado entre o Atlas principal (botão, atalho, menu de
 * seleção) e a janela interna. Fica acima do roteador principal; a janela usa roteadores próprios.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushPendingSaves } from "@/lib/pendingSaves";
import { useOptionalAccount } from "@/features/account/AccountProvider";
import {
  closeTab as closeTabState,
  dockInset,
  loadState,
  openTab as openTabState,
  saveState,
  setTabPath as setTabPathState,
  toggle as toggleState,
  touchRecent,
  withDefaultTab,
  clampRect,
  type Dock,
  type MiniAtlasState,
  type MiniTabKind,
  type Rect,
  type Viewport,
} from "./miniAtlasState";

export type NavRequest = { path: string; state?: unknown; nonce: number };

type Ctx = {
  state: MiniAtlasState;
  recent: string[];
  shellPresent: boolean;
  closeError: string | null;
  navRequests: Record<string, NavRequest>;
  inset: { left: number; right: number };
  toggle: () => void;
  /** Abre (ou ativa) uma aba do tipo; `path`/`navState` navegam dentro dela. */
  open: (kind?: MiniTabKind, path?: string, navState?: unknown) => void;
  close: () => Promise<boolean>;
  minimize: () => void;
  restore: () => void;
  setMaximized: (v: boolean) => void;
  setDock: (d: Dock) => void;
  setRect: (r: Rect) => void;
  activate: (id: string) => void;
  closeTab: (id: string) => void;
  setTabPath: (id: string, path: string) => void;
  registerShell: () => () => void;
};

const MiniCtx = createContext<Ctx | null>(null);

export const SHORTCUT_LABEL = "Ctrl+Shift+M";

export function isMiniAtlasShortcut(e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key" | "code">): boolean {
  return (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.code === "KeyM" || e.key.toLowerCase() === "m");
}

function viewport(): Viewport {
  if (typeof window === "undefined") return { w: 1280, h: 800 };
  return { w: window.innerWidth || 1280, h: window.innerHeight || 800 };
}

export function MiniAtlasProvider({ children }: { children: React.ReactNode }) {
  const account = useOptionalAccount();
  const profileId = account?.status.mode === "account" ? account.status.account?.id ?? "account" : "local";
  const [state, setState] = useState<MiniAtlasState>(() => loadState(viewport()));
  const [recent, setRecent] = useState<string[]>(() => (state.activeTab ? [state.activeTab] : []));
  const [shells, setShells] = useState(0);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [navRequests, setNavRequests] = useState<Record<string, NavRequest>>({});
  const profileRef = useRef(profileId);
  const nonce = useRef(0);

  // Perfil trocado sem reiniciar (não deveria acontecer, mas por defesa): grava o pendente e
  // troca TODO o estado do Mini Atlas pelo do perfil novo — nada da conta anterior fica visível.
  useEffect(() => {
    if (profileRef.current === profileId) return;
    profileRef.current = profileId;
    void flushPendingSaves().finally(() => {
      setState(loadState(viewport()));
      setRecent([]);
      setNavRequests({});
    });
  }, [profileId]);

  // Persistência (por perfil), com pequeno atraso para não gravar a cada pixel.
  useEffect(() => {
    const t = setTimeout(() => saveState(state), 200);
    return () => clearTimeout(t);
  }, [state]);

  // Resolução/tamanho da janela do app mudou: a janela interna volta para a área visível.
  useEffect(() => {
    const onResize = () => setState((s) => ({ ...s, rect: clampRect(s.rect, viewport()) }));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    setRecent((r) => touchRecent(r, state.activeTab));
  }, [state.activeTab]);

  const toggle = useCallback(() => {
    setCloseError(null);
    setState((s) => {
      const next = toggleState(s);
      if (next.minimized && !s.minimized) void flushPendingSaves();
      return next;
    });
  }, []);

  // Ctrl+Shift+M em qualquer lugar (inclusive dentro de campos de texto). Sem conflito com os
  // atalhos atuais (Ctrl+K busca, Ctrl+Z mapas, Shift+F10 menu do editor).
  useEffect(() => {
    if (shells === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isMiniAtlasShortcut(e)) return;
      e.preventDefault();
      e.stopPropagation();
      toggle();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shells, toggle]);

  const open = useCallback((kind?: MiniTabKind, path?: string, navState?: unknown) => {
    setCloseError(null);
    setState((s) => {
      const base = { ...s, open: true, minimized: false };
      const next = kind ? openTabState(base, kind, path) : withDefaultTab(base);
      if (kind && (path || navState !== undefined) && next.activeTab) {
        nonce.current += 1;
        const req = { path: path ?? next.tabs.find((t) => t.id === next.activeTab)!.path, state: navState, nonce: nonce.current };
        const id = next.activeTab;
        setNavRequests((r) => ({ ...r, [id]: req }));
      }
      return next;
    });
  }, []);

  /** Fecha só depois de gravar o que estiver pendente; se a gravação falhar, a janela fica. */
  const close = useCallback(async () => {
    const r = await flushPendingSaves();
    if (!r.ok) {
      setCloseError(
        `Não foi possível salvar: ${r.failed.map((f) => `${f.label} (${f.error})`).join("; ")}. ` +
          "A janela continua aberta para você não perder o texto.",
      );
      return false;
    }
    setCloseError(null);
    setState((s) => ({ ...s, open: false, minimized: false }));
    return true;
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      state,
      recent,
      shellPresent: shells > 0,
      closeError,
      navRequests,
      inset: dockInset(state),
      toggle,
      open,
      close,
      minimize: () => {
        void flushPendingSaves();
        setState((s) => ({ ...s, minimized: true }));
      },
      restore: () => setState((s) => ({ ...s, minimized: false, maximized: false })),
      setMaximized: (v) => setState((s) => ({ ...s, maximized: v, minimized: false })),
      setDock: (d) => setState((s) => ({ ...s, dock: d, maximized: false })),
      setRect: (r) => setState((s) => ({ ...s, rect: clampRect(r, viewport()) })),
      activate: (id) => {
        void flushPendingSaves();
        setState((s) => (s.tabs.some((t) => t.id === id) ? { ...s, activeTab: id } : s));
      },
      closeTab: (id) => {
        void flushPendingSaves();
        setState((s) => closeTabState(s, id));
        setNavRequests((r) => {
          const { [id]: _drop, ...rest } = r;
          return rest;
        });
      },
      setTabPath: (id, path) => setState((s) => setTabPathState(s, id, path)),
      registerShell: () => {
        setShells((n) => n + 1);
        return () => setShells((n) => n - 1);
      },
    }),
    [state, recent, shells, closeError, navRequests, toggle, open, close],
  );

  return <MiniCtx.Provider value={value}>{children}</MiniCtx.Provider>;
}

export function useMiniAtlas(): Ctx {
  const v = useContext(MiniCtx);
  if (!v) throw new Error("useMiniAtlas fora do MiniAtlasProvider");
  return v;
}

export function useOptionalMiniAtlas(): Ctx | null {
  return useContext(MiniCtx);
}
