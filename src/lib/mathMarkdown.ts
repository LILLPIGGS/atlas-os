/**
 * Matemática no Markdown do Atlas — um único ponto de verdade para:
 *
 * - reconhecer fórmulas (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`) sem confundir cifrões de dinheiro
 *   (`R$ 10,00`, `US$5`, `$5 e $10`) nem mexer em blocos/trechos de código;
 * - reparar LaTeX que chegou corrompido por JSON escrito com barra única (`"\frac"` vira
 *   form-feed + `rac`, `"\theta"` vira TAB + `heta`, …) e LaTeX com escape duplo (`\\frac`);
 * - preparar o texto para o react-markdown (remark-math + rehype-katex) e para o editor visual
 *   (nós de fórmula do TipTap, com o LaTeX original guardado em `data-latex`).
 *
 * Nada aqui altera o banco: as correções são aplicadas na leitura (materiais antigos continuam
 * funcionando sem reimportação) e, na importação, apenas sobre texto inequivocamente corrompido.
 */

/** Marcador interno de "cifrão literal" (área de uso privado do Unicode; nunca sai daqui). */
export const LITERAL_DOLLAR = "";

export type MathDelim = "$" | "$$" | "\\(" | "\\[";

export type MathSegment =
  | { kind: "text"; raw: string }
  | { kind: "code"; raw: string }
  | {
      kind: "math";
      /** Trecho original, com delimitadores. */
      raw: string;
      /** LaTeX reparado, sem delimitadores (é o que vai para o KaTeX). */
      tex: string;
      /** LaTeX como estava, sem delimitadores. */
      rawTex: string;
      display: boolean;
      /** O `$$…$$`/`\[…\]` ocupa sozinho a(s) linha(s) — vira bloco centralizado. */
      standalone: boolean;
      /** Bloco dentro de citação (`> $$`), que o remark-math já entende sozinho. */
      quoted: boolean;
      /** Nenhum reparo foi necessário. */
      intact: boolean;
      delim: MathDelim;
    };

type MathPart = Extract<MathSegment, { kind: "math" }>;

// ---------------------------------------------------------------------------------------------
// Reparo de LaTeX corrompido
// ---------------------------------------------------------------------------------------------

/** Comandos LaTeX comuns em material acadêmico (usados para reconhecer escapes duplicados). */
const KNOWN_COMMANDS = new Set(
  (
    "frac dfrac tfrac sqrt lim int iint iiint oint sum prod coprod partial nabla infty " +
    "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi " +
    "pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega " +
    "Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega " +
    "sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh ln log exp det dim ker max min sup inf " +
    "cdot cdots ldots dots vdots ddots times div pm mp leq geq neq le ge ne approx equiv sim simeq cong " +
    "propto in notin ni subset subseteq supset supseteq cup cap emptyset varnothing forall exists " +
    "neg land lor implies iff to gets mapsto rightarrow leftarrow Rightarrow Leftarrow " +
    "leftrightarrow Leftrightarrow longrightarrow uparrow downarrow " +
    "vec hat bar dot ddot tilde overline underline overrightarrow widehat boldsymbol mathbf mathrm " +
    "mathbb mathcal mathit operatorname text textbf textit textrm quad qquad left right big Big " +
    "begin end matrix pmatrix bmatrix vmatrix cases aligned binom dbinom tbinom angle degree " +
    "perp parallel mid circ star ast oplus otimes therefore because triangle square displaystyle " +
    "rangle langle lceil rceil lfloor rfloor hbar ell Re Im"
  ).split(/\s+/),
);

const TAB_NAMES_LONG = /\t(heta|imes|ext|extbf|extit|extrm|frac|riangle|ilde|herefore|anh|binom)(?![a-zA-Z])/g;
const TAB_NAMES_SHORT = /\t(o|an|au|op)(?![a-zA-Z])/g;
const NEWLINE_NAMES =
  /\n(abla|eq|otin|eg|exists|leq|geq|ewline|earrow|warrow|mid|parallel|subseteq|supseteq|cong|ot)(?![a-zA-Z])/g;

