# Formato Atlas AI v1

Contrato versionado entre Claude/ChatGPT e o Atlas.

A fonte de verdade no código é:

- `src/domain/atlasContract.ts` — preâmbulo, esquema documentado, modos de geração, `buildAtlasPrompt`
- `src/domain/atlasFormat.ts` — validação Zod (`atlasAiPayloadSchema`), `parseAtlasPayload`, `summarizeAtlasPayload`, `buildImportTree`
- `src/domain/aiDestination.ts` — destino hierárquico (produção × onde adicionar)
- `src/domain/atlasRefs.ts` — referências locais e relações (validação e limpeza ao desmarcar seções)
- `src-tauri/src/commands/import_relations.rs` — resolução das referências e gravação das relações no host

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
- `mindMaps[]` — mapa mental em árvore: `title`, `root?`, `branches[{ label, children? }]` (até 5 níveis, 150 nós) (0.5.2.6)
- `relations[]` — relações explícitas entre itens do pacote (0.5.2.6)

## Referências locais e materiais relacionados (0.5.2.6)

A IA externa **nunca** recebe nem inventa IDs do banco para ligar materiais entre si. Ela usa
referências locais, válidas só dentro do mesmo JSON:

| Onde | Campo | Significado |
| --- | --- | --- |
| conteúdos (em qualquer nível) | `ref` | identificador local do conteúdo, ex.: `"c-eletroneg"` |
| exercícios, flashcards, mapas mentais | `ref` | identificador local do material |
| exercícios, flashcards, mapas mentais | `contentRef` | conteúdo principal que o material treina |
| exercícios, flashcards, mapas mentais | `contentRefs[]` | conteúdos adicionais (N:N) |
| exercícios, flashcards, mapas mentais | `anchor` | trecho das anotações: `{ "section": "notes", "text": "…" }` |
| raiz | `relations[]` | `{ "from": ref, "to": ref, "relation"?: "related" \| "prerequisite" \| "practice" \| "review" \| "explains", "anchor"? }` |

Regras (iguais na prévia e no host):

- `ref` é texto de 1 a 64 caracteres e **único** no pacote inteiro (conteúdos e materiais).
- Todo `contentRef`/`contentRefs` precisa apontar para um conteúdo do próprio pacote; toda ponta de
  `relations` precisa existir. Caso contrário a importação inteira é recusada **antes** de gravar.
- Um item não pode ser relacionado a ele mesmo; tipos de relação fora da lista são recusados.
- Na importação, cada `ref` vira o ID real criado na mesma transação. `contentRef` define o
  `content_id` do material; `contentRefs` extras e `anchor` viram linhas em `material_links`
  (relação idempotente: a mesma relação repetida no JSON é gravada uma vez).
- **O destino escolhido no Atlas prevalece**: com um conteúdo de destino fixado, todo conteúdo do
  pacote complementa esse conteúdo e todo material é associado a ele (`contentRef` não muda isso).
- Ao desmarcar uma seção na prévia, referências e relações que apontavam para ela são removidas —
  nunca redirecionadas para outro item.
- Pacotes antigos, sem nenhum desses campos, são importados exatamente como antes.

Exemplo completo e testado (frontend e host importam este arquivo nos testes):
[`docs/examples/atlas-ai-v1-relacoes.json`](examples/atlas-ai-v1-relacoes.json).

Os prompts de produção (unidade, disciplina, conteúdo, pacote de estudo, só exercícios/flashcards,
complementação) incluem o guia "Materiais relacionados", que pede `ref`/`contentRef` e proíbe IDs
inventados.

## Exercícios a partir de vários conteúdos existentes (0.6.0)

Na Central de IA › "Somente exercícios", a pessoa escolhe **um conteúdo**, **vários** ou **todos** os conteúdos
da disciplina (ou da unidade). Com mais de um, o Atlas:

1. Dá a cada conteúdo selecionado uma referência local `sel-1`, `sel-2`… e lista no prompt o título, a
   quantidade prevista e um trecho do material (resumo, anotações ou fórmulas) como referência.
2. Pede a quantidade como **total da sessão**, distribuída de forma equilibrada (diferença máxima de 1 entre
   conteúdos). "Por conteúdo" só quando a pessoa escolhe essa opção.
3. Pede que cada exercício aponte os conteúdos que aborda com `contentRef` (principal) e `contentRefs`
   (exercícios que relacionam conteúdos).
4. Na importação, grava a seleção **da tela** em `destination.contents`:

```json
"destination": {
  "subjectId": "…",
  "contents": [ { "ref": "sel-1", "contentId": "<id real>", "title": "Ligação iônica" } ]
}
```

Regras: as referências `sel-N` valem como referências de conteúdo do pacote (únicas, sem repetir as de
conteúdos novos); cada conteúdo precisa existir, não estar na lixeira e pertencer à disciplina de destino; o
mesmo conteúdo não pode aparecer duas vezes; no máximo 40. Um `contentId` ecoado pela IA no `destination` não
fixa o destino quando há seleção. Se a pessoa mudar a seleção depois de copiar o prompt, a resposta com outra
seleção é recusada. A gravação usa o mesmo modelo de sempre: `exercises.content_id` = conteúdo principal e um
vínculo `practice` em `material_links` para cada conteúdo extra. Um conteúdo único continua usando `contentId`
como antes, e pacotes sem `destination.contents` não mudam.

## Prioridade de associação

1. Destino escolhido no Atlas (IDs reais selecionados pelo usuário)
2. IDs reais informados no JSON (`courseId`, `subjectId`, `unitId`, `contentId`) — só os que o usuário forneceu
3. Referências locais (`contentRef`) para conteúdos criados no mesmo pacote (0.5.2.6)
4. Nomes **dentro do curso/disciplina de destino**
5. Fallback legado (compatibilidade com pacotes antigos)

Materiais em conteúdo existente usam **merge append** por padrão: não sobrescrevem anotações, progresso nem exercícios anteriores.

## Regras de comunicação com a IA

1. Resposta **somente** JSON válido (sem aula paralela no chat).
2. Escape correto de barras invertidas em fórmulas (`\\frac{a}{b}`).
3. Fórmulas em `$inline$` e `$$bloco$$` dentro das strings.

### Fórmulas no Atlas (0.5.3)

- Delimitadores aceitos: `$…$` e `\(…\)` em linha; `$$…$$` e `\[…\]` em bloco (sozinhos na linha ficam
  centralizados). Não é preciso mudar prompts antigos.
- Cifrões de dinheiro não viram fórmula: `R$ 10,00`, `US$5`, `$5 e $10`. Um cifrão que ainda assim seja lido como
  fórmula pode ser escrito `\$`.
- Nada dentro de `` `código` `` ou blocos ``` é interpretado como fórmula.
- Tolerância (o esquema não mudou): JSON com barra única (`"\lim"`, `"\frac"`, `"\theta"`) é aceito e reparado na
  importação; LaTeX com escape duplo uniforme (`\\frac` dentro do texto) é corrigido na exibição. O banco guarda o
  texto como veio (só caracteres de controle de comandos perdidos são reparados).
- Implementação: `src/lib/mathMarkdown.ts` (reconhecimento e reparo), `src/components/SafeMarkdown.tsx`
  (renderização) e `src/lib/mdBridge.ts` (editor).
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
