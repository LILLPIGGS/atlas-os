/** Busca híbrida (lexical + vetorial) + reranking — Knowledge Engine 0.5.2. */
import { api } from "@/services/api";
import { meaningfulTokens } from "./conversationEngine";
import {
  cosineSimilarity,
  embedText,
  jsonToVector,
  lexicalScore,
} from "./embeddings";
import { searchDocumentIndex } from "./documentSearch";

export type HybridHit = {
  sourceType: string;
  sourceId: string;
  title: string;
  excerpt: string;
  page?: number | null;
  libraryItemId?: string | null;
  contentId?: string | null;
  subjectId?: string | null;
  score: number;
  lexical: number;
  semantic: number;
};

function rerank(hits: HybridHit[], query: string): HybridHit[] {
  const tokens = meaningfulTokens(query);
  return hits
    .map((h) => {
      const titleBoost = lexicalScore(h.title, tokens) * 0.25;
      const pageBoost = h.page ? 0.02 : 0;
      const typeBoost =
        h.sourceType === "document" || h.sourceType === "note" || h.sourceType === "formula"
          ? 0.05
          : 0;
      return {
        ...h,
        score: h.lexical * 0.45 + h.semantic * 0.45 + titleBoost + pageBoost + typeBoost,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export async function hybridRetrieve(
  query: string,
  opts?: { subjectId?: string | null; limit?: number },
): Promise<HybridHit[]> {
  const limit = opts?.limit ?? 10;
  const tokens = meaningfulTokens(query);
  if (!tokens.length) return [];

  const qVec = embedText(query);
  let lexDocs: Awaited<ReturnType<typeof searchDocumentIndex>> = [];
  let vectors: Awaited<ReturnType<typeof api.searchKnowledgeVectors>> = [];
  try {
    lexDocs = await searchDocumentIndex(query, {
      subjectId: opts?.subjectId,
      limit: limit * 2,
    });
  } catch {
    lexDocs = [];
  }
  try {
    vectors = await api.searchKnowledgeVectors({
      queryEmbeddingJson: JSON.stringify(Array.from(qVec)),
      subjectId: opts?.subjectId ?? undefined,
      limit: 24,
    });
  } catch {
    vectors = [];
  }

  const byKey = new Map<string, HybridHit>();

  for (const d of lexDocs) {
    const key = `document:${d.libraryItemId}:p${d.page}`;
    byKey.set(key, {
      sourceType: "document",
      sourceId: key,
      title: d.title,
      excerpt: d.excerpt,
      page: d.page,
      libraryItemId: d.libraryItemId,
      score: 0,
      lexical: lexicalScore(`${d.title} ${d.excerpt}`, tokens),
      semantic: 0,
    });
  }

  for (const v of vectors) {
    const sem = cosineSimilarity(qVec, jsonToVector(v.embeddingJson));
    const lex = lexicalScore(`${v.title} ${v.excerpt}`, tokens);
    const key = `${v.sourceType}:${v.sourceId}`;
    const prev = byKey.get(key);
    if (prev) {
      prev.semantic = Math.max(prev.semantic, sem);
      prev.lexical = Math.max(prev.lexical, lex);
      if (v.excerpt && v.excerpt.length > prev.excerpt.length) prev.excerpt = v.excerpt;
    } else {
      byKey.set(key, {
        sourceType: v.sourceType,
        sourceId: v.sourceId,
        title: v.title,
        excerpt: v.excerpt,
        page: v.pageNumber ?? null,
        libraryItemId: v.libraryItemId ?? null,
        contentId: v.contentId ?? null,
        subjectId: v.subjectId ?? null,
        score: 0,
        lexical: lex,
        semantic: sem,
      });
    }
  }

  return rerank([...byKey.values()], query).slice(0, limit);
}
