/** Conversation Engine — intenções, follow-ups e respostas sociais (IATLAS 0.5.1). */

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

export function classifyIntent(
  raw: string,
  opts?: { knownSubjectNames?: string[] },
): ConversationIntent {
  const q = normalizeQuery(raw);
  const subjectHint = extractSubjectHint(raw, opts?.knownSubjectNames ?? []);

  if (/^(ola|olá|oi|hey|eai|e ai|bom dia|boa tarde|boa noite)\b/.test(q) || q === "ola" || q === "olá" || q === "oi") {
    return { kind: "greeting", social: true, needsRetrieval: false };
  }
  if (/^(tchau|ate logo|até logo|flw|falou)\b/.test(q)) {
    return { kind: "farewell", social: true, needsRetrieval: false };
  }
  if (/^(obrigad[oa]|valeu|thanks|brigad[oa])\b/.test(q)) {
    return { kind: "thanks", social: true, needsRetrieval: false };
  }
  if (
    /o que voce (consegue|pode)|o que você (consegue|pode)|quem e voce|quem é você|suas capacidades|o que voce faz|o que você faz|suas limitacoes|suas limitações/.test(
      q,
    )
  ) {
    return { kind: "meta", social: false, needsRetrieval: true };
  }
  if (
    /versao|versão|changelog|novidades|o que mudou|o que foi adicionado|proxima atualizacao|próxima atualização|roadmap|0\.5\.\d/.test(
      q,
    )
  ) {
    return { kind: "version_info", social: false, needsRetrieval: true };
  }
  if (
    /como (eu )?testo|como validar|como verificar se|roteiro de teste|processamento de pdfs foi corrigido|como confirmo/.test(
      q,
    )
  ) {
    return { kind: "validation_help", social: false, needsRetrieval: true };
  }
  if (
    /como (funciona|uso|adicionar|adiciono|organizar|organizo|encontrar|encontrou|utilizo)|onde (fico|fica|encontro|acho)|central de duvidas|central de dúvidas|ajuda do atlas|configuracoes|configurações/.test(
      q,
    )
  ) {
    return { kind: "system_help", social: false, needsRetrieval: true };
  }

  // Follow-ups
  const ordinalMatch = q.match(/\b(primeiro|segunda?|terceir[oa]|quart[oa]|quint[oa]|1[oº]?|2[oº]?|3[oº]?|4[oº]?|5[oº]?)\b/);
  if (
    /^(e )?(agora )?(resume|resuma|explica|explique|detalha)/.test(q) ||
    /^(explica|explique) melhor/.test(q) ||
    /resume (a|o) (resposta|anterior)/.test(q) ||
    /em tres topicos|em três tópicos|em 3 topicos/.test(q) ||
    /quais (sao|são) as formulas|e as formulas|e as fórmulas/.test(q) ||
    /de qual pagina|de qual página/.test(q) ||
    /o (primeiro|segundo|terceiro)|a (primeira|segunda|terceira)/.test(q) ||
    (/^(e )\w+/.test(q) && ordinalMatch)
  ) {
    let ordinal: number | undefined;
    if (/primeiro|1[oº]?|primeira/.test(q)) ordinal = 1;
    else if (/segundo|2[oº]?|segunda/.test(q)) ordinal = 2;
    else if (/terceir|3[oº]?/.test(q)) ordinal = 3;
    else if (/quart|4[oº]?/.test(q)) ordinal = 4;
    else if (/quint|5[oº]?/.test(q)) ordinal = 5;
    let reformat: ConversationIntent["reformat"];
    if (/explica melhor|explique melhor|detalha/.test(q)) reformat = "explain_more";
    else if (/tres topicos|três tópicos|3 topicos|lista/.test(q)) reformat = "bullets";
    else if (/resume|resuma|mais curto/.test(q)) reformat = "shorter";
    return {
      kind: "follow_up",
      social: false,
      needsRetrieval: true,
      ordinal,
      reformat,
      subjectHint,
    };
  }

  if (/formula|fórmula/.test(q)) {
    return { kind: "list_formulas", social: false, needsRetrieval: true, subjectHint };
  }
  if (/resum|anota/.test(q) && /resum|principais|pontos/.test(q)) {
    return { kind: "summarize_notes", social: false, needsRetrieval: true, subjectHint };
  }
  if (/pdf|documento|apostila|pagina|página/.test(q)) {
    return { kind: "search_documents", social: false, needsRetrieval: true, subjectHint };
  }
  if (/explic|como funciona|o que e |o que é /.test(q)) {
    return { kind: "explain", social: false, needsRetrieval: true, subjectHint };
  }
  if (/unidade/.test(q)) {
    return { kind: "list_units", social: false, needsRetrieval: true, subjectHint };
  }
  if (
    /estudando|em estudo|em andamento|cursando|materias atuais|matérias atuais|disciplinas atuais|o que tenho para estudar|conteudos em andamento|conteúdos em andamento/.test(
      q,
    )
  ) {
    return { kind: "list_studying", social: false, needsRetrieval: true, subjectHint };
  }
  if (/disciplina|materia|matéria/.test(q)) {
    return { kind: "list_subjects", social: false, needsRetrieval: true, subjectHint };
  }
  if (/conteudo|conteúdo|aula/.test(q)) {
    return { kind: "list_contents", social: false, needsRetrieval: true, subjectHint };
  }
  if (/anota|resumo|conceito/.test(q)) {
    return { kind: "search_notes", social: false, needsRetrieval: true, subjectHint };
  }
  if (q.length < 3) {
    return { kind: "ambiguous", social: false, needsRetrieval: false };
  }
  return { kind: "academic_general", social: false, needsRetrieval: true, subjectHint };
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
