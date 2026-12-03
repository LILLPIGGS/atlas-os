# Fluxo de estudo — decisões técnicas (0.5.2.6)

Documento de referência para os agentes. Regras de domínio, sessões, dúvidas, relações entre materiais e a ferramenta
Cálculos. Os problemas ficam em [`BUGS.md`](../BUGS.md); os roteiros de teste, em [`TESTING.md`](../TESTING.md).

## 1. Domínio do conteúdo (fonte única: `src-tauri/src/commands/study.rs`)

| Evento | Efeito no domínio |
|---|---|
| Qualquer erro (exercício ou flashcard "Errei") ligado ao conteúdo, em sessão ou avulso | Vai para **Compreendido** na hora (se estava acima). Nunca rebaixa abaixo de Compreendido |
| Sessão **ligada ao conteúdo** (`content=ID`), **concluída**, com **todos** os itens respondidos e corretos | Vai para **Dominado**, desde que não haja erro desse conteúdo em outro lugar desde o início da sessão |
| Encerrar antes, pular item, sessão vazia, sessão de revisão geral (`due=all`, baralho) | Não concede domínio |
| Modo navegador (sem Tauri) | Sessões funcionam em memória e **não alteram** o domínio (`appliesMastery: false`) |

Motivos: o domínio não pode ser "ganho" por uma sessão parcial; um erro em outra tela durante uma sessão longa
invalida o "tudo certo". As regras ficam no host para que a interface e a importação não divirjam.

## 2. Sessões (`/study/session`)

- URL: `?kind=exercises|flashcards&content=ID` (ou `&deck=ID`, ou `&due=all` para a revisão de flashcards).
- Depois de iniciar, a URL ganha `&session=ID`: recarregar a página retoma a mesma sessão (`get_study_session`).
- Cada item aceita **uma** resposta por sessão (`study_session_answers`), sem refazer depois de respondido.
- No desktop, quando a sessão pertence a um conteúdo, o host só aceita itens diretamente vinculados ou associados
  por uma relação de materiais. O resultado encerrado conserva o domínio gravado ao final, mesmo após ajustes manuais.
- Resultado: acertos, erros, pulados, domínio antes → depois e a lista "Para rever".
- Próximos passos (`resultActions`): exercícios ↔ flashcards do mesmo conteúdo. O parâmetro `&after=` impede o ciclo
  infinito exercícios → flashcards → exercícios.
- `StudySessionBackend`: `hostSessionBackend` (comandos Tauri) e `browserSessionBackend` (memória). A rota recebe o
  backend por propriedade, o que permite testar a interface sem o host.

## 3. Dúvidas marcadas no editor

- Menu da marcação: **Abrir dúvida** (Caderno de dúvidas com `?doubt=ID&from=…`; o retorno só aceita caminhos internos),
  **Perguntar ao IATLAS** (abre a Central de IA com rascunho e escopo preenchidos; **nunca envia sozinho**) e
  **Remover marcação**.
- Remover pergunta: "só a marcação" ou "excluir a dúvida". Excluir a dúvida pede confirmação porque **dúvidas não vão
  para a Lixeira** (não há como restaurar).
- A remoção tira só a marca daquela dúvida (`type.create({doubtId})`). Antes, removia por tipo e apagava marcas de
  outras dúvidas sobrepostas.

## 4. Ordem acadêmica e navegação

- Anterior/próximo e "Voltar à unidade" seguem `sortByAcademicOrder` (posição, depois data de criação) — a mesma ordem
  de `get_content_neighbors` no host.

## 5. atlas-ai-v1: referências locais e relações

- A IA externa **nunca** escreve IDs do banco. Ela usa `ref` (≤ 64 caracteres) e aponta com `contentRef`/`contentRefs`,
  `anchor` (trecho), `relations[]` e `mindMaps[]` (árvore `root` + `branches[{label, children}]`, até 150 nós e
  profundidade 5).
- O host resolve as refs para IDs reais **na mesma transação** da importação. Refs desconhecidas ou duplicadas recusam a
  importação inteira antes de gravar (`validate_refs`); tudo-ou-nada.
- Precedência do destino: escolha do usuário > IDs reais existentes > refs > nomes. Uma ref nunca redireciona o destino
  escolhido.
- Um conteúdo só entra numa unidade ativa **da mesma disciplina** (ATL-038). `unitId` inválido recusa a importação.
- Relações aceitas: `related`, `prerequisite`, `practice`, `review`, `explains`; duplicadas são ignoradas.
- No navegador, pacotes que pedem mapas mentais, relações ou apontam por referências locais para materiais são
  recusados antes de gravar. O aplicativo desktop aplica esses pacotes.

## 6. Ferramenta Cálculos (`src/domain/calc/`)

- **Sem `eval` e sem IA.** Expressões passam por `mathjs.parse` e por uma lista branca de nós (constantes, parênteses,
  operadores aritméticos, funções permitidas e só as variáveis declaradas mais `pi` e `e`). Qualquer outro nó é recusado.
- Convenção pt-BR: vírgula decimal, `;` entre argumentos, `ln` = logaritmo natural.
- Unidades: cada grandeza converte para o SI (`factor` + `offset`, só a temperatura usa offset). O cálculo é sempre em
  SI; o resultado volta para a unidade escolhida.
- **Exato × aproximado:** exato quando o valor é um decimal curto (≤ 6 casas depois de limpar o ruído de ponto flutuante)
  ou uma fração com denominador ≤ 1000 obtida só com operações racionais. Funções transcendentes, π, raízes e
  integração numérica são marcadas como aproximadas.
- **Integrais:** integrador por regras (potência, exponencial, trigonométricas, substituição linear, linearidade). Toda
  primitiva é conferida derivando o resultado em pontos de amostra; se não confere ou não há regra, a ferramenta diz
  que não é suportado. A integral definida usa a primitiva quando ela concorda com Simpson adaptativo; senão, só o valor
  numérico, marcado como aproximado. Singularidades no intervalo são detectadas por amostragem e recusadas.
- **Somatório:** no máximo 10⁶ termos.
- **Arquitetura:** `FormulaCalc` (variáveis + um `Solver` por incógnita, com TeX `@id` para a substituição) e
  `CustomCalc` (campos + `compute`). A interface é gerada a partir das definições; para adicionar uma calculadora basta
  incluí-la no catálogo (`catalog/formulas.ts` ou `catalog/custom.ts`). O teste de catálogo verifica automaticamente que
  todas as incógnitas de cada fórmula são consistentes entre si (ida e volta).
