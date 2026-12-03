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
  const empty: Store = { pages: [], segments: [], jobs: {}, titles: {} };
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return empty;
  }
}
function save(s: Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

type SegmentsInput = {
  libraryItemId: string;
  subjectId?: string | null;
  documentTitle?: string;
  segments: { pageNumber: number; content: string }[];
};

function replaceSegments(store: Store, input: SegmentsInput) {
  store.segments = store.segments.filter((segment) => segment.libraryItemId !== input.libraryItemId);
  input.segments.forEach((segment, position) => {
    if (!segment.content.trim()) return;
    store.segments.push({
      ...segment,
      libraryItemId: input.libraryItemId,
      position,
      subjectId: input.subjectId,
      documentTitle: input.documentTitle,
    });
  });
  if (input.documentTitle) store.titles[input.libraryItemId] = input.documentTitle;
}

export const browserDocuments = {
  replaceIndex(
    input: SegmentsInput & { pages: Omit<Store["pages"][number], "libraryItemId">[] },
    job: Omit<Store["jobs"][string], "updatedAt">,
  ) {
    const store = load();
    store.pages = store.pages.filter((page) => page.libraryItemId !== input.libraryItemId);
    store.pages.push(...input.pages.map((page) => ({ ...page, libraryItemId: input.libraryItemId })));
    replaceSegments(store, input);
    store.jobs[input.libraryItemId] = { ...job, updatedAt: nowIso() };
    save(store);
  },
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
  replaceSegments(input: SegmentsInput) {
    const s = load();
    replaceSegments(s, input);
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
  search(query: string, subjectId?: string, limit = 8, activeLibraryIds?: ReadonlySet<string>) {
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 2);
    const s = load();
    return s.segments
      .filter((seg) => {
        if (activeLibraryIds && !activeLibraryIds.has(seg.libraryItemId)) return false;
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
