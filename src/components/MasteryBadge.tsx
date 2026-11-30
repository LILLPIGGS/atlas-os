import { MASTERY_LABELS } from "@/types/models";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  not_started: "mastery-not-started",
  studying: "mastery-studying",
  needs_review: "mastery-needs-review",
  understood: "mastery-understood",
  mastered: "mastery-mastered",
};

/** Badge de estado de aprendizado com cor + texto (nunca só cor). */
export function MasteryBadge({
  mastery,
  className,
}: {
  mastery: string;
  className?: string;
}) {
  const tone = TONE[mastery] ?? "mastery-not-started";
  const label = MASTERY_LABELS[mastery] ?? mastery;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium",
        tone,
        className,
      )}
      title={label}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-90" aria-hidden />
      {label}
    </span>
  );
}

export function masterySelectClass(mastery: string): string {
  return TONE[mastery] ?? "mastery-not-started";
}
