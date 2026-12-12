/** Ícone do Mini Atlas: a janela principal com uma janela menor à frente, na cor de destaque do tema. */
export function MiniAtlasIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <rect x="2.5" y="3.5" width="15" height="12" rx="2.5" stroke="var(--color-text-muted)" strokeWidth="1.6" />
      <rect x="9" y="9" width="12.5" height="11" rx="2.5" fill="var(--color-accent-soft)" stroke="var(--color-accent)" strokeWidth="1.8" />
      <path d="M11.5 12.2h7.5" stroke="var(--color-accent)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12.6" cy="16.6" r="1.1" fill="var(--color-accent)" />
      <path d="M15 16.6h3.5" stroke="var(--color-accent)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
