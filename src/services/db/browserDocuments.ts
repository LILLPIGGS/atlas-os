/** Índice documental no browser (preview) — espelho leve do SQLite 0.5.1. */
import { nowIso, uid } from "@/lib/utils";

const KEY = "atlas.browser.docs.v51";

type Store = {
  pages: {
    libraryItemId: string;
    pageNumber: number;
    textContent: string;
    extractionMethod: string;
  }[];
  segments: {
    libraryItemId: string;
    pageNumber: number;
    position: number;
    content: string;
    subjectId?: string | null;
    documentTitle?: string;
  }[];
  jobs: Record<
    string,
    {
      status: string;
      progress: number;
      message?: string;
      pagesTotal: number;
      pagesDone: number;
      updatedAt: string;
    }
  >;
  titles: Record<string, string>;
};

function load(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Store;
  } catch {
    return { pages: [], segments: [], jobs: {}, titles: {} };
  }
}
function save(s: Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const browserDocuments = {
  upsertPage(input: {
    libraryItemId: string;
    pageNumber: number;
    textContent: string;
    extractionMethod: string;
  }) {
    const s = load();
    s.pages = s.pages.filter(
      (p) => !(p.libraryItemId === input.libraryItemId && p.pageNumber === input.pageNumber),
    );
    s.pages.push(input);
    save(s);
    return { ok: true, pageNumber: input.pageNumber };
  },
  replaceSegments(input: {
    libraryItemId: string;
    subjectId?: string | null;
    documentTitle?: string;
    segments: { pageNumber: number; content: string }[];
  }) {
    const s = load();
    s.segments = s.segments.filter((x) => x.libraryItemId !== input.libraryItemId);
    input.segments.forEach((seg, i) => {
      if (!seg.content.trim()) return;
      s.segments.push({
        libraryItemId: input.libraryItemId,
        pageNumber: seg.pageNumber,
        position: i,
        content: seg.content,
        subjectId: input.subjectId,
        documentTitle: input.documentTitle,
      });
    });
    if (input.documentTitle) s.titles[input.libraryItemId] = input.documentTitle;
    save(s);
  },
  upsertJob(input: {
    libraryItemId: string;
    status: string;
    progress: number;
    message?: string;
    pagesTotal?: number;
    pagesDone?: number;
  }) {
    const s = load();
    s.jobs[input.libraryItemId] = {
      status: input.status,
      progress: input.progress,
      message: input.message,
      pagesTotal: input.pagesTotal ?? 0,
      pagesDone: input.pagesDone ?? 0,
      updatedAt: nowIso(),
    };
    save(s);
    return { id: uid(), status: input.status, progress: input.progress };
  },
  getJob(libraryItemId: string) {
    const j = load().jobs[libraryItemId];
    if (!j) return null;
    return { libraryItemId, ...j };
  },
  clear(libraryItemId: string) {
    const s = load();
    s.pages = s.pages.filter((p) => p.libraryItemId !== libraryItemId);
    s.segments = s.segments.filter((p) => p.libraryItemId !== libraryItemId);
    delete s.jobs[libraryItemId];
    save(s);
  },
  search(query: string, subjectId?: string, limit = 8) {
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 2);
    const s = load();
    return s.segments
      .filter((seg) => {
        if (subjectId && seg.subjectId !== subjectId) return false;
        const low = seg.content.toLowerCase();
        return tokens.some((t) => low.includes(t));
      })
      .slice(0, limit)
      .map((seg) => ({
        id: uid(),
        libraryItemId: seg.libraryItemId,
        pageNumber: seg.pageNumber,
        content: seg.content,
        subjectId: seg.subjectId,
        documentTitle: seg.documentTitle || s.titles[seg.libraryItemId] || "Documento",
      }));
  },
  listStatus(libraryIds: { id: string; title: string }[]) {
    const s = load();
    return libraryIds.map((it) => {
      const job = s.jobs[it.id];
      const pagesIndexed = s.pages.filter((p) => p.libraryItemId === it.id).length;
      return {
        libraryItemId: it.id,
        title: it.title,
        status: job?.status || "unprocessed",
        progress: job?.progress || 0,
        pagesIndexed,
      };
    });
  },
};