/**
 * Reparos que valem para qualquer texto fora de código: form-feed e backspace nunca aparecem em
 * anotações reais; CR seguido de letra só surge de `\r…` (`\right`, `\rho`) mal escapado; TAB
 * seguido de nome longo de comando (`\theta`, `\times`, `\text`) idem.
 */
function repairUnambiguous(text: string): string {
  if (!/[\f\x08\r\t]/.test(text)) return text;
  return text
    .replace(/\f/g, "\\f")
    .replace(/\x08/g, "\\b")
    .replace(/\r(?=[a-zA-Z])/g, "\\r")
    .replace(TAB_NAMES_LONG, "\\t$1");
}

/** Aplica `repairUnambiguous` fora de blocos de código cercados (``` / ~~~). */
function repairUnambiguousOutsideCode(s: string): string {
  if (!/[\f\x08\r\t]/.test(s)) return s;
  const lines = s.split("\n");
  let fence: string | null = null;
  for (let k = 0; k < lines.length; k++) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(lines[k]);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !lines[k].slice(m[0].length).trim()) fence = null;
      continue;
    }
    if (m) {
      fence = m[1];
      continue;
    }
    lines[k] = repairUnambiguous(lines[k]);
  }
  return lines.join("\n");
}

/** Reparos de caracteres de controle que só são seguros dentro de uma fórmula. */
function repairControlInMath(tex: string, inline: boolean): string {
  if (!/[\t\n]/.test(tex)) return tex;
  let t = tex.replace(TAB_NAMES_SHORT, "\\t$1");
  // Fórmula em linha não tem quebra de linha legítima seguida de letra: é um `\n…` perdido.
  t = inline ? t.replace(/\n(?=[a-zA-Z])/g, "\\n") : t.replace(NEWLINE_NAMES, "\\n$1");
  return t;
}

/**
 * LaTeX com TODAS as barras duplicadas (`\\frac{a}{b}`, `\\\\` no lugar de `\\`) — típico de
 * JSON escapado duas vezes. Só desfaz quando o padrão é uniforme (nenhuma sequência ímpar de
 * barras) e há pelo menos um comando conhecido duplicado; quebras de linha `\\` legítimas de
 * matrizes e `aligned` ficam intactas.
 */
export function undoDoubleEscape(tex: string): string {
  if (!tex.includes("\\\\")) return tex;
  const runs = tex.match(/\\+/g) ?? [];
  if (runs.some((r) => r.length % 2 === 1)) return tex;
  let doubledCommand = false;
  for (const m of tex.matchAll(/\\\\([a-zA-Z]+)/g)) {
    if (KNOWN_COMMANDS.has(m[1])) {
      doubledCommand = true;
      break;
    }
  }
  return doubledCommand ? tex.replace(/\\\\/g, "\\") : tex;
}

/** Todos os reparos de uma fórmula (usado na exibição). */
export function repairTex(tex: string, inline: boolean): string {
  return undoDoubleEscape(repairControlInMath(tex, inline));
}

// ---------------------------------------------------------------------------------------------
// Tokenização (código / texto / fórmula)
// ---------------------------------------------------------------------------------------------

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
const isAlnum = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const LOOKS_LIKE_TEX = /\\[a-zA-Z]|[\^_{}]/;

function atLineStart(s: string, i: number): boolean {
  let k = i - 1;
  while (k >= 0 && (s[k] === " " || s[k] === "\t")) k--;
  return k < 0 || s[k] === "\n" || s[k] === ">";
}

function atLineStartStrict(s: string, i: number): boolean {
  let k = i - 1;
  let spaces = 0;
  while (k >= 0 && s[k] === " ") {
    k--;
    spaces++;
  }
  return spaces <= 3 && (k < 0 || s[k] === "\n");
}

function lineEndsAfter(s: string, j: number): boolean {
  let k = j;
  while (k < s.length && (s[k] === " " || s[k] === "\t")) k++;
  return k >= s.length || s[k] === "\n" || s[k] === "\r";
}

