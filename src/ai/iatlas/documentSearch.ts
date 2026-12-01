/** Busca textual no índice documental local. */
import { api } from "@/services/api";
import { meaningfulTokens } from "./conversationEngine";

export async function searchDocumentIndex(
  query: string,
  opts?: { subjectId?: string | null; limit?: number },
): Promise<
  {
    libraryItemId: string;
    title: string;
    page: number;
    excerpt: string;
    href?: string;
  }[]
> {
  const tokens = meaningfulTokens(query);
  if (!tokens.length) return [];
  const rows = await api.searchDocumentSegments({
    query: tokens.join(" "),
    subjectId: opts?.subjectId ?? undefined,
    limit: opts?.limit ?? 8,
  });
  return rows.map((r) => ({
    libraryItemId: r.libraryItemId,
    title: r.documentTitle || "Documento",
    page: r.pageNumber,
    excerpt: r.content.slice(0, 320),
    href: `#/library`,
  }));
}
