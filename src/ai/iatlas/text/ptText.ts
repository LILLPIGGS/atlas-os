/**
 * Processamento de texto em português para a IATLAS (0.5.2.5).
 *
 * - `fold`: minúsculas sem acentos ("Moléculas" → "moleculas").
 * - `stemPt`: radical leve (plural + sufixos derivacionais comuns), para que "molécula",
 *   "moléculas" e "molecular" se encontrem, e "eletronegatividade"/"eletronegativo" também.
 * - Palavras vazias e palavras de instrução ("explique", "um pouco", "sobre") nunca contam como
 *   assunto da pergunta — elas faziam anotações de Português aparecerem em perguntas de Química.
 */

export function fold(text: string): string {
  return (text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Palavras gramaticais (artigos, preposições, pronomes, verbos auxiliares). */
const STOPWORDS = new Set(
  `a o as os um uma uns umas de da do das dos em na no nas nos num numa por pela pelo pelas pelos para pra pro
  com sem sob sobre entre ate apos ante contra desde e ou nem mas porem contudo todavia entao logo pois que se
  como quando onde qual quais quem cujo cuja quanto quanta quantos quantas porque porque por que ja ainda tambem
  so apenas mais menos muito muita muitos muitas pouco pouca poucos poucas bem mal tao tanto tanta isso isto
  aquilo esse essa esses essas este esta estes estas aquele aquela aqueles aquelas ele ela eles elas eu tu voce
  voces vc nos vos me mim te ti lhe lhes meu minha meus minhas teu tua seu sua seus suas nosso nossa dele dela
  deles delas disso disto daquilo nisso nisto desse dessa deste desta naquele naquela ser sao era eram foi foram
  sera seria seriam sendo sido estar esta estao estava estavam estou ter tem tenho tinha tinham ha havia haver
  fazer faz feito pode podem poderia poderiam posso deve devem devo vai vao vou sim nao la ai aqui ali agora hoje
  ontem amanha sempre nunca algo alguem algum alguma alguns algumas nada nenhum nenhuma todo toda todos todas tudo
  outro outra outros outras mesmo mesma mesmos mesmas cada qualquer certo certa coisa coisas tipo etc ok okay
  oi ola obrigado obrigada valeu tchau favor dois duas tres quatro cinco seis sete oito nove dez`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Palavras que descrevem o PEDIDO, não o assunto ("explique um pouco sobre X").
 * Ficam fora dos termos de busca; a intenção é detectada separadamente.
 */
const REQUEST_WORDS = new Set(
  `explique explica explicar explicacao explicacoes explicando fale fala falar falando diga dizer diz conte contar
  mostre mostra mostrar quero queria gostaria preciso precisava saber entender entendo entendi compreender
  ajude ajuda ajudar resumo resumos resuma resume resumir resumidamente resumida sintetize definicao defina definir
  define conceito conceitos significa significado significam exemplo exemplos exemplifique exemplificar
  diferenca diferencas diferente diferencie diferenciar compare comparar comparacao relacao relaciona relacionar
  relacionam relacionado detalhe detalhes detalhar detalhadamente detalhada aprofunde aprofundar aprofundamento
  melhor simples simplesmente rapido rapidamente breve brevemente assunto assuntos
  tema temas topico topicos materia conteudo conteudos aula aulas anotacao anotacoes nota notas pergunta
  resposta duvida duvidas principal principais importante importantes dizer sobre respeito acerca
  continue continua continuar elabore elaborar novamente outra vez vezes forma maneira jeito modo passo passos
  algum alguma isso disso busque busquem procure procurem encontre encontrem localize localizem pesquise
  pesquisem pdf pdfs`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * ATL-053 — pedidos de busca do tipo "Busque no meu PDF a frase sobre X" / "o trecho que fala de X".
 * Quando o que vem antes do marcador ("sobre", "a respeito de", "que fala de"…) cita uma fonte
 * (PDF, documento, apostila…) ou um verbo de busca, só o que vem depois é o assunto. Fora desse padrão,
 * "frase", "trecho" e "parte" continuam sendo assunto ("o que é frase nominal").
 */
const SOURCE_OR_SEARCH = new Set(
  `pdf pdfs documento documentos arquivo arquivos apostila apostilas livro livros material materiais biblioteca
  slide slides anotacao anotacoes busque busquem buscar procure procurem procurar encontre encontrem encontrar
  ache achar localize localizar pesquise pesquisar mostre diz dizem`
    .split(/\s+/)
    .filter(Boolean),
);
const TOPIC_VERBS = new Set([
  "fala",
  "falam",
  "trata",
  "tratam",
  "menciona",
  "mencionam",
  "aborda",
  "abordam",
  "explica",
  "explicam",
]);
const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "sobre", "a", "ao"]);

/** Índice da primeira palavra do assunto num pedido de busca com localizador; 0 se não houver. */
function locatorSubjectStart(folded: string[]): number {
  for (let i = 1; i < folded.length - 1; i++) {
    const w = folded[i];
    let start = -1;
    if (w === "sobre" || w === "acerca") start = i + 1;
    else if (w === "respeito" && folded[i - 1] === "a") start = i + 1;
    else if (TOPIC_VERBS.has(w) && folded[i - 1] === "que") start = i + 1;
    if (start < 0) continue;
    if (!folded.slice(0, i).some((x) => SOURCE_OR_SEARCH.has(x))) return 0;
    while (start < folded.length - 1 && CONNECTORS.has(folded[start])) start++;
    return start;
  }
  return 0;
}

export function isStopword(foldedWord: string): boolean {
  return STOPWORDS.has(foldedWord);
}

export function isRequestWord(foldedWord: string): boolean {
  return REQUEST_WORDS.has(foldedWord);
}

/** Divide texto em palavras (já sem acento). Mantém números e letras de qualquer alfabeto. */
export function words(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const SUFFIXES: [string, number][] = [
  // [sufixo, tamanho mínimo do radical restante]
  ["amente", 4],
  ["mente", 4],
  ["izacao", 4],
  ["idade", 4],
  ["acao", 4],
  ["icao", 4],
  ["ismo", 4],
  ["ista", 4],
  ["ivel", 4],
  ["avel", 4],
  ["ador", 4],
  ["ante", 5],
  ["ente", 5],
  ["ico", 4],
  ["ica", 4],
  ["ivo", 4],
  ["iva", 4],
  ["ada", 5],
  ["ado", 5],
  ["ida", 5],
  ["ido", 5],
  ["ia", 5],
  ["ar", 5],
];

/** Radical leve para português (sem dicionário). Entrada: palavra sem acento, minúscula. */
export function stemPt(word: string): string {
  let w = word;
  if (w.length <= 3 || /^\d/.test(w)) return w;
  // Plural
  if (w.endsWith("oes") || w.endsWith("aes")) w = `${w.slice(0, -3)}ao`;
  else if (w.endsWith("ais") && w.length > 4) w = `${w.slice(0, -3)}al`;
  else if (w.endsWith("eis") && w.length > 4) w = `${w.slice(0, -3)}el`;
  else if (w.endsWith("ois") && w.length > 4) w = `${w.slice(0, -3)}ol`;
  else if (w.endsWith("ens") && w.length > 4) w = `${w.slice(0, -3)}em`;
  else if (/(r|z|s)es$/.test(w) && w.length > 5) w = w.slice(0, -2);
  else if (w.endsWith("s") && w.length > 4 && !w.endsWith("ss")) w = w.slice(0, -1);
  // Um sufixo derivacional
  for (const [suf, min] of SUFFIXES) {
    if (w.endsWith(suf) && w.length - suf.length >= min) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  // "eletronegativ(idade)" → "eletronegat"; "eletronegativ(o)" → "eletronegat"
  if (w.endsWith("iv") && w.length > 6) w = w.slice(0, -2);
  // Vogal temática final
  if (/[aeo]$/.test(w) && w.length > 4) w = w.slice(0, -1);
  return w;
}

/** Radicais de todas as palavras úteis de um texto (inclui palavras de instrução). */
export function contentStems(text: string): string[] {
  const out: string[] = [];
  for (const w of words(text)) {
    if (w.length < 2 || STOPWORDS.has(w)) continue;
    out.push(stemPt(w));
  }
  return out;
}

export type QueryTerm = {
  /** Radical usado na busca. */
  stem: string;
  /** Palavra como o usuário escreveu (com acento). */
  surface: string;
  /** Posição na pergunta (ordem). */
  position: number;
};

/** Termos de assunto de uma pergunta: sem palavras vazias nem palavras de instrução. */
export function topicTerms(query: string): QueryTerm[] {
  const raw = (query || "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const subjectStart = locatorSubjectStart(raw.map(fold));
  const out: QueryTerm[] = [];
  const seen = new Set<string>();
  raw.forEach((surface, position) => {
    if (position < subjectStart) return;
    const f = fold(surface);
    if (f.length < 3 && !/^\d+$/.test(f)) return;
    if (STOPWORDS.has(f) || REQUEST_WORDS.has(f)) return;
    const stem = stemPt(f);
    if (seen.has(stem)) return;
    seen.add(stem);
    out.push({ stem, surface, position });
  });
  return out;
}

/**
 * Dois radicais se referem à mesma palavra: iguais, ou o do texto é o da pergunta com no máximo
 * 3 letras a mais ("polarizav" ~ "polariz"). Nunca o contrário: "elétrons" (eletron) não pode
 * casar com "eletronegatividade" (eletronegat).
 */
export function stemMatches(queryStem: string, textStem: string): boolean {
  if (queryStem === textStem) return true;
  return (
    queryStem.length >= 6 &&
    textStem.length - queryStem.length <= 3 &&
    textStem.startsWith(queryStem)
  );
}

// ---------------------------------------------------------------------------------------------
// Frases
// ---------------------------------------------------------------------------------------------

const ABBREVIATIONS = /\b(?:ex|sr|sra|dr|dra|prof|profa|p|pp|fig|cap|vol|n|num|obs|aprox|etc|cf|eq|max|min|pag)\.$/i;

/**
 * Divide um parágrafo em frases sem quebrar fórmulas `$…$`, números decimais ("1,5" / "2.5")
 * nem abreviações comuns ("ex.", "p.").
 */
export function splitSentences(paragraph: string): string[] {
  const text = paragraph.trim();
  if (!text) return [];
  const math: string[] = [];
  const protectedText = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, (m) => {
    math.push(m);
    return `\u0001${math.length - 1}\u0002`;
  });
  const pieces: string[] = [];
  let current = "";
  const tokens = protectedText.split(/(\s+)/);
  for (let i = 0; i < tokens.length; i++) {
    current += tokens[i];
    const tok = tokens[i];
    if (/\s+/.test(tok) || !tok) continue;
    if (/[.!?…]["”')\]]*$/.test(tok) && !ABBREVIATIONS.test(tok)) {
      const next = tokens.slice(i + 1).find((t) => t.trim());
      if (!next || /^[\p{Lu}\d"“(\u0001¿¡-]/u.test(next)) {
        pieces.push(current.trim());
        current = "";
      }
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces.map((p) => p.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => math[Number(i)]));
}