/** Fim do parágrafo (linha em branco) a partir de `i`, ou o fim do texto. */
function paragraphEnd(s: string, i: number): number {
  const re = /\n[ \t]*\n/g;
  re.lastIndex = i;
  const r = re.exec(s);
  return r ? r.index : s.length;
}

/** `$` de fechamento de uma fórmula em linha (regras do Pandoc). */
function findInlineClose(s: string, from: number, limit: number, relaxed: boolean): number {
  for (let j = from; j < limit; j++) {
    const c = s[j];
    if (c === "\\") {
      j++; // pula o caractere escapado (inclui `\$`)
      continue;
    }
    if (c !== "$") continue;
    if (s[j + 1] === "$") return -1; // `$$` no meio: não é fórmula simples
    if (!relaxed && isSpace(s[j - 1])) continue; // `$` precedido de espaço não fecha
    if (/[0-9]/.test(s[j + 1] ?? "")) continue; // `$x$5`, `$5 e $10`
    return j;
  }
  return -1;
}

function findDisplayClose(s: string, from: number, closer: "$$" | "\\]"): number {
  for (let j = from; j < s.length - 1; j++) {
    if (closer === "$$") {
      if (s[j] === "\\") {
        j++;
        continue;
      }
      if (s[j] === "$" && s[j + 1] === "$") return j;
    } else if (s[j] === "\\") {
      if (s[j + 1] === "]") return j;
      j++;
    }
  }
  return -1;
}

function findParenClose(s: string, from: number, limit: number): number {
  for (let j = from; j < limit - 1; j++) {
    if (s[j] === "\\") {
      if (s[j + 1] === ")") return j;
      j++;
    }
  }
  return -1;
}

function findBacktickClose(s: string, from: number, len: number): number {
  let j = from;
  while (j < s.length) {
    const k = s.indexOf("`", j);
    if (k < 0) return -1;
    let run = 0;
    while (s[k + run] === "`") run++;
    if (run === len) return k;
    j = k + run;
  }
  return -1;
}

/** Remove os prefixos `> ` de citação das linhas internas de um bloco de fórmula. */
function stripQuotePrefixes(tex: string): { tex: string; quoted: boolean } {
  const lines = tex.split("\n");
  if (lines.length < 2) return { tex, quoted: false };
  const inner = lines.slice(1).filter((l) => l.trim());
  if (!inner.length || !inner.every((l) => /^\s*>/.test(l))) return { tex, quoted: false };
  return {
    tex: [lines[0], ...lines.slice(1).map((l) => l.replace(/^\s*>\s?/, ""))].join("\n"),
    quoted: true,
  };
}

/**
 * Divide o texto em código, texto e fórmulas. Nos trechos de texto, cifrões que NÃO são fórmula
 * aparecem como `LITERAL_DOLLAR`. Nunca lança.
 */
