# Formato Atlas AI v1

Contrato versionado entre Claude/ChatGPT e o Atlas.

A fonte de verdade no código é:

- `src/domain/atlasContract.ts` — preâmbulo, esquema documentado, modos de geração, `buildAtlasPrompt`
- `src/domain/atlasFormat.ts` — validação Zod (`atlasAiPayloadSchema`), `parseAtlasPayload`, `summarizeAtlasPayload`, `buildImportTree`
- `src/domain/aiDestination.ts` — destino hierárquico (produção × onde adicionar)

## Identificação

```json
{
  "format": "atlas-ai-v1",
  "version": 1,
  "source": "claude",
  "generatedAt": "2026-11-30T12:00:00Z",
  "destination": {
    "courseId": "…",
    "subjectId": "…",
    "unitId": "…",
    "contentId": "…",
    "courseName": "Estudo simulado",
    "subjectName": "Química",
    "placement": "existing_course"
  }
}
```

O campo `destination` é **opcional**. Quando a Central de IA envia o destino na importação, esses IDs têm prioridade sobre nomes inventados pela IA. Pacotes antigos sem `destination` continuam válidos.

## Hierarquia acadêmica

Curso → Período/semestre (opcional) → Disciplina → Unidade → Conteúdo → materiais (anotações, resumo, fórmulas, exemplos, exercícios, flashcards).

## Campos de carga (omitíveis quando irrelevantes)

- `destination` — eco do destino selecionado no Atlas (IDs reais preferidos na importação)
- `courses[]` — curso com `semesters[]` e `subjects[]` aninhados
- `subjects[]` — disciplinas com `subjectId?`, `units[]` e `contents[]`
- `units[]` (dentro de subject) — `name`, `unitId?`, `description?`, `objectivesMd?`, `contents[]`
- `contents[]` — tópicos (`title`, `contentId?`, `unitName?`, materiais `*Md`, `difficulty`, `priority`, `mastery`)
- `exercises[]` — `kind`: `multiple_choice` | `discursive` | `calculation` | `true_false`; associe por IDs ou `subjectName` / `contentTitle` (sempre no escopo do curso destino)
- `flashcards[]` — `frontMd`, `backMd`, `tags?`
- `tasks[]` — tarefas de planejamento
- `studyPlan` — plano sugerido (`contentTitles[]`)
- `deckName` — nome do baralho ao importar flashcards

## Prioridade de associação

1. IDs reais do destino / JSON (`courseId`, `subjectId`, `unitId`, `contentId`)
2. Nomes **dentro do curso/disciplina de destino**
3. Fallback legado (compatibilidade com pacotes antigos)

Materiais em conteúdo existente usam **merge append** por padrão: não sobrescrevem anotações, progresso nem exercícios anteriores.

## Regras de comunicação com a IA

1. Resposta **somente** JSON válido (sem aula paralela no chat).
2. Escape correto de barras invertidas em fórmulas (`\\frac{a}{b}`).
3. Fórmulas em `$inline$` e `$$bloco$$` dentro das strings.
4. Não altere o destino selecionado pelo usuário; use os IDs fornecidos.
5. Pacotes antigos `atlas-ai-v1` continuam válidos; extensões (`destination`, IDs) são retrocompatíveis.

## Fluxo no app (0.3.6+)

1. Central de IA → **o que produzir** + **onde adicionar** (+ materiais do pacote)
2. Copiar prompt (já inclui destino e IDs)
3. Colar resposta JSON
4. Prévia com destino editável + árvore
5. Confirmar importação (transacional; destino da UI prevalece)

## Evolução

Mudanças incompatíveis exigem `atlas-ai-v2` e validador dedicado. Não altere silenciosamente o contrato `version: 1`.
