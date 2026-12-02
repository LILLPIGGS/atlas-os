/** Conversation Engine — intenções, follow-ups e respostas sociais (IATLAS 0.5.2.5). */

export type IntentKind =
  | "greeting"
  | "farewell"
  | "thanks"
  | "meta"
  | "system_help"
  | "version_info"
  | "validation_help"
  | "list_subjects"
  | "list_studying"
  | "list_units"
  | "list_contents"
  | "list_formulas"
  | "summarize_notes"
  | "explain"
  | "search_notes"
  | "search_documents"
  | "follow_up"
  | "define"
  | "example"
  | "compare"
  | "deepen"
  | "ambiguous"
  | "out_of_scope"
  | "academic_general";

export type ConversationIntent = {
  kind: IntentKind;
  /** Disciplina mencionada pelo nome (texto livre). */
  subjectHint?: string;
  /** Referência ordinal em follow-up (1-based). */
  ordinal?: number;
  /** Pedido de reformatação. */
  reformat?: "shorter" | "bullets" | "explain_more";
  social: boolean;
  needsRetrieval: boolean;
  /** Profundidade pedida: pergunta simples → resposta simples. */
  depth?: "brief" | "normal" | "detailed";
  /** O usuário pediu explicitamente fórmula/cálculo. */
  wantsFormula?: boolean;
};

const STOP = new Set([
  "quais",
  "qual",
  "que",
  "o",
  "a",
  "os",
  "as",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "em",
  "no",
  "na",
  "me",
  "meu",
  "minha",
  "meus",
  "minhas",
  "eu",
  "estou",
  "esta",
  "este",
  "essa",
  "esse",
  "para",
  "com",
  "por",
  "uma",
  "um",
  "sobre",
  "hoje",
]);

