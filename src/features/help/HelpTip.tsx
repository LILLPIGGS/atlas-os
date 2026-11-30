import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Link } from "react-router-dom";
import { HELP_TUTORIALS } from "./helpContent";

export function HelpTip({
  tutorialId,
  text,
}: {
  tutorialId?: string;
  text?: string;
}) {
  const [open, setOpen] = useState(false);
  const tutorial = HELP_TUTORIALS.find((t) => t.id === tutorialId);
  const body = text ?? tutorial?.summary ?? "Ajuda sobre esta funcionalidade.";

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        className="rounded-full p-0.5 text-[var(--color-text-faint)] hover:text-[var(--color-accent)]"
        aria-label="Ajuda"
        onClick={() => setOpen((v) => !v)}
      >
        <CircleHelp size={16} />
      </button>
      {open && (
        <div className="absolute left-0 top-6 z-40 w-64 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-3 text-xs shadow-lg">
          <p className="text-[var(--color-text-muted)]">{body}</p>
          {tutorial && (
            <Link
              to={`/help/${tutorial.id}`}
              className="mt-2 inline-block text-[var(--color-accent)]"
              onClick={() => setOpen(false)}
            >
              Abrir tutorial completo →
            </Link>
          )}
        </div>
      )}
    </span>
  );
}
