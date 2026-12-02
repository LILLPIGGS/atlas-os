import { useEffect, useRef } from "react";
import { ExternalLink, Sparkles, X } from "lucide-react";

export type DoubtMenuAction = "open" | "ask" | "remove";

/**
 * Menu discreto ao clicar num trecho marcado como dúvida (0.5.2.6).
 * Teclado: abre com o foco na primeira opção; setas ↑/↓ navegam; Esc fecha.
 */
export function DoubtMarkMenu({
  anchor,
  onAction,
  onClose,
}: {
  anchor: { top: number; left: number; bottom: number };
  onAction: (action: DoubtMenuAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>("button");
    first?.focus();
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onScroll = () => onClose();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onScroll);
    };
  }, [onClose]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  // Abre abaixo do trecho; se não couber, acima. Nunca sai da janela.
  const width = 220;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
  const below = anchor.bottom + 6;
  const top = below + 140 > window.innerHeight ? Math.max(8, anchor.top - 140) : below;

  const item =
    "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-soft)] focus:bg-[var(--color-bg-soft)] focus:outline-none";

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Opções da dúvida"
      onKeyDown={onKeyDown}
      className="fixed z-50 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-1 shadow-lg animate-fade-up"
      style={{ top, left, width }}
    >
      <button type="button" role="menuitem" className={item} onClick={() => onAction("open")}>
        <ExternalLink size={14} className="text-[var(--color-text-muted)]" /> Abrir dúvida
      </button>
      <button type="button" role="menuitem" className={item} onClick={() => onAction("ask")}>
        <Sparkles size={14} className="text-[var(--color-accent)]" /> Perguntar ao IATLAS
      </button>
      <button type="button" role="menuitem" className={item} onClick={() => onAction("remove")}>
        <X size={14} className="text-[var(--color-text-muted)]" /> Remover marcação
      </button>
    </div>
  );
}
