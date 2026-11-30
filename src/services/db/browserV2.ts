import { applySm2, isDue, type Sm2Rating } from "@/domain/sm2";
import { nowIso, uid } from "@/lib/utils";
import type {
  CardInput,
  CustomWidget,
  CustomWidgetInput,
  DashboardItem,
  DashboardItemUpdate,
  Flashcard,
  FlashcardDeck,
  StatsPayload,
  UpdateHistoryItem,
} from "@/types/v2";

const KEY = "atlas.browser.v2";

interface V2Store {
  dashboardItems: DashboardItem[];
  customWidgets: CustomWidget[];
  decks: FlashcardDeck[];
  cards: Flashcard[];
  updateHistory: UpdateHistoryItem[];
}

function defaults(): V2Store {
  const ts = nowIso();
  const types = [
    "continue_study",
    "upcoming_assessments",
    "active_subjects",
    "pending_contents",
    "recommended_reviews",
    "goals",
    "recent_performance",
    "subject_progress",
    "recent_activity",
    "flashcards_due",
    "tasks_today",
    "countdown_next_exam",
  ];
  return {
    dashboardItems: types.map((widgetType, position) => ({
      id: uid(),
      widgetType,
      size: widgetType === "subject_progress" ? "lg" : "md",
      position,
      enabled: true,
      hidden: false,
      createdAt: ts,
      updatedAt: ts,
    })),
    customWidgets: [],
    decks: [],
    cards: [],
    updateHistory: [],
  };
}

function load(): V2Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return { ...defaults(), ...JSON.parse(raw) };
  } catch {
    return defaults();
  }
}

