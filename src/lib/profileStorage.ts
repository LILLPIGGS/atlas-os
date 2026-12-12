/**
 * Atlas 0.6.0 — espaço de nomes do localStorage por perfil.
 *
 * O WebView2 tem um único localStorage por canal (Stable/Test). Rascunhos de anotações de uma
 * conta não podem ficar visíveis no perfil de outra. O perfil local mantém as chaves de antes
 * (rascunhos existentes continuam recuperáveis); cada conta ganha o prefixo `atlas.p.<uuid>.`.
 */
let namespace = "";

export function setStorageProfile(accountId: string | null | undefined): void {
  namespace = accountId && /^[0-9a-f-]{36}$/i.test(accountId) ? `atlas.p.${accountId.toLowerCase()}.` : "";
}

/** `atlas.noteDraft.x` → `atlas.p.<uuid>.noteDraft.x` numa conta; inalterada no modo local. */
export function profileKey(key: string): string {
  if (!namespace) return key;
  return namespace + key.replace(/^atlas\./, "");
}
