/** Vetores no browser (preview) — espelho do SQLite 0.5.2. */
import { nowIso, uid } from "@/lib/utils";
import { cosineSimilarity, jsonToVector } from "@/ai/iatlas/embeddings";

const KEY = "atlas.browser.knowledge.v52";

export type KnowledgeVectorRow = {
  id: string;
  sourceType: string;
  sourceId: string;
  libraryItemId?: string | null;
  contentId?: string | null;
  subjectId?: string | null;
  pageNumber?: number | null;
  title: string;
  excerpt: string;
  embeddingJson: string;
  embeddingVersion: string;
  createdAt: string;
};

type Store = { vectors: KnowledgeVectorRow[] };

function load(): Store {
  try {
    return { vectors: [], ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { vectors: [] };
  }
}
function save(s: Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const browserKnowledge = {
  replaceVectors(input: {
    sourceType?: string;
    libraryItemId?: string | null;
    contentId?: string | null;
    vectors: (Omit<KnowledgeVectorRow, "id" | "createdAt" | "embeddingVersion"> & {
      embeddingVersion?: string;
    })[];
  }) {
    const s = load();
    if (input.sourceType === "document" && input.libraryItemId) {
      s.vectors = s.vectors.filter(
        (v) => !(v.sourceType === "document" && v.libraryItemId === input.libraryItemId),
      );
    } else if (input.contentId) {
      s.vectors = s.vectors.filter((v) => v.contentId !== input.contentId);
    } else if (input.sourceType === "help") {
      s.vectors = s.vectors.filter((v) => v.sourceType !== "help");
    }
    for (const v of input.vectors) {
      s.vectors = s.vectors.filter(
        (x) => !(x.sourceType === v.sourceType && x.sourceId === v.sourceId),
      );
      s.vectors.push({
        id: uid(),
        sourceType: v.sourceType,
        sourceId: v.sourceId,
        libraryItemId: v.libraryItemId,
        contentId: v.contentId,
        subjectId: v.subjectId,
        pageNumber: v.pageNumber,
        title: v.title,
        excerpt: v.excerpt,
        embeddingJson: v.embeddingJson,
        embeddingVersion: v.embeddingVersion || "hash-tfidf-v1",
        createdAt: nowIso(),
      });
    }
    save(s);
    return { ok: true, count: input.vectors.length };
  },
  search(input: {
    queryEmbeddingJson: string;
    subjectId?: string;
    limit?: number;
  }) {
    const q = jsonToVector(input.queryEmbeddingJson);
    const lim = input.limit ?? 20;
    return load()
      .vectors
      .filter((v) => !input.subjectId || !v.subjectId || v.subjectId === input.subjectId)
      .map((v) => ({
        ...v,
        score: cosineSimilarity(q, jsonToVector(v.embeddingJson)),
      }))
      .filter((v) => v.score >= 0.08)
      .sort((a, b) => b.score - a.score)
      .slice(0, lim);
  },
  clearLibrary(libraryItemId: string) {
    const s = load();
    s.vectors = s.vectors.filter((v) => v.libraryItemId !== libraryItemId);
    save(s);
  },
};
