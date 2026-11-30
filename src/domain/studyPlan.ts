import { addDays, format, parseISO, differenceInCalendarDays } from "date-fns";

/**
 * Distribui conteúdos entre hoje e a data-alvo, sem exigir horários fixos.
 */
export function distributeContents(
  contentIds: string[],
  targetDate?: string | null,
  startDate = new Date(),
): { contentId: string; scheduledDate: string }[] {
  if (!contentIds.length) return [];

  const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  let end = targetDate
    ? parseISO(targetDate.length === 10 ? `${targetDate}T12:00:00` : targetDate)
    : addDays(start, Math.max(contentIds.length - 1, 0));

  if (Number.isNaN(end.getTime()) || end < start) {
    end = addDays(start, Math.max(contentIds.length - 1, 0));
  }

  const span = Math.max(differenceInCalendarDays(end, start), 1);
  const n = contentIds.length;

  return contentIds.map((contentId, i) => {
    const offset = n === 1 ? 0 : Math.round((i * span) / Math.max(n - 1, 1));
    const date = addDays(start, Math.min(offset, span));
    return {
      contentId,
      scheduledDate: format(date, "yyyy-MM-dd"),
    };
  });
}

export function pendingCount(
  items: { status: string }[],
): { pending: number; done: number; total: number } {
  const pending = items.filter((i) => i.status === "pending").length;
  const done = items.filter((i) => i.status === "done").length;
  return { pending, done, total: items.length };
}
