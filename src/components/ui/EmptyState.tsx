import { Button } from "./Button";

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg-elevated)]/50 px-6 py-14 text-center animate-fade-up">
      {icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-bg-soft)] text-[var(--color-text-muted)]">
          {icon}
        </div>
      )}
      <h3 className="font-serif text-lg text-[var(--color-text)]">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-[var(--color-text-muted)]">{description}</p>
      {actionLabel && onAction && (
        <Button className="mt-5" variant="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
