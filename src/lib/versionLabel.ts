/**
 * O instalador/updater usa semver de 3 números (ex. 0.5.7).
 * A versão pública (tag/UI) é sempre 0.5.2.2 — nunca exibir 0.5.x interno.
 */
const SEMVER_TO_PUBLIC: Record<string, string> = {
  "0.5.4": "0.5.2.1",
  "0.5.5": "0.5.2.1",
  "0.5.6": "0.5.2.2",
  "0.5.7": "0.5.2.2",
  "0.5.8": "0.5.2.5",
};

/** Extrai "0.5.2.2" de notes tipo "Atlas 0.5.2.2". */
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