export function normalizeQuery(q: string): string {
  return q
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function extractSubjectHint(q: string, knownNames: string[]): string | undefined {
  const nq = normalizeQuery(q);
  let best: string | undefined;
  let bestLen = 0;
  for (const name of knownNames) {
    const nn = normalizeQuery(name);
    if (nn.length >= 3 && nq.includes(nn) && nn.length > bestLen) {
      best = name;
      bestLen = nn.length;
    }
  }
  return best;
}

const GREETING_RE =
  /^(ola|oi|oie|hey|hello|eai|e ai|bom dia|boa tarde|boa noite|saudacoes|tudo bem|tudo bom)\b[\s,!.?]*/;
const ATLAS_VOCAB =
  /\b(atlas|iatlas|app|aplicativo|programa|biblioteca|pdfs?|backup|widget|widgets|flashcards?|tela|botao|menu|importar|exportar|configurac\w*|preferencias|lixeira|painel|dashboard|cronograma|central|atualizac\w*|instalador|chat|conversas?|cadastr\w*|sidebar|barra lateral|modo escuro|tema do app)\b/;

/** Profundidade pedida pelo usuário ("um pouco" ≠ "em detalhes"). */
function detectDepth(q: string): NonNullable<ConversationIntent["depth"]> {
  if (
    /\b(detalhad\w*|em detalhes?|aprofund\w*|explica(r)? melhor|explique melhor|mais detalhes|a fundo|completo|completa|passo a passo|tudo sobre|fala mais|me fala mais|elabor\w*)\b/.test(
      q,
    )
  )
    return "detailed";
  if (
    /\b(resumidamente|resumo|resuma|rapidamente|em poucas palavras|curto|curta|breve|brevemente|so a definicao|uma frase|sucinto|sucinta)\b/.test(
      q,
    ) ||
    /^(o )?que (e|sao|significa)\b/.test(q)
  )
    return "brief";
  return "normal";
}

/**
 * Classificação de intenção (0.5.2.5). Ordem: social puro → sistema/versão (só com vocabulário do
 * Atlas) → listagens explícitas → pedidos acadêmicos (comparar, exemplo, aprofundar, resumir,
 * definir, explicar). Diferente da versão anterior, "Explique X" não é tratado como follow-up e
 * "como funciona a ligação iônica" não vai para a ajuda do aplicativo.
 */
export function classifyIntent(
  raw: string,
  opts?: { knownSubjectNames?: string[] },
): ConversationIntent {
  const full = normalizeQuery(raw).replace(/\s+/g, " ");
  const subjectHint = extractSubjectHint(raw, opts?.knownSubjectNames ?? []);

  // Cumprimento puro; se houver pergunta depois ("Oi, o que é X?"), classifica o resto.
  const greet = full.match(GREETING_RE);
  const q = greet ? full.slice(greet[0].length).trim() : full;
  if (greet && q.replace(/[^a-z0-9]/g, "").length < 3) {
    return { kind: "greeting", social: true, needsRetrieval: false, depth: "brief" };
  }
  if (/^(tchau|ate logo|ate mais|flw|falou|adeus)\b/.test(q)) {
    return { kind: "farewell", social: true, needsRetrieval: false, depth: "brief" };
  }
  if (/^(muito )?(obrigad[oa]|valeu|thanks|brigad[oa]|agradeco)\b/.test(q) && q.split(" ").length <= 6) {
    return { kind: "thanks", social: true, needsRetrieval: false, depth: "brief" };
  }

  const depth = detectDepth(q);
  const base = { social: false, needsRetrieval: true, subjectHint, depth } as const;

  if (
    /o que (voce|vc) (consegue|pode|sabe)|quem (e|eh) (voce|vc)|suas (capacidades|funcoes|limitacoes)|o que (voce|vc) faz|como (voce|vc) funciona|voce (usa|e) (uma )?(ia|internet|chatgpt|gpt|claude)|quais sao suas limitacoes/.test(
      q,
    )
  ) {
    return { kind: "meta", ...base };
  }
  if (
    /\b(versao|changelog|novidades|o que mudou|o que foi adicionado|proxima atualizacao|roadmap)\b|\b0\.5\.\d/.test(q) &&
    !/\bversao (de|da|do) (um|uma|o|a)\b/.test(q)
  ) {
    return { kind: "version_info", ...base };
  }
  if (
    /como (eu )?(testo|testar|valido|validar|verifico|confirmo)|roteiro de teste|processamento de pdfs? foi corrigido/.test(q) &&
    ATLAS_VOCAB.test(q)
  ) {
    return { kind: "validation_help", ...base };
  }
  if (
    (/como (funciona|uso|usar|adiciono|adicionar|organizo|organizar|encontro|encontrar|utilizo|importo|importar|exporto|exportar|apago|excluo|restauro|crio|criar|faco|configuro)|onde (fica|encontro|acho|vejo)|da pra|e possivel/.test(
      q,
    ) &&
      ATLAS_VOCAB.test(q)) ||
    /central de duvidas|ajuda do atlas/.test(q)
  ) {
    return { kind: "system_help", ...base };
  }

  // Follow-up ordinal sobre uma lista da resposta anterior ("resuma o segundo").
  const ordinalWord = q.match(/\b(?:o|a) (primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa])\b/);
  if (ordinalWord && /^(e )?(agora )?(resum|explic|detalh|abr|mostr|fal|e |o |a )/.test(q)) {
    const w = ordinalWord[1];
    const ordinal = w.startsWith("primeir")
      ? 1
      : w.startsWith("segund")
        ? 2
        : w.startsWith("terceir")
          ? 3
          : w.startsWith("quart")
            ? 4
            : 5;
    let reformat: ConversationIntent["reformat"];
    if (/explica melhor|explique melhor|detalh/.test(q)) reformat = "explain_more";
    else if (/topicos|lista/.test(q)) reformat = "bullets";
    else if (/resum|mais curto/.test(q)) reformat = "shorter";
    return { kind: "follow_up", ...base, ordinal, reformat };
  }

  // Listagens explícitas do acervo.
  const listVerb = /\b(quais|liste|listar|lista|mostre|mostrar|mostra|quantas|quantos)\b/;
  if (
    /(estou estudando|em estudo|em andamento|cursando|materias atuais|disciplinas atuais|o que tenho para estudar|conteudos em andamento)/.test(
      q,
    )
  ) {
    return { kind: "list_studying", ...base };
  }
  if (/\bunidades\b/.test(q) && (listVerb.test(q) || /^unidades\b/.test(q) || /\b(existem|tem|ha)\b/.test(q))) {
    return { kind: "list_units", ...base };
  }
  if (
    /\b(disciplinas|materias)\b/.test(q) &&
    (listVerb.test(q) || /\b(minhas|meus|tenho|cadastrad\w*)\b/.test(q))
  ) {
    return { kind: "list_subjects", ...base };
  }
  if (/\b(conteudos|aulas)\b/.test(q) && (listVerb.test(q) || /\b(tenho|cadastrad\w*)\b/.test(q))) {
    return { kind: "list_contents", ...base };
  }
  if (/\bformulas\b/.test(q) && (listVerb.test(q) || /\b(minhas|tenho|cadastrad\w*|anotad\w*)\b/.test(q))) {
    return { kind: "list_formulas", ...base };
  }
  if (
    /\b(pdfs?|documentos?|apostilas?|livros?)\b/.test(q) &&
    /\b(pagina|no pdf|na apostila|no documento|nos documentos|nos pdfs|no livro|nas apostilas)\b/.test(q)
  ) {
    return { kind: "search_documents", ...base };
  }

  // Pedidos acadêmicos.
  const wantsFormula = /\bformula\b|\bequacao\b|\bcomo (se )?calcul/.test(q);
  if (
    /\bdiferenc\w* entre\b|\bcompar\w*|\bversus\b|\bvs\.?\s|\brelac\w* entre\b|\brelac\w* (disso|dele|dela|desse|dessa|deste|desta|com)\b|\bqual a relac|\btem a ver\b|\bdiferencia\w*|\bse relacion\w*|\bem que (se )?difer/.test(
      q,
    )
  ) {
    return { kind: "compare", ...base, wantsFormula };
  }
  if (/\b(exemplo|exemplos|exemplifi\w*|caso pratico|aplicac\w* pratica|na pratica)\b/.test(q)) {
    return { kind: "example", ...base, wantsFormula };
  }
  if (
    /^(e )?(me )?(explica|explique|fala|detalha|aprofunda|elabora)( (isso|melhor|mais))*[\s?!.]*$/.test(q) ||
    /\b(explica(r)? melhor|explique melhor|mais detalhes|aprofund\w*|nao entendi|como assim|pode elaborar|fala mais|me fala mais|continua|continue)\b/.test(
      q,
    )
  ) {
    return { kind: "deepen", ...base, depth: "detailed", wantsFormula };
  }
  if (/\b(resum\w*|sintetiz\w*|principais pontos|pontos principais|em topicos)\b/.test(q)) {
    return {
      kind: "summarize_notes",
      ...base,
      depth: depth === "detailed" ? "detailed" : "brief",
      wantsFormula,
    };
  }
  if (
    /^(e )?(o )?que (e|eh|sao|significa)\b|\bo que (e|eh|sao)\b|\bo que significa\b|\bsignificado de\b|\bdefin\w*|\bconceito de\b|\bquem (foi|e)\b/.test(
      q,
    )
  ) {
    return { kind: "define", ...base, wantsFormula };
  }
  if (
    /\bexplic\w*|\bcomo funciona\b|\bpor ?que\b|\bcomo (ocorre|acontece|se forma|se calcula|calcular|resolver|resolvo|determinar)\b|\bfale sobre\b|\bfala sobre\b|\bme fala\b/.test(
      q,
    )
  ) {
    return { kind: "explain", ...base, wantsFormula };
  }
  if (/\b(disciplina|materia)\b/.test(q) && listVerb.test(q)) {
    return { kind: "list_subjects", ...base };
  }
  if (q.replace(/[^a-z0-9]/g, "").length < 3) {
    return { kind: "ambiguous", social: false, needsRetrieval: false, depth: "brief" };
  }
  return { kind: "academic_general", ...base, wantsFormula };
}

