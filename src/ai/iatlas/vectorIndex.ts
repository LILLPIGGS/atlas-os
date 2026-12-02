/** Indexação incremental de vetores (Knowledge Engine 0.5.2). */
import { api } from "@/services/api";
import { embedText, EMBEDDING_VERSION, vectorToJson } from "./embeddings";

export type VectorSourceType =
  | "document"
  | "note"
  | "summary"
  | "formula"
  | "example"
  | "exercise"
  | "help"
  | "system";

export async function indexDocumentSegments(input: {
  libraryItemId: string;
  title: string;
  subjectId?: string | null;
  segments: { pageNumber: number; content: string }[];
}): Promise<number> {
  const rows = input.segments
    .filter((s) => s.content.trim().length > 20)
    .slice(0, 400)
    .map((s, i) => {
      const text = `${input.title} p.${s.pageNumber}: ${s.content}`;
      return {
        sourceType: "document" as const,
        sourceId: `${input.libraryItemId}:p${s.pageNumber}:${i}`,
        libraryItemId: input.libraryItemId,
        subjectId: input.subjectId ?? null,
        pageNumber: s.pageNumber,
        title: input.title,
        excerpt: s.content.slice(0, 500),
        embeddingJson: vectorToJson(embedText(text)),
        embeddingVersion: EMBEDDING_VERSION,
      };
    });
  await api.replaceKnowledgeVectors({
    sourceType: "document",
    libraryItemId: input.libraryItemId,
    vectors: rows,
  });
  return rows.length;
}

export async function indexContentKnowledge(input: {
  contentId: string;
  subjectId?: string | null;
  title: string;
  notesMd?: string | null;
  summaryMd?: string | null;
  formulasMd?: string | null;
  examplesMd?: string | null;
}): Promise<number> {
  const chunks: { sourceType: VectorSourceType; text: string }[] = [];
  if (input.notesMd?.trim()) chunks.push({ sourceType: "note", text: input.notesMd });
  if (input.summaryMd?.trim()) chunks.push({ sourceType: "summary", text: input.summaryMd });
  if (input.formulasMd?.trim()) chunks.push({ sourceType: "formula", text: input.formulasMd });
  if (input.examplesMd?.trim()) chunks.push({ sourceType: "example", text: input.examplesMd });
  const rows = chunks.map((c, i) => {
    const excerpt = c.text.replace(/\s+/g, " ").trim().slice(0, 500);
    const blob = `${input.title}: ${excerpt}`;
    return {
      sourceType: c.sourceType,
      sourceId: `${input.contentId}:${c.sourceType}:${i}`,
      contentId: input.contentId,
      subjectId: input.subjectId ?? null,
      title: input.title,
      excerpt,
      embeddingJson: vectorToJson(embedText(blob)),
      embeddingVersion: EMBEDDING_VERSION,
    };
  });
  await api.replaceKnowledgeVectors({
    sourceType: "content",
    contentId: input.contentId,
    vectors: rows,
  });
  return rows.length;
}

export async function indexHelpArticles(
  articles: { id: string; title: string; body: string }[],
): Promise<number> {
  const rows = articles.map((a) => ({
    sourceType: "help" as const,
    sourceId: `help:${a.id}`,
    title: a.title,
    excerpt: a.body.slice(0, 600),
    embeddingJson: vectorToJson(embedText(`${a.title}. ${a.body}`)),
    embeddingVersion: EMBEDDING_VERSION,
  }));
  await api.replaceKnowledgeVectors({
    sourceType: "help",
    vectors: rows,
  });
  return rows.length;
}
