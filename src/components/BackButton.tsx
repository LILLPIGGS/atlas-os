import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

/** Seta de voltar — prioriza histórico do browser; fallback para `fallbackTo`. */
export function BackButton({
  fallbackTo = "/",
  label = "Voltar",
  className,
}: {
  fallbackTo?: string;
  label?: string;
  className?: string;
}) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
        className,
      )}
      onClick={() => {
        if (window.history.length > 1) {
          navigate(-1);
        } else {
          navigate(fallbackTo);
        }
      }}
      aria-label={label}
    >
      <ArrowLeft size={18} strokeWidth={2.25} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