export function socialReply(kind: IntentKind): string {
  switch (kind) {
    case "greeting":
      return "Olá! Como posso ajudar com seus estudos hoje? Posso consultar suas disciplinas, conteúdos, anotações ou documentos processados.";
    case "farewell":
      return "Até logo! Quando quiser revisar algum conteúdo, é só chamar.";
    case "thanks":
      return "Por nada! Se precisar de mais alguma coisa nos seus materiais, estou por aqui.";
    case "meta":
      return [
        "Sou o **IATLAS**, assistente acadêmico do ATLAS.",
        "",
        "Consigo, com base no seu acervo local e no conhecimento do próprio Atlas:",
        "- Listar cursos, disciplinas, unidades e conteúdos",
        "- Separar o que está cadastrado do que está em estudo",
        "- Localizar e resumir anotações/fórmulas",
        "- Consultar PDFs **já processados** na Biblioteca (com página)",
        "- Explicar funcionalidades, novidades e como testar recursos",
        "",
        "Não busco na internet e não invento matéria que não esteja nos seus materiais. GPT e Claude são assistentes separados.",
      ].join("\n");
    case "ambiguous":
      return "Pode detalhar um pouco? Por exemplo: uma disciplina, um conteúdo ou o que você quer revisar.";
    default:
      return "Como posso ajudar com seus estudos?";
  }
}

/** Extrai itens listados na última resposta do assistente (para follow-ups). */
export function parseListedItems(assistantText: string): string[] {
  const items: string[] = [];
  for (const line of assistantText.split("\n")) {
    const m = line.match(/^\s*(?:[-*]|\d+[.)])\s+\*?\*?(.+?)\*?\*?\s*$/);
    if (m) {
      const title = m[1].replace(/\*\*/g, "").replace(/\.$/, "").trim();
      if (title && !/^fontes/i.test(title)) items.push(title);
    }
  }
  return items;
}

export function meaningfulTokens(query: string): string[] {
  return normalizeQuery(query)
    .split(/[^a-z0-9à-ú]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !STOP.has(t));
}
