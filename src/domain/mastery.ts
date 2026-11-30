import type { Content, Mastery } from "@/types/models";

export interface ReviewSuggestion {
  contentId: string;
  score: number;
  reasons: string[];
}

/**
 * Pontua conteúdos para revisão recomendada.
 * Não usa tempo de estudo como proxy de domínio.
 */
export function scoreReviewPriority(
  content: Content,
  opts: {
    daysSinceReview?: number | null;
    recentErrors?: number;
    daysToAssessment?: number | null;
  } = {},
): ReviewSuggestion {
  const reasons: string[] = [];
  let score = 0;

  const mastery = content.mastery as Mastery;
  if (mastery === "needs_review") {
    score += 40;
    reasons.push("Marcado para revisão");
  } else if (mastery === "understood") {
    score += 20;
    reasons.push("Compreendido — reforço recomendado");
  } else if (mastery === "studying") {
    score += 10;
  } else if (mastery === "mastered") {
    score -= 15;
  }

  score += content.difficulty * 4;
  score += content.priority * 5;

  if (content.confidence != null) {
    score += (5 - content.confidence) * 6;
    if (content.confidence <= 2) reasons.push("Baixa confiança");
  }

  const days = opts.daysSinceReview;
  if (days == null) {
    score += 15;
    reasons.push("Nunca revisado");
  } else if (days >= 14) {
    score += 25;
    reasons.push("Sem revisão há 2+ semanas");
  } else if (days >= 7) {
    score += 15;
    reasons.push("Sem revisão há 1+ semana");
  }

  if ((opts.recentErrors ?? 0) > 0) {
    score += opts.recentErrors! * 8;
    reasons.push("Erros recentes em exercícios");
  }

  if (opts.daysToAssessment != null && opts.daysToAssessment <= 7) {
    score += Math.max(0, 30 - opts.daysToAssessment * 3);
    reasons.push("Avaliação próxima");
  }

  return { contentId: content.id, score, reasons };
}

export function suggestReviews(
  contents: Content[],
  extras: Record<
    string,
    { daysSinceReview?: number | null; recentErrors?: number; daysToAssessment?: number | null }
  > = {},
  limit = 8,
): ReviewSuggestion[] {
  return contents
    .filter((c) => c.mastery !== "not_started")
    .map((c) => scoreReviewPriority(c, extras[c.id] ?? {}))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function weightedAverage(
  scores: { score: number; weight: number; maxScore: number }[],
): number | null {
  if (!scores.length) return null;
  let totalWeight = 0;
  let acc = 0;
  for (const s of scores) {
    if (s.maxScore <= 0) continue;
    totalWeight += s.weight;
    acc += (s.score / s.maxScore) * s.weight;
  }
  if (totalWeight === 0) return null;
  return (acc / totalWeight) * 10;
}
