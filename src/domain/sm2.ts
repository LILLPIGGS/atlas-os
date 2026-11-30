/** SM-2 espaçado — classificação Atlas: again | hard | good | easy */

export type Sm2Rating = "again" | "hard" | "good" | "easy";

export interface Sm2CardState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export interface Sm2Result extends Sm2CardState {
  dueAt: string;
}

const RATING_MAP: Record<Sm2Rating, number> = {
  again: 0,
  hard: 3,
  good: 4,
  easy: 5,
};

export function applySm2(
  state: Sm2CardState,
  rating: Sm2Rating,
  now = new Date(),
): Sm2Result {
  const q = RATING_MAP[rating];
  let { easeFactor, intervalDays, repetitions, lapses } = state;

  if (q < 3) {
    repetitions = 0;
    lapses += 1;
    intervalDays = 1;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
  } else {
    if (repetitions === 0) {
      intervalDays = rating === "easy" ? 4 : rating === "hard" ? 1 : 1;
    } else if (repetitions === 1) {
      intervalDays = rating === "easy" ? 7 : rating === "hard" ? 3 : 6;
    } else {
      const hardMod = rating === "hard" ? 0.85 : rating === "easy" ? 1.3 : 1;
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor * hardMod));
    }
    repetitions += 1;
    easeFactor = Math.max(
      1.3,
      easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)),
    );
  }

  const due = new Date(now);
  due.setDate(due.getDate() + Math.max(1, Math.round(intervalDays)));

  return {
    easeFactor: Math.round(easeFactor * 100) / 100,
    intervalDays,
    repetitions,
    lapses,
    dueAt: due.toISOString(),
  };
}

export function isDue(dueAt?: string | null, now = new Date()): boolean {
  if (!dueAt) return true;
  return new Date(dueAt).getTime() <= now.getTime();
}
