/** Action Engine — apenas ações de leitura/consulta seguras em 0.5.0. */
import type { AiSource } from "@/ai/types";

export type SafeAction =
  | { type: "open_source"; href: string; sourceId: string }
  | { type: "none" };

export function actionForSource(source: AiSource): SafeAction {
  if (source.href) {
    return { type: "open_source", href: source.href, sourceId: source.id };
  }
  return { type: "none" };
}

/** Nenhuma escrita acadêmica automática nesta versão. */
export function destructiveActionsAllowed(): false {
  return false;
}
