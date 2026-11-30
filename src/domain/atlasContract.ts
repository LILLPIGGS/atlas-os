/** Contrato centralizado Atlas AI — usado por validação e geração de prompts. */

export const ATLAS_AI_FORMAT = "atlas-ai-v1";

export const MASTERY_VALUES = [
  "not_started",
  "studying",
  "needs_review",
  "understood",
  "mastered",
] as const;

export const EXERCISE_KINDS = [
  "multiple_choice",
  "discursive",
  "calculation",
  "true_false",
] as const;

export const ATLAS_AI_SYSTEM_PREAMBLE = `Você está produzindo material para o aplicativo acadêmico ATLAS (Personal Learning System).

Regras obrigatórias:
1. O Atlas apresenta o conteúdo visualmente ao estudante — NÃO escreva uma aula paralela no chat.
2. Sua resposta deve ser APENAS um único objeto JSON válido (sem markdown fences, sem texto antes/depois, sem introduções ou despedidas).
3. Use exatamente "format": "atlas-ai-v1" e "version": 1.
4. Preencha apenas campos suportados pelo esquema abaixo; aproveite todos os campos relevantes ao pedido.
5. Fórmulas em LaTeX dentro das strings Markdown: $inline$ e $$bloco$$. Escape barras invertidas corretamente no JSON (ex.: "\\\\frac{a}{b}").
6. Hierarquia acadêmica: Curso → Período/semestre (opcional) → Disciplina → Unidade → Conteúdo → materiais (notas, resumo, fórmulas, exemplos, exercícios, flashcards).
7. Conteúdo didático, detalhado, organizado e em português brasileiro.
8. Não invente IDs de entidades existentes a menos que o usuário forneça.
`;

export const ATLAS_AI_SCHEMA_DOC = `Esquema atlas-ai-v1 (campos omitíveis quando irrelevantes):

{
  "format": "atlas-ai-v1",          // obrigatório
  "version": 1,                     // obrigatório
  "source": "claude|chatgpt|other", // opcional
  "generatedAt": "ISO-8601",        // opcional
  "courses": [{                     // opcional — cria/reutiliza curso
    "name": "string",
    "description": "string?",
    "kind": "formal|independent|vestibular|free?",
    "semesters": [{ "name": "string", "startDate": "YYYY-MM-DD?", "endDate": "YYYY-MM-DD?" }],
    "subjects": [ /* mesma forma de subjects abaixo */ ]
  }],
  "subjects": [{
    "name": "string",               // obrigatório se presente
    "code": "string?",
    "professor": "string?",
    "syllabus": "string?",
    "color": "string?",
    "units": [{
      "name": "string",
      "description": "string?",
      "objectivesMd": "string?",
      "contents": [ /* contents aninhados */ ]
    }],
    "contents": [{
      "title": "string",
      "unitName": "string?",        // associa à unidade pelo nome
      "description": "string?",
      "difficulty": 1-5,
      "priority": 1-5,
      "mastery": "not_started|studying|needs_review|understood|mastered",
      "notesMd": "string?",
      "summaryMd": "string?",
      "formulasMd": "string?",
      "examplesMd": "string?",
      "prerequisites": ["string"]?
    }]
  }],
  "contents": [ /* conteúdos avulsos — mesmos campos */ ],
  "exercises": [{
    "title": "string",
    "stemMd": "string",
    "kind": "multiple_choice|discursive|calculation|true_false",
    "subjectName": "string?",
    "contentTitle": "string?",
    "options": [{ "id": "A?", "text": "string", "correct": true|false }],
    "answerMd": "string?",
    "solutionMd": "string?",
    "difficulty": 1-5,
    "tags": "string?"
  }],
  "flashcards": [{
    "frontMd": "string",
    "backMd": "string",
    "extraMd": "string?",
    "subjectName": "string?",
    "contentTitle": "string?",
    "tags": "string?"
  }],
  "tasks": [{ "title": "string", "description": "string?", "dueDate": "YYYY-MM-DD?", "priority": 1-5 }],
  "studyPlan": { "title": "string", "targetDate": "YYYY-MM-DD?", "notes": "string?", "contentTitles": ["string"] },
  "deckName": "string?"
}

Associações: prefira nomes (subjectName, contentTitle, unitName) em vez de IDs.`;

