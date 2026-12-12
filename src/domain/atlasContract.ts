/** Contrato centralizado Atlas AI — usado por validação e geração de prompts. */

import {
  describeDestinationForPrompt,
  describePackMaterials,
  type AiDestination,
  type PackMaterial,
} from "./aiDestination";
import { describeMultiContentRequest, parseQuantity, type QuantityMode } from "./exerciseSelection";
import type { Content } from "@/types/models";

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
6. Hierarquia acadêmica: Curso → Período/semestre (opcional) → Disciplina → Unidade → Conteúdo → materiais.
7. Conteúdo didático, detalhado, organizado e em português brasileiro.
8. Quando o usuário fornecer IDs reais (courseId, subjectId, unitId, contentId), use-os nos campos correspondentes do JSON e NÃO invente outras entidades de destino.
9. Não altere o destino selecionado pelo usuário.
10. NUNCA invente IDs do banco de dados. Para ligar materiais entre si, use referências locais:
    dê a cada conteúdo um "ref" curto e único (ex.: "c-eletroneg") e ligue cada exercício,
    flashcard e mapa mental ao conteúdo que ele treina com "contentRef" (ou "contentRefs" se
    servir a mais de um). Essas referências valem só dentro deste JSON; o Atlas as converte.
`;

/** Orientação para modalidades que criam materiais de estudo (0.5.2.6). */
export const ATLAS_AI_RELATIONS_GUIDE = `Materiais relacionados (obrigatório quando houver mais de um tipo de material):
- Cada exercício, flashcard e mapa mental deve treinar um conteúdo específico deste pacote: aponte-o com "contentRef".
- Se o destino já for um conteúdo existente (contentId informado), não é preciso contentRef: tudo vai para ele.
- Se o pedido listar CONTEÚDOS SELECIONADOS com referências "sel-1", "sel-2"…, eles já existem no Atlas: use essas referências em contentRef/contentRefs e não os recrie.
- Quando um exercício ou flashcard treinar um trecho específico das anotações, inclua "anchor": { "section": "notes", "text": "<trecho exato das anotações>" }.
- Use "relations" para ligações entre conteúdos (ex.: pré-requisito) ou entre materiais: { "from": "c-a", "to": "c-b", "relation": "prerequisite" }.
  Tipos aceitos: related, prerequisite, practice, review, explains.
- Mapas mentais: { "ref": "m-1", "title": "...", "contentRef": "c-...", "branches": [{ "label": "...", "children": [...] }] } (até 5 níveis).
- Toda referência usada em contentRef/relations precisa existir neste JSON; referências repetidas fazem a importação ser recusada.`;

export const ATLAS_AI_SCHEMA_DOC = `Esquema atlas-ai-v1 (campos omitíveis quando irrelevantes):

{
  "format": "atlas-ai-v1",
  "version": 1,
  "source": "claude|chatgpt|other?",
  "generatedAt": "ISO-8601?",
  "destination": {                 // opcional — eco do destino Atlas (preferido na importação)
    "courseId": "string?",
    "subjectId": "string?",
    "unitId": "string?",
    "contentId": "string?",
    "courseName": "string?",
    "subjectName": "string?",
    "unitName": "string?",
    "contentTitle": "string?",
    "contents": [{ "ref": "sel-1", "title": "string" }]?   // conteúdos existentes selecionados (0.6.0)
  },
  "courses": [{ "name": "string", "description": "string?", "kind": "string?", "semesters": [...], "subjects": [...] }],
  "subjects": [{
    "name": "string",
    "subjectId": "string?",        // se atualizando/associando a existente
    "units": [{ "name": "string", "description": "string?", "objectivesMd": "string?", "contents": [...] }],
    "contents": [{
      "title": "string",
      "contentId": "string?",      // conteúdo existente a complementar
      "subjectId": "string?",
      "unitId": "string?",
      "unitName": "string?",
      "ref": "string?",            // referência local (só neste JSON), ex.: "c-eletroneg"
      "notesMd": "string?", "summaryMd": "string?", "formulasMd": "string?", "examplesMd": "string?",
      "difficulty": 1-5, "priority": 1-5, "mastery": "..."
    }]
  }],
  "contents": [ /* mesmos campos */ ],
  "exercises": [{ "ref": "string?", "contentRef": "string?", "contentRefs": ["string"]?, "anchor": { "section": "notes", "text": "string" }?,
                  "title": "string", "stemMd": "string", "kind": "...", "options": [{ "id": "A", "text": "...", "correct": true }]?,
                  "answerMd": "string?", "solutionMd": "string?", "subjectId": "string?", "contentId": "string?", "contentTitle": "string?", ... }],
  "flashcards": [{ "ref": "string?", "contentRef": "string?", "contentRefs": ["string"]?, "anchor": {...}?,
                   "frontMd": "string", "backMd": "string", "subjectId": "string?", "contentId": "string?", ... }],
  "mindMaps": [{ "ref": "string?", "contentRef": "string?", "title": "string", "root": "string?",
                 "branches": [{ "label": "string", "children": [ /* mesmos campos */ ] }] }],
  "relations": [{ "from": "ref", "to": "ref", "relation": "related|prerequisite|practice|review|explains", "anchor": {...}? }],
  "tasks": [...],
  "studyPlan": {...},
  "deckName": "string?"
}

