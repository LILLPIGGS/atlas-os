import { t } from "@/i18n/pt-BR";

export type BuiltinWidgetType =
  | "continue_study"
  | "upcoming_assessments"
  | "active_subjects"
  | "pending_contents"
  | "recommended_reviews"
  | "goals"
  | "recent_performance"
  | "subject_progress"
  | "recent_activity"
  | "flashcards_due"
  | "tasks_today"
  | "countdown_next_exam"
  | "weekly_stats"
  | "hardest_contents"
  | "pending_doubts";

export interface WidgetMeta {
  type: BuiltinWidgetType;
  name: string;
  description: string;
  defaultSize: "sm" | "md" | "lg";
}

const sizes: Record<BuiltinWidgetType, "sm" | "md" | "lg"> = {
  continue_study: "md",
  upcoming_assessments: "md",
  active_subjects: "md",
  pending_contents: "md",
  recommended_reviews: "md",
  goals: "md",
  recent_performance: "md",
  subject_progress: "lg",
  recent_activity: "md",
  flashcards_due: "md",
  tasks_today: "md",
  countdown_next_exam: "sm",
  weekly_stats: "md",
  hardest_contents: "md",
  pending_doubts: "md",
};

export function getWidgetCatalog(): WidgetMeta[] {
  const c = t().widgets.catalog;
  return (Object.keys(sizes) as BuiltinWidgetType[]).map((type) => ({
    type,
    name: c[type].name,
    description: c[type].description,
    defaultSize: sizes[type],
  }));
}

export function widgetTitle(type: string, override?: string | null) {
  if (override) return override;
  const c = t().widgets.catalog as Record<string, { name: string }>;
  return c[type]?.name ?? type;
}