export type GenerationMode =
  | "full_course"
  | "full_subject"
  | "unit"
  | "content"
  | "full_study_pack"
  | "exercises_only"
  | "flashcards_only"
  | "summaries_only"
  | "formulas_only"
  | "complement_content";

export const GENERATION_MODES: {
  id: GenerationMode;
  title: string;
  description: string;
  instruction: string;
}[] = [
  {
    id: "full_course",
    title: "Curso completo",
    description: "Curso, períodos, disciplinas, unidades e conteúdos.",
    instruction:
      "Gere um curso completo com disciplinas, unidades e conteúdos ricos (resumo, anotações, fórmulas, exemplos). Inclua exercises e flashcards quando fizer sentido.",
  },
  {
    id: "full_subject",
    title: "Disciplina completa",
    description: "Uma disciplina com unidades e materiais.",
    instruction:
      "Gere UMA disciplina completa com units[] e contents[] detalhados, exercises e flashcards associados por contentTitle.",
  },
  {
    id: "unit",
    title: "Unidade",
    description: "Uma unidade temática com seus conteúdos.",
    instruction:
      "Gere uma unidade (units) com vários contents, formulasMd/examplesMd e exercises ligados.",
  },
  {
    id: "content",
    title: "Conteúdo",
    description: "Um único tópico de estudo.",
    instruction:
      "Gere um único content com notesMd, summaryMd, formulasMd e examplesMd completos.",
  },
  {
    id: "full_study_pack",
    title: "Pacote completo de estudos",
    description: "Explora todos os recursos do Atlas.",
    instruction:
      "Produza um pacote completo: subjects/units/contents (todos os campos de material), exercises com resolução, flashcards, tasks e studyPlan. Explore profundamente as funcionalidades.",
  },
  {
    id: "exercises_only",
    title: "Somente exercícios",
    description: "Não reescreva a teoria desnecessariamente.",
    instruction:
      "Retorne APENAS o array exercises (pode omitir subjects/contents). Cada item com stemMd, kind, options se objetiva, answerMd e solutionMd.",
  },
  {
    id: "flashcards_only",
    title: "Somente flashcards",
    description: "Cartões frente/verso.",
    instruction: "Retorne APENAS flashcards (frontMd, backMd, tags opcional) e deckName opcional.",
  },
  {
    id: "summaries_only",
    title: "Somente resumos",
    description: "Resumos estruturados.",
    instruction: "Retorne contents com title + summaryMd ricos. Evite exercises/flashcards.",
  },
  {
    id: "formulas_only",
    title: "Somente fórmulas",
    description: "Fórmulas com condições de uso.",
    instruction: "Retorne contents com title + formulasMd (e notesMd curto se útil). Sem exercises.",
  },
  {
    id: "complement_content",
    title: "Complementar conteúdo existente",
    description: "Enriquece um tópico já cadastrado.",
    instruction:
      "Complemente o conteúdo indicado: preencha notesMd/summaryMd/formulasMd/examplesMd e, se pedido, exercises/flashcards. Não invente outra disciplina.",
  },
];

export function buildAtlasPrompt(opts: {
  mode: GenerationMode;
  vars: Record<string, string>;
}): string {
  const mode = GENERATION_MODES.find((m) => m.id === opts.mode) ?? GENERATION_MODES[4];
  const v = opts.vars;
  const context = [
    v.curso && `Curso: ${v.curso}`,
    v.disciplina && `Disciplina: ${v.disciplina}`,
    v.unidade && `Unidade: ${v.unidade}`,
    v.titulo && `Conteúdo/título: ${v.titulo}`,
    v.nivel && `Nível: ${v.nivel}`,
    v.quantidade && `Quantidade sugerida: ${v.quantidade}`,
    v.assuntos && `Assuntos: ${v.assuntos}`,
    v.data_alvo && `Data-alvo: ${v.data_alvo}`,
    v.lista_conteudos && `Lista de conteúdos: ${v.lista_conteudos}`,
    v.material && `Material de referência:\n${v.material}`,
  ]
    .filter(Boolean)
    .join("\n");

  return `${ATLAS_AI_SYSTEM_PREAMBLE}

Modalidade: ${mode.title}
Instrução específica: ${mode.instruction}

Contexto do usuário:
${context || "(não informado — escolha um tema acadêmico coerente)"}

${ATLAS_AI_SCHEMA_DOC}

Lembrete final: responda SOMENTE com o JSON atlas-ai-v1. Zero texto fora do JSON.`;
}
