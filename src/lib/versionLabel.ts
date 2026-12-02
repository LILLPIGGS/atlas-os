/**
 * O instalador/updater usa semver de 3 números (ex. 0.5.4/0.5.5).
 * A versão pública (tag/UI) é 0.5.2.1 — mapeamos para não assustar na tela.
 */
const SEMVER_TO_PUBLIC: Record<string, string> = {
  "0.5.4": "0.5.2.1",
  "0.5.5": "0.5.2.1",
};

/** Extrai "0.5.2.1" de notes tipo "Atlas 0.5.2.1". */
export function publicVersionFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const m = notes.match(/Atlas\s+(v?\d+(?:\.\d+)+)/i);
  return m ? m[1].replace(/^v/i, "") : null;
}

export function toPublicVersion(semverOrPublic: string, notes?: string | null): string {
  const fromNotes = publicVersionFromNotes(notes);
  if (fromNotes) return fromNotes;
  return SEMVER_TO_PUBLIC[semverOrPublic] ?? semverOrPublic;
}
