/**
 * Pontos de entrada do Mini Atlas:
 * - `MiniAtlasHost` fica FORA do roteador principal (a janela tem roteadores próprios) e só monta a
 *   janela — carregada sob demanda — quando o Atlas está na interface principal e o Mini está aberto.
 * - `MiniAtlasButton` é o botão global da barra superior.
 * - `useMiniAtlasShell` é chamado pelo `AppShell` (presença da interface principal + recuo lateral).
 */
import { lazy, Suspense, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useMiniAtlas, useOptionalMiniAtlas, SHORTCUT_LABEL } from "./MiniAtlasContext";
import { MiniAtlasIcon } from "./MiniAtlasIcon";

const MiniAtlasWindow = lazy(() => import("./MiniAtlasWindow"));

export function MiniAtlasHost() {
  const mini = useOptionalMiniAtlas();
  if (!mini || !mini.shellPresent || !mini.state.open) return null;
  return (
    <Suspense fallback={null}>
      <MiniAtlasWindow />
    </Suspense>
  );
}

export function MiniAtlasButton() {
  const mini = useOptionalMiniAtlas();
  if (!mini) return null;
  const visible = mini.state.open && !mini.state.minimized;
  return (
    <button
      type="button"
      onClick={mini.toggle}
      aria-pressed={visible}
      aria-label={visible ? "Ocultar o Mini Atlas" : "Abrir o Mini Atlas"}
      title={`Mini Atlas (${SHORTCUT_LABEL})`}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
        visible
          ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
          : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
      )}
    >
      <MiniAtlasIcon size={16} />
      <span className="hidden md:inline">Mini Atlas</span>
    </button>
  );
}

/** Registra a interface principal e devolve o recuo lateral (janela fixada à esquerda/direita). */
export function useMiniAtlasShell(): { left: number; right: number } {
  const mini = useOptionalMiniAtlas();
  const register = mini?.registerShell;
  useEffect(() => (register ? register() : undefined), [register]);
  return mini?.inset ?? { left: 0, right: 0 };
}

export { useMiniAtlas };