function save(s: V2Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const browserV2 = {
  async listDashboardItems() {
    return load().dashboardItems.sort((a, b) => a.position - b.position);
  },
  async saveDashboardLayout(items: DashboardItemUpdate[]) {
    const s = load();
    for (const u of items) {
      const item = s.dashboardItems.find((i) => i.id === u.id);
      if (!item) continue;
      item.position = u.position;
      item.enabled = u.enabled;
      item.hidden = u.hidden;
      if (u.size) item.size = u.size;
      if (u.titleOverride !== undefined) item.titleOverride = u.titleOverride;
      if (u.configJson !== undefined) item.configJson = u.configJson;
      item.updatedAt = nowIso();
    }
    save(s);
  },
  async addDashboardItem(widgetType: string, customWidgetId?: string, size?: string) {
    const s = load();
    const max = s.dashboardItems.reduce((m, i) => Math.max(m, i.position), -1);
    const item: DashboardItem = {
      id: uid(),
      widgetType,
      customWidgetId,
      size: size ?? "md",
      position: max + 1,
      enabled: true,
      hidden: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.dashboardItems.push(item);
    save(s);
    return item;
  },
  async removeDashboardItem(id: string) {
    const s = load();
    const item = s.dashboardItems.find((i) => i.id === id);
    if (item) {
      item.enabled = false;
      item.hidden = true;
      item.updatedAt = nowIso();
      save(s);
    }
  },
  async resetDashboardLayout() {
    const s = defaults();
    save(s);
    return s.dashboardItems;
  },
  async listCustomWidgets() {
    return load().customWidgets;
  },
  async createCustomWidget(input: CustomWidgetInput) {
    const s = load();
    const w: CustomWidget = {
      id: uid(),
      name: input.name,
      icon: input.icon,
      color: input.color,
      size: input.size ?? "md",
      contentType: input.contentType,
      configJson: input.configJson ?? "{}",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.customWidgets.unshift(w);
    save(s);
    return w;
  },
  async updateCustomWidget(id: string, input: CustomWidgetInput) {
    const s = load();
    const w = s.customWidgets.find((x) => x.id === id);
    if (!w) throw new Error("Widget não encontrado");
    Object.assign(w, {
      name: input.name,
      icon: input.icon,
      color: input.color,
      size: input.size ?? w.size,
      contentType: input.contentType,
      configJson: input.configJson ?? w.configJson,
      updatedAt: nowIso(),
    });
    save(s);
    return w;
  },
  async deleteCustomWidget(id: string) {
    const s = load();
    s.customWidgets = s.customWidgets.filter((w) => w.id !== id);
    s.dashboardItems = s.dashboardItems.filter((i) => i.customWidgetId !== id);
    save(s);
  },
  async listFlashcardDecks() {
    const s = load();
    return s.decks.map((d) => ({
      ...d,
      cardCount: s.cards.filter((c) => c.deckId === d.id).length,
      dueCount: s.cards.filter((c) => c.deckId === d.id && isDue(c.dueAt)).length,
    }));
  },
  async createFlashcardDeck(input: {
    name: string;
    description?: string;
    subjectId?: string;
    contentId?: string;
  }) {
    const s = load();
    const deck: FlashcardDeck = {
      id: uid(),
      name: input.name,
      description: input.description,
      subjectId: input.subjectId,
      contentId: input.contentId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      cardCount: 0,
      dueCount: 0,
    };
    s.decks.unshift(deck);
    save(s);
    return deck;
  },
  async deleteFlashcardDeck(id: string) {
    const s = load();
    s.decks = s.decks.filter((d) => d.id !== id);
    s.cards = s.cards.filter((c) => c.deckId !== id);
    save(s);
  },
  async listFlashcards(deckId?: string) {
    return load().cards.filter((c) => (deckId ? c.deckId === deckId : true));
  },
  async createFlashcard(input: CardInput) {
    const s = load();
    const card: Flashcard = {
      id: uid(),
      deckId: input.deckId,
      frontMd: input.frontMd,
      backMd: input.backMd,
      extraMd: input.extraMd,
      tags: input.tags,
      subjectId: input.subjectId,
      contentId: input.contentId,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      lapses: 0,
      dueAt: nowIso(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.cards.unshift(card);
    save(s);
    return card;
  },
  async updateFlashcard(id: string, input: CardInput) {
    const s = load();
    const card = s.cards.find((c) => c.id === id);
    if (!card) throw new Error("Cartão não encontrado");
    Object.assign(card, { ...input, updatedAt: nowIso() });
    save(s);
    return card;
  },
  async deleteFlashcard(id: string) {
    const s = load();
    s.cards = s.cards.filter((c) => c.id !== id);
    save(s);
  },
  async duplicateFlashcard(id: string) {
    const s = load();
    const card = s.cards.find((c) => c.id === id);
    if (!card) throw new Error("Cartão não encontrado");
    return this.createFlashcard({
      deckId: card.deckId,
      frontMd: card.frontMd,
      backMd: card.backMd,
      extraMd: card.extraMd ?? undefined,
      tags: card.tags ?? undefined,
      subjectId: card.subjectId ?? undefined,
      contentId: card.contentId ?? undefined,
    });
  },
  async getDueFlashcards(deckId?: string, limit = 50) {
    return (await this.listFlashcards(deckId)).filter((c) => isDue(c.dueAt)).slice(0, limit);
  },
  async reviewFlashcard(id: string, rating: string) {
    const s = load();
    const card = s.cards.find((c) => c.id === id);
    if (!card) throw new Error("Cartão não encontrado");
    const next = applySm2(
      {
        easeFactor: card.easeFactor,
        intervalDays: card.intervalDays,
        repetitions: card.repetitions,
        lapses: card.lapses,
      },
      rating as Sm2Rating,
    );
    Object.assign(card, {
      easeFactor: next.easeFactor,
      intervalDays: next.intervalDays,
      repetitions: next.repetitions,
      lapses: next.lapses,
      dueAt: next.dueAt,
      lastReviewedAt: nowIso(),
      updatedAt: nowIso(),
    });
    save(s);
    return card;
  },
  async importFlashcardsBulk(deckId: string, cards: CardInput[]) {
    let n = 0;
    for (const c of cards) {
      await this.createFlashcard({ ...c, deckId });
      n++;
    }
    return n;
  },
  async getStats(_subjectId?: string, _days?: number): Promise<StatsPayload> {
    // Browser preview: derive from localStorage v1 + v2 when available
    const raw = localStorage.getItem("atlas.browser.db.v1");
    const v1 = raw ? JSON.parse(raw) : { subjects: [], contents: [], attempts: [], goals: [] };
    const s = load();
    const contents = v1.contents ?? [];
    const attempts = v1.attempts ?? [];
    const correct = attempts.filter((a: { isCorrect?: boolean }) => a.isCorrect).length;
    return {
      overview: {
        subjects: (v1.subjects ?? []).length,
        contentsTotal: contents.length,
        contentsMastered: contents.filter((c: { mastery: string }) =>
          ["mastered", "understood"].includes(c.mastery),
        ).length,
        contentsPending: contents.filter((c: { mastery: string }) =>
          ["not_started", "studying", "needs_review"].includes(c.mastery),
        ).length,
        exercisesAttempted: attempts.length,
        exercisesCorrect: correct,
        accuracy: attempts.length ? (correct / attempts.length) * 100 : null,
        reviewsCount: 0,
        flashcardsStudied: s.cards.filter((c) => c.repetitions > 0).length,
        flashcardsDue: s.cards.filter((c) => isDue(c.dueAt)).length,
        goalsCompleted: (v1.goals ?? []).filter((g: { status: string }) => g.status === "completed")
          .length,
      },
      masteryDistribution: Object.entries(
        contents.reduce((acc: Record<string, number>, c: { mastery: string }) => {
          acc[c.mastery] = (acc[c.mastery] ?? 0) + 1;
          return acc;
        }, {}),
      ).map(([mastery, count]) => ({ mastery, count: count as number })),
      subjectAccuracy: [],
      timeline: [],
      hardestContents: [],
    };
  },
  async logUpdateCheck(input: {
    fromVersion?: string;
    toVersion?: string;
    notes?: string;
    status: string;
  }) {
    const s = load();
    s.updateHistory.unshift({
      id: uid(),
      fromVersion: input.fromVersion,
      toVersion: input.toVersion,
      notes: input.notes,
      status: input.status,
      checkedAt: nowIso(),
    });
    save(s);
  },
  async listUpdateHistory() {
    return load().updateHistory;
  },
};
