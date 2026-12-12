/**
 * 0.6.0 — fila de gravação das anotações de um conteúdo, criada num só lugar. O Atlas principal
 * (ContentPage) e o Mini Atlas usam esta mesma função; `attachNoteSave` garante UMA fila por conteúdo
 * no processo, então as duas interfaces gravam pela mesma fila (sem gravações fora de ordem).
 */
import { api } from "@/services/api";
import type { Content } from "@/types/models";
import { createNoteSaveQueue, localDraftStore, pickNoteFields } from "@/domain/noteSaveQueue";
import { attachNoteSave } from "@/lib/pendingSaves";
import { mdToEditorHtml } from "@/lib/mdBridge";

export function attachContentNotes(c: Pick<Content, "id" | "title" | "notesMd" | "summaryMd" | "formulasMd" | "examplesMd">) {
  return attachNoteSave(c.id, c.title, () =>
    createNoteSaveQueue({
      contentId: c.id,
      initial: pickNoteFields(c),
      save: (contentId, fields) => api.saveContentNotes(contentId, fields),
      drafts: localDraftStore(),
    }),
  );
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Trecho citado com a origem (curso › disciplina › conteúdo), pronto para entrar numa anotação. */
export function quoteHtml(text: string, origin?: string | null): string {
  const body = escapeHtml(text.trim())
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const src = origin?.trim() ? `<p><em>Origem: ${escapeHtml(origin.trim())}</em></p>` : "";
  return `<blockquote>${body}${src}</blockquote>`;
}

/**
 * Acrescenta HTML ao FIM das anotações (nunca substitui). Usa a fila do conteúdo — se ele estiver
 * aberto em outra interface, inclusive com texto ainda não salvo, o trecho entra depois desse texto.
 * Resolve só depois que o host confirmou a gravação.
 */
export async function appendToContentNotes(contentId: string, html: string): Promise<void> {
  const c = await api.getContent(contentId);
  if (!c) throw new Error("O conteúdo de destino não existe mais (ou está na lixeira).");
  const { queue, release } = attachContentNotes(c);
  try {
    const current = queue.current().notesMd ?? "";
    const base = current.trim() ? mdToEditorHtml(current) : "";
    queue.update({ notesMd: `${base}${html}` });
    await queue.flush();
  } finally {
    release();
  }
}
