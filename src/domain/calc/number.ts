/** Números da ferramenta Cálculos: leitura em pt-BR, formatação e exato × aproximado. */

/**
 * Lê "2,5", "2.5", "-3", "1e-3", "1,5e3", "1.234,5". Devolve null se não for um número.
 * Nunca interpreta expressões (use o parser seguro para isso).
 */
export function parseNumber(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, "").replace(/−/g, "-");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** Arredonda a 12 algarismos significativos (remove ruído de ponto flutuante). */
export function clean(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  return Number(x.toPrecision(12));
}

function splitSci(x: number, sig?: number): { mant: string; exp: number } | null {
  const ax = Math.abs(x);
  if (ax !== 0 && (ax < 1e-4 || ax >= 1e9)) {
    const [m, e] = (sig === undefined ? x.toExponential() : x.toExponential(sig - 1)).split("e");
    return { mant: String(Number(m)).replace(".", ","), exp: Number(e) };
  }
  return null;
}

/** Texto: "1,5", "1,23 × 10⁻⁵". */
export function formatNumber(x: number, sig = 6): string {
  if (Number.isNaN(x)) return "indefinido";
  if (!Number.isFinite(x)) return x > 0 ? "∞" : "−∞";
  const c = denoise(x);
  const sci = splitSci(c, sig);
  if (sci) return `${sci.mant} × 10${String(sci.exp).split("").map((ch) => SUP[ch] ?? ch).join("")}`;
  return String(Number(c.toPrecision(sig))).replace(".", ",").replace("-", "−");
}

/** TeX: "1{,}5", "1{,}23 \\times 10^{-5}". */
export function texNumber(x: number, sig = 6): string {
  if (!Number.isFinite(x)) return x > 0 ? "\\infty" : "-\\infty";
  const c = denoise(x);
  const sci = splitSci(c, sig);
  if (sci) return `${sci.mant.replace(",", "{,}")} \\times 10^{${sci.exp}}`;
  return String(Number(c.toPrecision(sig))).replace(".", "{,}");
}

/**
 * ATL-052 — tolerância do "ruído de ponto flutuante". Contas com + − × ÷ e conversões de unidade
 * erram no máximo algumas unidades em 10⁻¹⁶ (relativo); 10⁻¹³ cobre cadeias longas sem aceitar
 * dígitos reais. Antes, `clean` (12 algarismos) era aplicado sempre: 1234567,1234567 virava
 * 1234567,12346 e era classificado como decimal exato.
 */
const NOISE = 1e-13;
/** Fração: só aceita diferença de poucas unidades de arredondamento (ulps) — a tolerância
 * relativa simples deixava 1234567,1234567 "virar" 1234567 + 10/81. */
const FRACTION_ULPS = 32;

/** x sem ruído de ponto flutuante — ou o próprio x, se a diferença for maior que ruído. */
export function denoise(x: number): number {
  if (!Number.isFinite(x) || Number.isInteger(x)) return x;
  const c = clean(x);
  return Math.abs(x - c) <= NOISE * Math.abs(x) ? c : x;
}

/** Fração p/q (q ≤ maxDen) equivalente a x, se houver (só diferença de ruído é aceita). */
export function asFraction(x: number, maxDen = 1000): { n: number; d: number } | null {
  if (!Number.isFinite(x)) return null;
  for (let d = 1; d <= maxDen; d++) {
    const n = Math.round(x * d);
    if (Number.isSafeInteger(n) && Math.abs(x - n / d) <= FRACTION_ULPS * Number.EPSILON * Math.abs(x)) {
      return { n, d };
    }
  }
  return null;
}

function decimals(x: number): number {
  const s = String(denoise(x));
  if (s.includes("e")) {
    const [m, e] = s.split("e");
    const md = (m.split(".")[1] ?? "").length;
    return Math.max(0, md - Number(e));
  }
  return (s.split(".")[1] ?? "").length;
}

export interface Exactness {
  exact: boolean;
  /** Forma exata quando não é um decimal curto (ex.: "1/3"). */
  fraction?: string;
}

/**
 * Exato quando, sem o ruído do ponto flutuante, é um decimal curto (≤ 6 casas) ou — para
 * contas só com + − × ÷ — uma fração de denominador pequeno. Caso contrário, aproximado.
 */
export function exactness(x: number, rationalOnly: boolean): Exactness {
  if (!Number.isFinite(x) || Math.abs(x) > Number.MAX_SAFE_INTEGER) return { exact: false };
  if (decimals(x) <= 6) return { exact: true };
  if (rationalOnly) {
    const f = asFraction(x);
    if (f && f.d > 1) return { exact: true, fraction: `${f.n}/${f.d}` };
  }
  return { exact: false };
}

/**
 * ATL-052 — texto do valor de um resultado. Um resultado marcado como exato nunca é mostrado
 * arredondado: decimal exato aparece completo; fração aparece como fração, com o decimal marcado
 * "≈"; resultado aproximado sempre leva "≈".
 */
export function displayValue(x: number, ex: Exactness, sig = 6): string {
  if (!ex.exact) return `≈ ${formatNumber(x, sig)}`;
  if (ex.fraction) return `${ex.fraction.replace("-", "−")} ≈ ${formatNumber(x, sig)}`;
  const value = denoise(x);
  const sci = splitSci(value);
  return (sci
    ? `${sci.mant} × 10${String(sci.exp).split("").map((char) => SUP[char] ?? char).join("")}`
    : String(value).replace(".", ",")).replace("-", "−");
}

/** Relação para os passos em TeX: "=" só quando o valor mostrado é o valor exato. */
export function texValue(x: number, ex: Exactness, sig = 6): string {
  if (ex.exact && !ex.fraction) {
    const value = denoise(x);
    const sci = splitSci(value);
    return sci
      ? `= ${sci.mant.replace(",", "{,}")} \\times 10^{${sci.exp}}`
      : `= ${String(value).replace(".", "{,}")}`;
  }
  if (ex.fraction) {
    const [n, d] = ex.fraction.split("/");
    return `= ${n.startsWith("-") ? "-" : ""}\\frac{${n.replace("-", "")}}{${d}} \\approx ${texNumber(x, sig)}`;
  }
  return `\\approx ${texNumber(x, sig)}`;
}
