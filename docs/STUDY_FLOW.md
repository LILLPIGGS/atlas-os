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

**Origem das respostas (ATL-051, migração 011).** `exercise_attempts.session_id` e `flashcard_reviews.session_id`
guardam a sessão que gerou o registro (NULL para respostas avulsas e para o histórico anterior à migração).
`errors_since` conta os erros de sessão pela tabela `study_session_answers` (o conteúdo da **sessão**). Do histórico,
conta só os registros avulsos (`session_id IS NULL`) ligados pelo vínculo direto. Antes, um material compartilhado
entre dois conteúdos tinha o erro de uma sessão contado de novo pelo vínculo direto, e isso impedia o **Dominado**
de outro conteúdo numa sessão simultânea.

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

### 5a. Exercícios com vários conteúdos (0.6.0)

- Um exercício aborda o conteúdo principal (`exercises.content_id`) e os conteúdos vinculados em
  `material_links` (nos dois sentidos). `EXERCISE_COVERAGE_SQL` (`study.rs`) reúne esses pares com `UNION`, então
  uma tentativa conta **uma vez em cada conteúdo** do exercício, nunca duas no mesmo, e o total geral de tentativas
  não muda.
- `content_performance` / Estatísticas › "Desempenho por conteúdo": exercícios, tentativas, acertos, erros, última
  tentativa e "revisar" (última tentativa errada ou conteúdo em "Precisa revisar"). "Conteúdos com maior
  dificuldade" passou a usar a mesma contagem.
- **Regras de domínio inalteradas** (§1 e ATL-051): numa sessão de um conteúdo, o resultado vale para esse
  conteúdo; fora dele, para o conteúdo principal do exercício. Um exercício com vários conteúdos não rebaixa nem
  concede domínio aos outros conteúdos.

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
- **Somatório:** no máximo 10⁶ termos e, no total, 10⁷ nós avaliados (termos × tamanho da expressão). Acima disso,
  a ferramenta recusa e informa quantos termos cabem.
- **Exibição (ATL-052):** `displayValue`/`texValue` (`number.ts`). Exato mostra o valor completo (até 15 algarismos,
  sem ruído de ponto flutuante). Fração mostra `p/q ≈ decimal`. Aproximado sempre leva `≈`. Um valor só é exato
  se o decimal mostrado for o próprio valor (tolerância de ruído 1e-13 relativo). Uma fração só vale até 32 ulps
  de distância.
- **Limites computacionais (`LIMITS` em `symbolic.ts`):** 200 mil avaliações por integral numérica; 4 s de teto
  por operação; `simplify` completo até 300 nós (acima disso, `simplifyCore`, mais rápido e previsível); resultado
  simbólico com mais de 3 000 nós é recusado. A derivada informa quando a simplificação foi parcial.
- **Arquitetura:** `FormulaCalc` (variáveis + um `Solver` por incógnita, com TeX `@id` para a substituição) e
  `CustomCalc` (campos + `compute`). A interface é gerada a partir das definições; para adicionar uma calculadora basta
  incluí-la no catálogo (`catalog/formulas.ts` ou `catalog/custom.ts`). O teste de catálogo verifica automaticamente que
  todas as incógnitas de cada fórmula são consistentes entre si (ida e volta).

## 7. Salvamento das anotações (ATL-050)

- **Fila por conteúdo** (`src/domain/noteSaveQueue.ts`): cada edição aumenta `revision`. Só uma gravação roda por
  vez, sempre com o retrato mais recente. Edições feitas durante a gravação geram outra gravação logo depois.
  `savedRevision` só avança quando o host confirma. O debounce é de 700 ms; `flush()` grava na hora e rejeita
  em caso de falha.
- **Rascunho local** (`localStorage`, chave `atlas.noteDraft.<id>`): escrito a cada edição e apagado só depois
  da confirmação da última revisão. Ao abrir um conteúdo com rascunho diferente do banco, a página oferece
  **Restaurar** ou **Descartar**. Descartar pede confirmação, e nada é descartado em silêncio.
- **Respostas do servidor** (domínio, prioridade, confiança, desfazer) não sobrescrevem o texto em edição. A página
  reaplica os campos da fila sobre a resposta (`withLocalNotes`).
- **Saída**: trocar de conteúdo ou de rota grava antes, e uma falha vira aviso. Fechar a janela
  (`src/lib/closeGuard.ts`, registrado em `main.tsx`) aguarda as gravações pendentes (`src/lib/pendingSaves.ts`,
  até 10 s). Se alguma falhar, o Atlas pergunta se quer fechar mesmo assim, e o rascunho local continua
  guardado. A permissão `core:window:allow-destroy` é necessária para fechar depois da espera.
- **Estados visíveis** (`role=status`): "Salvando…", "Alterações não salvas", "Salvo às HH:mm". Em falha, a página
  mostra `role=alert` "Não foi possível salvar." com **Tentar novamente**. O host recusa gravar num conteúdo
  inexistente ou na Lixeira (`save_content_notes` com 0 linhas → erro).
