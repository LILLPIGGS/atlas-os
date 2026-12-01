/** Document Engine — contrato para 0.5.1 (OCR/indexação). Nesta versão: metadados da Biblioteca. */
import { api } from "@/services/api";

export type LibraryDocMeta = {
  id: string;
  title: string;
  subjectId?: string | null;
  contentId?: string | null;
  hasLocalFile: boolean;
};

/**
 * Lista documentos da Biblioteca para futura indexação.
 * Não extrai texto de PDF em 0.5.0.
 */
export async function listLibraryDocumentsForIndex(): Promise<LibraryDocMeta[]> {
  const items = await api.listLibrary();
  return items.map((it) => ({
    id: it.id,
    title: it.title,
    subjectId: it.subjectId ?? null,
    contentId: it.contentId ?? null,
    hasLocalFile: Boolean(it.path && !String(it.path).startsWith("http")),
  }));
}

export const DOCUMENT_ENGINE_STATUS = {
  version: "0.5.0-stub",
  ocr: false,
  textExtraction: false,
  pageReferences: false,
  note: "Implementação completa reservada à 0.5.1 — Document Intelligence",
} as const;
