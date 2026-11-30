export const PROMPT_TEMPLATES = [
  {
    id: "explain",
    title: "Explicação de conteúdo",
    description: "Peça uma explicação clara com exemplos e fórmulas.",
    body: `Você é um professor auxiliar. Explique o conteúdo abaixo de forma clara, em português brasileiro, com exemplos resolvidos e fórmulas em LaTeX.

Conteúdo: {{titulo}}
Disciplina: {{disciplina}}
Nível: {{nivel}}

Ao final, retorne também um bloco JSON no formato atlas-ai-v1 com summaryMd, notesMd, formulasMd e examplesMd.`,
  },
  {
    id: "exercises",
    title: "Geração de exercícios",
    description: "Gere questões objetivas e discursivas com resolução.",
    body: `Gere {{quantidade}} exercícios sobre "{{titulo}}" (disciplina: {{disciplina}}), misturando objetiva, discursiva e cálculo quando fizer sentido.

Para cada exercício inclua enunciado em Markdown/LaTeX, alternativas (se objetiva), resposta e resolução comentada.

Retorne APENAS um JSON válido no formato atlas-ai-v1 (format: "atlas-ai-v1", version: 1) com o array "exercises".`,
  },
  {
    id: "flashcards",
    title: "Criação de flashcards",
    description: "Gere cartões frente/verso para importar no módulo de flashcards.",
    body: `Crie {{quantidade}} flashcards sobre "{{titulo}}" (disciplina: {{disciplina}}).

Use Markdown/LaTeX. Retorne APENAS JSON atlas-ai-v1 com array "flashcards" (frontMd, backMd, tags opcional).`,
  },
  {
    id: "summary",
    title: "Resumo estruturado",
    description: "Peça um resumo com pontos-chave e fórmulas.",
    body: `Resuma "{{titulo}}" (disciplina: {{disciplina}}, nível: {{nivel}}) em português brasileiro.
Inclua pontos-chave, fórmulas em LaTeX e 2 exemplos curtos.
Retorne JSON atlas-ai-v1 com contents[].summaryMd, notesMd, formulasMd, examplesMd.`,
  },
  {
    id: "review",
    title: "Roteiro de revisão",
    description: "Monte uma revisão focada antes da prova.",
    body: `Monte um roteiro de revisão para "{{titulo}}" / assuntos: {{assuntos}}.
Inclua ordem de estudo, alertas de erros comuns e tarefas.
Retorne JSON atlas-ai-v1 com contents (mastery: needs_review), tasks e flashcards curtos.`,
  },
  {
    id: "notes",
    title: "Anotações acadêmicas",
    description: "Transforme material bruto em notas Atlas.",
    body: `Transforme o material abaixo em anotações limpas para o Atlas (Markdown + LaTeX).
Disciplina: {{disciplina}}. Conteúdo: {{titulo}}.

Material:
{{material}}

Retorne JSON atlas-ai-v1 com contents[].notesMd e summaryMd.`,
  },
  {
    id: "assessments",
    title: "Roteiro de avaliação",
    description: "Sugira tópicos e tarefas para uma prova.",
    body: `Para a avaliação "{{titulo}}" da disciplina {{disciplina}} (data {{data_alvo}}), sugira tópicos prioritários, tarefas e 5 flashcards de revisão.
Retorne JSON atlas-ai-v1 com tasks, flashcards e contents.`,
  },
  {
    id: "correction",
    title: "Correção de respostas",
    description: "Peça feedback sobre uma resposta sua.",
    body: `Corrija minha resposta para a questão abaixo. Indique se está correta, aponte erros conceituais/cálculo e reescreva a resolução ideal.

Questão:
{{enunciado}}

Minha resposta:
{{resposta}}`,
  },
  {
    id: "simulation",
    title: "Elaboração de simulado",
    description: "Pacote de questões no formato Atlas.",
    body: `Elabore um simulado de {{quantidade}} questões sobre: {{assuntos}}.
Dificuldade média: {{nivel}}.
Retorne JSON atlas-ai-v1 com exercises e, se possível, tasks de revisão.`,
  },
  {
    id: "formulas",
    title: "Revisão de fórmulas",
    description: "Organize fórmulas com condições de uso.",
    body: `Liste e explique as fórmulas essenciais de "{{titulo}}", com condições de validade e um exemplo curto cada.
Retorne JSON atlas-ai-v1 com contents[].formulasMd.`,
  },
  {
    id: "planning",
    title: "Planejamento de estudos",
    description: "Distribua conteúdos até uma data.",
    body: `Monte um plano de estudos até {{data_alvo}} para os conteúdos: {{lista_conteudos}}.
Não use horários fixos; distribua por dias. Retorne JSON atlas-ai-v1 com studyPlan e tasks.`,
  },
  {
    id: "difficulties",
    title: "Identificação de dificuldades",
    description: "Analise erros e sugira revisões.",
    body: `Com base nos erros/anotações abaixo, identifique lacunas conceituais e sugira uma ordem de revisão.
Retorne JSON atlas-ai-v1 com contents (mastery: needs_review) e tasks.

Material:
{{material}}`,
  },
] as const;

export const FORMAT_INSTRUCTIONS = `# Formato Atlas AI v1

Sempre que possível, responda com um JSON válido neste schema:

\`\`\`json
{
  "format": "atlas-ai-v1",
  "version": 1,
  "source": "claude|chatgpt",
  "generatedAt": "ISO-8601",
  "subjects": [
    {
      "name": "string",
      "code": "string?",
      "contents": [
        {
          "title": "string",
          "description": "string?",
          "difficulty": 1,
          "priority": 1,
          "mastery": "not_started|studying|needs_review|understood|mastered",
          "notesMd": "markdown?",
          "summaryMd": "markdown?",
          "formulasMd": "markdown?",
          "examplesMd": "markdown?"
        }
      ]
    }
  ],
  "contents": [],
  "exercises": [
    {
      "title": "string",
      "stemMd": "markdown",
      "kind": "multiple_choice|discursive|calculation|true_false",
      "options": [{ "id": "A", "text": "...", "correct": true }],
      "answerMd": "markdown?",
      "solutionMd": "markdown?",
      "difficulty": 3,
      "tags": "string?"
    }
  ],
  "flashcards": [{ "frontMd": "...", "backMd": "..." }],
  "tasks": [{ "title": "...", "dueDate": "YYYY-MM-DD?", "priority": 3 }],
  "studyPlan": { "title": "...", "targetDate": "YYYY-MM-DD?", "contentTitles": [] }
}
\`\`\`

Regras:
- Não invente IDs de disciplinas existentes a menos que eu forneça.
- Use LaTeX em Markdown ($inline$ e $$bloco$$).
- Não inclua texto fora do JSON quando eu pedir "APENAS JSON".
`;
