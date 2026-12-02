/**
 * Embeddings locais determinísticos (feature hashing) — Knowledge Engine 0.5.2.
 * Sem download de modelo: estável offline, adequado a busca híbrida + lexical.
 */
export const EMBEDDING_DIM = 256;
export const EMBEDDING_VERSION = "hash-tfidf-v1";

function hashToken(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function tokenize(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length > 2);
}

/** Vetor L2-normalizado de dimensão EMBEDDING_DIM. */
export function embedText(text: string): Float32Array {
  const vec = new Float32Array(EMBEDDING_DIM);
  const tokens = tokenize(text);
  if (!tokens.length) return vec;
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  for (const [tok, count] of tf) {
    const h = hashToken(tok);
    const idx = h % EMBEDDING_DIM;
    const sign = h & 1 ? 1 : -1;
    // log-TF
    vec[idx] += sign * (1 + Math.log(count));
  }
  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < EMBEDDING_DIM; i++) vec[i] /= norm;
  return vec;
}

export function cosineSimilarity(a: Float32Array | number[], b: Float32Array | number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot;
}

export function vectorToJson(vec: Float32Array): string {
  return JSON.stringify(Array.from(vec));
}

export function jsonToVector(raw: string): Float32Array {
  try {
    const arr = JSON.parse(raw) as number[];
    return Float32Array.from(arr);
  } catch {
    return new Float32Array(EMBEDDING_DIM);
  }
}

/** Score lexical simples (contagem de tokens). */
export function lexicalScore(text: string, queryTokens: string[]): number {
  if (!queryTokens.length) return 0;
  const low = text.toLowerCase();
  let s = 0;
  for (const t of queryTokens) if (low.includes(t)) s += 1;
  return s / queryTokens.length;
}
