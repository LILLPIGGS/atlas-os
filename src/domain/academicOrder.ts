/**
 * Ordem acadêmica cadastrada (0.5.2.6): `position`, depois data de criação.
 * O id só desempata registros idênticos para a ordem ser estável.
 * Espelha `content_neighbors` no Rust (`commands/study.rs`). Nunca ordena pelo nome.
 */
export function sortByAcademicOrder<T extends { id: string; position?: number | null; createdAt?: string | null }>(
  list: T[],
): T[] {
  return [...list].sort(
    (a, b) =>
      (a.position ?? 0) - (b.position ?? 0) ||
      String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) ||
      a.id.localeCompare(b.id),
  );
}

export type Neighbors<T> = { index: number; previous: T | null; next: T | null };

export function neighborsOf<T extends { id: string }>(ordered: T[], id: string): Neighbors<T> {
  const index = ordered.findIndex((c) => c.id === id);
  if (index < 0) return { index: -1, previous: null, next: null };
  return { index, previous: ordered[index - 1] ?? null, next: ordered[index + 1] ?? null };
}
