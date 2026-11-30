# Formato Atlas AI v1

Contrato versionado entre Claude/ChatGPT e o Atlas.

A fonte de verdade no código é:

- `src/domain/atlasContract.ts` — preâmbulo, esquema documentado, modos de geração, `buildAtlasPrompt`
- `src/domain/atlasFormat.ts` — validação Zod (`atlasAiPayloadSchema`), `parseAtlasPayload`, `summarizeAtlasPayload`, `buildImportTree`

## Identificação

```json
{
  "format": "atlas-ai-v1",
  "version": 1,
  "source": "claude",
  "generatedAt": "2026-11-30T12:00:00Z"
}
```

## Hierarquia acadêmica

Curso → Período/semestre (opcional) → Disciplina → Unidade → Conteúdo → materiais (anotações, resumo, fórmulas, exemplos, exercícios, flashcards).

## Campos de carga (omitíveis quando irrelevantes)

- `courses[]` — curso com `semesters[]` e `subjects[]` aninhados
- `subjects[]` — disciplinas com `units[]` e `contents[]`
- `units[]` (dentro de subject) — `name`, `description?`, `objectivesMd?`, `contents[]`
- `contents[]` — tópicos (`title`, `unitName?`, materiais `*Md`, `difficulty`, `priority`, `mastery`)
- `exercises[]` — `kind`: `multiple_choice` | `discursive` | `calculation` | `true_false`; associe por `subjectName` / `contentTitle`
- `flashcards[]` — `frontMd`, `backMd`, `tags?`
- `tasks[]` — tarefas de planejamento
- `studyPlan` — plano sugerido (`contentTitles[]`)
- `deckName` — nome do baralho ao importar flashcards

## Regras de comunicação com a IA

1. Resposta **somente** JSON válido (sem aula paralela no chat).
2. Escape correto de barras invertidas em fórmulas (`\\frac{a}{b}`).
3. Fórmulas em `$inline$` e `$$bloco$$` dentro das strings.
4. Pacotes antigos `atlas-ai-v1` continuam válidos; extensões (courses/units) são retrocompatíveis.

## Fluxo no app

1. Central de IA → escolher **modo de geração** → copiar prompt
2. Colar resposta JSON
3. Validar (Zod + prévia em árvore)
4. Selecionar seções e confirmar importação (transacional)

## Evolução

Mudanças incompatíveis exigem `atlas-ai-v2` e validador dedicado. Não altere silenciosamente o contrato `version: 1`.