export function splitMath(input: string): MathSegment[] {
  const s = repairUnambiguousOutsideCode(input ?? "");
  const out: MathSegment[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ kind: "text", raw: buf });
    buf = "";
  };
  const pushMath = (raw: string, rawTex: string, delim: MathDelim, display: boolean, standalone: boolean) => {
    flush();
    const q = display ? stripQuotePrefixes(rawTex) : { tex: rawTex, quoted: false };
    const tex = repairTex(q.tex, !display);
    out.push({
      kind: "math",
      raw,
      rawTex,
      tex,
      intact: tex === q.tex,
      display,
      standalone,
      quoted: q.quoted,
      delim,
    });
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];

    // Bloco de código cercado (``` ou ~~~) no início da linha.
    if ((c === "`" || c === "~") && atLineStartStrict(s, i)) {
      const fence = /^(`{3,}|~{3,})[^\n]*/.exec(s.slice(i, i + 200));
      if (fence) {
        const mark = fence[1];
        const closeRe = new RegExp(`\\n {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*(?=\\n|$)`, "g");
        closeRe.lastIndex = i + fence[0].length;
        const close = closeRe.exec(s);
        const end = close ? close.index + close[0].length : s.length;
        flush();
        out.push({ kind: "code", raw: s.slice(i, end) });
        i = end;
        continue;
      }
    }

    // Trecho de código em linha (qualquer quantidade de crases).
    if (c === "`") {
      let len = 0;
      while (s[i + len] === "`") len++;
      const closeIdx = findBacktickClose(s, i + len, len);
      if (closeIdx >= 0) {
        flush();
        out.push({ kind: "code", raw: s.slice(i, closeIdx + len) });
        i = closeIdx + len;
        continue;
      }
      buf += s.slice(i, i + len);
      i += len;
      continue;
    }

    if (c === "\\") {
      const n = s[i + 1];
      if (n === "$" || n === "\\") {
        buf += c + n; // `\$` (dinheiro já escapado) e `\\` ficam como estão
        i += 2;
        continue;
      }
      if (n === "(") {
        const close = findParenClose(s, i + 2, paragraphEnd(s, i));
        if (close >= 0 && s.slice(i + 2, close).trim()) {
          pushMath(s.slice(i, close + 2), s.slice(i + 2, close), "\\(", false, false);
          i = close + 2;
          continue;
        }
      }
      if (n === "[") {
        const close = findDisplayClose(s, i + 2, "\\]");
        const tex = close >= 0 ? s.slice(i + 2, close) : "";
        const standalone = close >= 0 && atLineStart(s, i) && lineEndsAfter(s, close + 2);
        // `\[nota\]` no meio de uma frase é colchete escapado do Markdown, não fórmula.
        if (close >= 0 && tex.trim() && (standalone || /[\\^_={}0-9+\-*/]/.test(tex))) {
          pushMath(s.slice(i, close + 2), tex, "\\[", true, standalone);
          i = close + 2;
          continue;
        }
      }
      buf += c;
      i += 1;
      continue;
    }

    if (c === "$") {
      if (s[i + 1] === "$") {
        const close = findDisplayClose(s, i + 2, "$$");
        if (close >= 0 && s.slice(i + 2, close).trim()) {
          const standalone = atLineStart(s, i) && lineEndsAfter(s, close + 2);
          pushMath(s.slice(i, close + 2), s.slice(i + 2, close), "$$", true, standalone);
          i = close + 2;
          continue;
        }
        buf += LITERAL_DOLLAR + LITERAL_DOLLAR;
        i += 2;
        continue;
      }
      // `$` simples: não abre colado a letra/número (R$, US$) nem seguido de espaço — a não ser
      // que o conteúdo seja claramente LaTeX (`$ \frac{a}{b} $`).
      if (!isAlnum(s[i - 1])) {
        const limit = paragraphEnd(s, i);
        if (!isSpace(s[i + 1])) {
          const close = findInlineClose(s, i + 1, limit, false);
          if (close > i + 1) {
            pushMath(s.slice(i, close + 1), s.slice(i + 1, close), "$", false, false);
            i = close + 1;
            continue;
          }
        } else {
          const close = findInlineClose(s, i + 1, limit, true);
          if (close > i + 1 && LOOKS_LIKE_TEX.test(s.slice(i + 1, close))) {
            pushMath(s.slice(i, close + 1), s.slice(i + 1, close), "$", false, false);
            i = close + 1;
            continue;
          }
        }
      }
      buf += LITERAL_DOLLAR; // cifrão de dinheiro / sem par: nunca vira fórmula
      i += 1;
      continue;
    }

    buf += c;
    i += 1;
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------------------------
// Saídas
// ---------------------------------------------------------------------------------------------

const LITERAL_RE = new RegExp(LITERAL_DOLLAR, "g");
const QUICK_SKIP = /[$\\\f\x08\r\t]/;

function mathToMarkdown(seg: MathPart): string {
  const tex = seg.tex.trim();
  // `$$` de várias linhas sem reparo já é um bloco válido para o remark-math (inclusive dentro
  // de listas e citações): não mexe, para não perder a indentação.
  if (seg.delim === "$$" && seg.intact && (seg.quoted || seg.raw.includes("\n"))) return seg.raw;
  if (seg.display && seg.standalone) return `\n$$\n${tex}\n$$\n`;
  if (seg.display) return `$$${tex}$$`;
  return `$${tex}$`;
}

/**
 * Markdown pronto para o remark-math: `\(…\)` → `$…$`, `\[…\]` e `$$…$$` sozinhos na linha →
 * bloco centralizado, cifrões de dinheiro e `$` sem par escapados (`\$`), LaTeX corrompido
 * reparado. Código não é tocado.
 */
export function prepareMarkdownMath(md: string): string {
  if (!md) return "";
  if (!QUICK_SKIP.test(md)) return md;
  try {
    return splitMath(md)
      .map((seg) => {
        if (seg.kind === "math") return mathToMarkdown(seg);
        if (seg.kind === "text") return seg.raw.replace(LITERAL_RE, "\\$");
        return seg.raw;
      })
      .join("");
  } catch {
    return md;
  }
}

/** O texto tem alguma fórmula reconhecível? */
export function hasMath(text: string | null | undefined): boolean {
  if (!text || !/[$\\]/.test(text)) return false;
  return splitMath(text).some((seg) => seg.kind === "math");
}

/**
 * Repara LaTeX inequivocamente corrompido de um texto importado (caracteres de controle vindos de
 * `\frac`, `\theta`, `\neq` em JSON com barra única). Não muda delimitadores, cifrões, código nem
 * escapes duplos; texto sem corrupção sai idêntico.
 */
export function repairImportedLatex(text: string): string {
  if (!text || !/[\f\x08\r\t\n]/.test(text)) return text;
  try {
    return splitMath(text)
      .map((seg) => {
        if (seg.kind === "code") return seg.raw;
        if (seg.kind === "text") return seg.raw.replace(LITERAL_RE, "$");
        const fixed = repairControlInMath(seg.rawTex, !seg.display);
        if (fixed === seg.rawTex) return seg.raw;
        const [open, close] =
          seg.delim === "\\(" ? ["\\(", "\\)"] : seg.delim === "\\[" ? ["\\[", "\\]"] : [seg.delim, seg.delim];
        return `${open}${fixed}${close}`;
      })
      .join("");
  } catch {
    return text;
  }
}

/** Aplica `repairImportedLatex` a todas as strings de um objeto (payload atlas-ai-v1). */
export function repairPayloadLatex<T>(value: T): T {
  if (typeof value === "string") return repairImportedLatex(value) as T;
  if (Array.isArray(value)) return value.map((v) => repairPayloadLatex(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = repairPayloadLatex(v);
    return out as T;
  }
  return value;
}

/**
 * JSON com LaTeX de barra única (`"\lim"`, `"\sqrt"`, `"\alpha"`) é inválido. Dobra só as
 * barras que formam escapes inválidos dentro de strings; escapes válidos ficam como estão
 * (os que viraram caracteres de controle são reparados depois, em `repairPayloadLatex`).
 */
export function repairJsonLatexEscapes(json: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (!inString) {
      if (c === '"') inString = true;
      out += c;
      continue;
    }
    if (c === "\\") {
      const n = json[i + 1];
      if (n === undefined) {
        out += "\\\\";
        continue;
      }
      if (n === "u") {
        if (/^[0-9a-fA-F]{4}$/.test(json.slice(i + 2, i + 6))) {
          out += json.slice(i, i + 6);
          i += 5;
        } else {
          out += "\\\\u"; // \underline, \upsilon, \uparrow
          i += 1;
        }
        continue;
      }
      if ('"\\/bfnrt'.includes(n)) {
        out += c + n;
        i += 1;
        continue;
      }
      out += "\\\\" + n; // \lim, \sqrt, \alpha, \sum, \int, \cdot, \Delta, \{ …
      i += 1;
      continue;
    }
    if (c === '"') inString = false;
    out += c;
  }
  return out;
}

/** `JSON.parse` tolerante a LaTeX com barra única; informa se precisou reparar. */
export function parseJsonWithLatex(text: string): { value: unknown; repaired: boolean } {
  try {
    return { value: JSON.parse(text), repaired: false };
  } catch (first) {
    const fixed = repairJsonLatexEscapes(text);
    if (fixed === text) throw first;
    return { value: JSON.parse(fixed), repaired: true };
  }
}