Prioridade de associação: destino escolhido no Atlas > IDs reais informados pelo usuário > referências locais (ref/contentRef) > nomes.
IDs reais só podem vir do destino informado pelo usuário — nunca invente um. Pacotes antigos sem destination/ref continuam válidos.`;

export type GenerationMode =
  | "full_course"
  | "full_subject"
  | "unit"
  | "content"
  | "full_study_pack"
  | "notes_only"
  | "summaries_only"
  | "formulas_only"
  | "examples_only"
  | "exercises_only"
  | "flashcards_only"
  | "tasks_only"
  | "study_plan_only"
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
      "Gere um curso completo com disciplinas, unidades e conteúdos ricos. Inclua exercises e flashcards quando fizer sentido.",
  },
  {
    id: "full_subject",
    title: "Disciplina completa",
    description: "Uma disciplina com unidades e materiais.",
    instruction:
      "Gere UMA disciplina completa com units[] e contents[] detalhados (cada conteúdo com \"ref\"), mais exercises, flashcards e, se útil, mindMaps ligados a cada conteúdo por contentRef.",
  },
  {
    id: "unit",
    title: "Unidade completa",
    description: "Uma unidade temática com seus conteúdos.",
    instruction:
      "Gere uma unidade (units) com vários contents (cada um com \"ref\") e, para cada conteúdo, exercícios e flashcards ligados por contentRef; use relations para pré-requisitos entre conteúdos. Não crie disciplina nova se o destino já existir.",
  },
  {
    id: "content",
    title: "Conteúdo individual",
    description: "Um único tópico de estudo.",
    instruction:
      "Gere um único content com notesMd, summaryMd, formulasMd e examplesMd completos.",
  },
  {
    id: "full_study_pack",
    title: "Pacote completo de estudo",
    description: "Materiais escolhidos para um conteúdo existente.",
    instruction:
      "Produza materiais para o conteúdo de destino. Respeite a lista de materiais selecionados pelo usuário. Quando exercícios ou flashcards treinarem um trecho das anotações, use \"anchor\".",
  },
  {
    id: "notes_only",
    title: "Somente anotações",
    description: "Anotações detalhadas para um conteúdo.",
    instruction: "Retorne contents com title + notesMd ricos (contentId do destino se fornecido).",
  },
  {
    id: "summaries_only",
    title: "Somente resumos",
    description: "Resumos estruturados.",
    instruction: "Retorne contents com title + summaryMd. Evite exercises/flashcards.",
  },
  {
    id: "formulas_only",
    title: "Somente fórmulas",
    description: "Fórmulas com condições de uso.",
    instruction: "Retorne contents com title + formulasMd. Sem exercises.",
  },
  {
    id: "examples_only",
    title: "Somente exemplos resolvidos",
    description: "Exemplos comentados.",
    instruction: "Retorne contents com title + examplesMd detalhados.",
  },
  {
    id: "exercises_only",
    title: "Somente exercícios",
    description: "Não reescreva a teoria desnecessariamente.",
    instruction:
      "Retorne APENAS exercises com stemMd, kind, options se objetiva, answerMd, solutionMd e difficulty (1-5). Use subjectId/contentId do destino; se houver conteúdos selecionados (sel-N), ligue cada exercício a eles com contentRef/contentRefs.",
  },
  {
    id: "flashcards_only",
    title: "Somente flashcards",
    description: "Cartões frente/verso.",
    instruction: "Retorne APENAS flashcards e deckName opcional. Use subjectId/contentId do destino.",
  },
  {
    id: "tasks_only",
    title: "Atividades e tarefas",
    description: "Tarefas de planejamento.",
    instruction: "Retorne APENAS tasks vinculadas ao destino acadêmico.",
  },
  {
    id: "study_plan_only",
    title: "Plano de estudos",
    description: "Plano com conteúdos sugeridos.",
    instruction: "Retorne studyPlan (e contentTitles se útil). Não recriie a estrutura acadêmica.",
  },
  {
    id: "complement_content",
    title: "Complementação de material existente",
    description: "Enriquece um tópico já cadastrado.",
    instruction:
      "Complemente o conteúdo indicado via contentId. Não invente outra disciplina.",
  },
];

/** Modalidades em que a IA cria materiais que devem ficar ligados aos conteúdos. */
export const MODES_WITH_RELATED_MATERIALS = new Set<GenerationMode>([
  "full_course",
  "full_subject",
  "unit",
  "content",
  "full_study_pack",
  "exercises_only",
  "flashcards_only",
  "complement_content",
]);

export function buildAtlasPrompt(opts: {
  mode: GenerationMode;
  vars: Record<string, string>;
  destination?: AiDestination;
  packMaterials?: PackMaterial[];
  /** 0.6.0: exercícios a partir de um ou vários conteúdos existentes (destination.contents). */
  selection?: { scope: Content[]; quantityMode: QuantityMode };
}): string {
  const mode = GENERATION_MODES.find((m) => m.id === opts.mode) ?? GENERATION_MODES[4];
  const v = opts.vars;
  const selected = !opts.destination?.contentId ? opts.destination?.contents ?? [] : [];
  const multiBlock =
    opts.selection && selected.length && (opts.mode === "exercises_only" || opts.mode === "flashcards_only")
      ? `\n${describeMultiContentRequest({
          refs: selected,
          scope: opts.selection.scope,
          quantity: parseQuantity(v.quantidade),
          quantityMode: opts.selection.quantityMode,
          difficulty: v.nivel,
          material: opts.mode === "exercises_only" ? "exercises" : "flashcards",
        })}\n`
      : "";
  const context = [
    v.nivel && `Nível: ${v.nivel}`,
    v.quantidade && !multiBlock && `Quantidade sugerida: ${v.quantidade}`,
    v.assuntos && `Assuntos / tema: ${v.assuntos}`,
    v.data_alvo && `Data-alvo: ${v.data_alvo}`,
    v.lista_conteudos && `Lista de conteúdos: ${v.lista_conteudos}`,
    v.material && `Instruções personalizadas / material de referência:\n${v.material}`,
  ]
    .filter(Boolean)
    .join("\n");

  const relationsBlock = MODES_WITH_RELATED_MATERIALS.has(mode.id)
    ? `\n${ATLAS_AI_RELATIONS_GUIDE}\n`
    : "";

  const destBlock = opts.destination
    ? `\n${describeDestinationForPrompt(opts.destination, opts.mode)}\n`
    : "";

  const packBlock =
    opts.mode === "full_study_pack" && opts.packMaterials
      ? `\n${describePackMaterials(opts.packMaterials)}\n`
      : "";

  const destJsonHint = opts.destination
    ? `
Inclua no JSON um objeto "destination" espelhando:
${JSON.stringify(
  {
    courseId: opts.destination.courseId,
    subjectId: opts.destination.subjectId,
    unitId: opts.destination.unitId,
    contentId: opts.destination.contentId,
    courseName: opts.destination.courseName,
    subjectName: opts.destination.subjectName,
    unitName: opts.destination.unitName,
    contentTitle: opts.destination.contentTitle,
    contents: selected.length ? selected.map((c) => ({ ref: c.ref, title: c.title })) : undefined,
  },
  null,
  2,
)}
`
    : "";

  return `${ATLAS_AI_SYSTEM_PREAMBLE}

Modalidade: ${mode.title}
Instrução específica: ${mode.instruction}
${destBlock}${multiBlock}${packBlock}${relationsBlock}
Contexto adicional do usuário:
${context || "(não informado)"}
${destJsonHint}
${ATLAS_AI_SCHEMA_DOC}

Lembrete final: responda SOMENTE com o JSON atlas-ai-v1. Zero texto fora do JSON.`;
}
