/**
 * O instalador/updater usa semver de 3 números (ex. 0.5.8).
 * A versão pública (tag/UI) tem 4 números (ex. 0.5.2.5) — nunca exibir o semver interno.
 * Ao mudar a versão, adicione a linha aqui: `version.consistency.test.ts` falha se faltar.
 */
export const SEMVER_TO_PUBLIC: Record<string, string> = {
  "0.5.4": "0.5.2.1",
  "0.5.5": "0.5.2.1",
  "0.5.6": "0.5.2.2",
  "0.5.7": "0.5.2.2",
  "0.5.8": "0.5.2.5",
  "0.5.9": "0.5.2.6",
  "0.5.10": "0.5.4",
  "0.5.11": "0.5.4.1",
  "0.5.12": "0.5.5",
  "0.6.0": "0.6.0",
};

/** Extrai "0.5.2.2" de notes tipo "Atlas 0.5.2.2". */
export function publicVersionFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const m = notes.match(/Atlas\s+(v?\d+(?:\.\d+)+)/i);
  return m ? m[1].replace(/^v/i, "") : null;
}

export function toPublicVersion(semverOrPublic: string, notes?: string | null): string {
  return SEMVER_TO_PUBLIC[semverOrPublic] ?? publicVersionFromNotes(notes) ?? semverOrPublic;
}
