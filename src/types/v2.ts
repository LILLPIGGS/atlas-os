export interface DashboardItem {
  id: string;
  widgetType: string;
  customWidgetId?: string | null;
  titleOverride?: string | null;
  size: string;
  position: number;
  enabled: boolean;
  hidden: boolean;
  configJson?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardItemUpdate {
  id: string;
  position: number;
  enabled: boolean;
  hidden: boolean;
  size?: string;
  titleOverride?: string;
  configJson?: string;
}

export interface CustomWidget {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  size: string;
  contentType: string;
  configJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomWidgetInput {
  name: string;
  icon?: string;
  color?: string;
  size?: string;
  contentType: string;
  configJson?: string;
}

export interface FlashcardDeck {
  id: string;
  name: string;
  description?: string | null;
  subjectId?: string | null;
  contentId?: string | null;
  createdAt: string;
  updatedAt: string;
  cardCount?: number | null;
  dueCount?: number | null;
}

export interface Flashcard {
  id: string;
  deckId: string;
  frontMd: string;
  backMd: string;
  extraMd?: string | null;
  tags?: string | null;
  subjectId?: string | null;
  contentId?: string | null;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt?: string | null;
  lastReviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardInput {
  deckId: string;
  frontMd: string;
  backMd: string;
  extraMd?: string;
  tags?: string;
  subjectId?: string;
  contentId?: string;
}

export interface StatsPayload {
  overview: {
    subjects: number;
    contentsTotal: number;
    contentsMastered: number;
    contentsPending: number;
    exercisesAttempted: number;
    exercisesCorrect: number;
    accuracy?: number | null;
    reviewsCount: number;
    flashcardsStudied: number;
    flashcardsDue: number;
    goalsCompleted: number;
  };
  masteryDistribution: { mastery: string; count: number }[];
  subjectAccuracy: {
    subjectId: string;
    subjectName: string;
    attempts: number;
    correct: number;
    accuracy: number;
  }[];
  timeline: {
    day: string;
    attempts: number;
    correct: number;
    reviews: number;
    flashcardReviews: number;
  }[];
  hardestContents: {
    id: string;
    title: string;
    subjectName: string;
    difficulty: number;
    mastery: string;
    wrongAttempts: number;
  }[];
}

export interface UpdateHistoryItem {
  id: string;
  fromVersion?: string | null;
  toVersion?: string | null;
  notes?: string | null;
  status: string;
  checkedAt: string;
  installedAt?: string | null;
}
