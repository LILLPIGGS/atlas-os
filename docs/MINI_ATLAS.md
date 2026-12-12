# Mini Atlas (0.5.5)

Janela interna, flutuante e não modal para estudar sem sair da tela atual. Abre pelo botão **Mini Atlas** no topo
ou por **Ctrl+Shift+M**. Usa os mesmos dados, regras e telas do Atlas principal: não é um segundo aplicativo nem uma
cópia dos dados.

Estado em 2026-12-12: implementado no `main` local (sem commit), coberto por testes automatizados e conferido no
modo navegador (perfil local). Os passos 23 (offline com conta) e 24 (duas contas) do cenário de aceitação **não foram
executados** no aplicativo desktop — ver `TESTING.md` §4f.

## 1. Arquitetura

```
AccountProvider
└── MiniAtlasProvider            estado da janela, atalho, persistência por perfil, flush ao fechar
    ├── HashRouter               Atlas principal (inalterado)
    │   └── AppShell             recua a largura do Mini fixado (useMiniAtlasShell) + SelectionActions
    └── MiniAtlasHost            carrega MiniAtlasWindow sob demanda (React.lazy)
        └── MiniAtlasWindow      barra de título, bordas de redimensionamento, abas
            └── MiniTabView × N  cada aba: MemoryRouter próprio + MiniRoutes (as páginas reais)
```

- **Mesma árvore React, roteadores separados.** O Mini fica fora do `HashRouter`; cada aba tem um `MemoryRouter`.
  Navegar no Mini não muda a URL do Atlas principal, e vice-versa. "Abrir no Atlas principal" muda o hash de
  propósito.
- **Mesmo `api`, mesmo banco.** Nenhum banco, autenticação, regra de domínio ou estatística separados. O Mini chama
  `@/services/api`, como o principal.
- **Barramento de mudanças (`src/lib/dataEvents.ts`).** `api` é embrulhado por `withDataEvents`: depois que o host
  **confirma** uma mutação (`create*`, `update*`, `save*`, `delete*`…), emite um evento local. As telas assinam com
  `useDataChanged(filtro, recarregar)`, que junta rajadas (150 ms) e remove o ouvinte ao desmontar. Sem polling,
  sem rede, funciona offline. O texto das anotações **não** passa por aqui (ver §4).

## 2. Componentes (`src/features/mini-atlas/`)

| Arquivo | Papel |
|---|---|
| `miniAtlasState.ts` | Estado puro: retângulo, limites (`MIN_W` 360, `MIN_H` 320, 120 px sempre visíveis), redimensionamento pelas 8 bordas, abas (até 8; 3 montadas), serialização validada, chave por perfil |
| `MiniAtlasContext.tsx` | Provider: atalho (captura), persistência com debounce de 200 ms, reajuste ao redimensionar a tela, flush ao minimizar, trocar de aba, fechar aba, fechar a janela e trocar de perfil |
| `MiniAtlasHost.tsx` | `MiniAtlasHost` (janela lazy), `MiniAtlasButton` (topo), `useMiniAtlasShell` (recuo do principal) |
| `MiniAtlasWindow.tsx` | Janela: arrastar, redimensionar, minimizar (pílula), maximizar, restaurar, fixar à esquerda/direita, abas, "+" |
| `MiniTab.tsx` | `MiniRoutes` (páginas reais reaproveitadas), barra da aba (voltar/avançar/início/abrir no principal) |
| `MiniHome.tsx` + `AcademicPicker.tsx` | Curso › semestre › disciplina › unidade › conteúdos; criar anotação em qualquer curso |
| `MiniFormulas.tsx` + `formulaIndex.ts` | Fórmulas extraídas dos conteúdos (nós de fórmula do editor e `$…$`), busca sem acento, copiar LaTeX |
| `MiniSearch.tsx` | Pesquisa acadêmica (busca global + cursos, unidades e biblioteca); resultados abrem dentro do Mini |
| `MiniSendToNote.tsx` | Escolher a anotação de destino de um trecho e acrescentá-lo com a origem |
| `SelectionActions.tsx` | Barra sobre um trecho selecionado **no Atlas principal**: Anotar, Explicar, Pesquisar, Fórmula, Abrir |
| `MiniAtlasIcon.tsx` | Ícone próprio |

Páginas reaproveitadas sem cópia: `ContentPage` (anotações), `AiHubPage` (Central de IA), `ExercisesPage`,
`ExerciseDetailPage`, `DoubtsPage`, `LibraryPage`, calculadora, cálculos, gráficos, conversor, constantes,
`SubjectDetailPage`, `UnitDetailPage`. Ficam fora do Mini, com aviso e "Abrir no Atlas principal": mapas
mentais, configurações, backup e Developer Center.

## 3. Navegação e estado

- Tipos de aba: Anotações, Central de IA, Ferramentas, Fórmulas, Biblioteca, Pesquisa, Exercícios. Abrir um tipo
  que já existe ativa a aba existente.
- Cada aba tem pilha própria de voltar/avançar.
- **Abas mantidas vivas:** a ativa e as 2 usadas mais recentemente ficam montadas (escondidas com `hidden`), o
  que preserva o texto digitado, o rascunho da IA e a rolagem. As outras desmontam e voltam pelo caminho salvo.
- **Responsivo:** `.mini-atlas-body` usa container queries; grades `md:`/`lg:` viram uma coluna abaixo de 720 px, e
  os rótulos das abas somem abaixo de 640 px.

## 4. Salvamento e sincronização das anotações

- **Uma fila por conteúdo** (`attachNoteSave` em `src/lib/pendingSaves.ts`): se a mesma anotação está aberta no
  principal e no Mini, as duas telas usam **a mesma** `NoteSaveQueue`. Uma edição numa tela chega à outra na hora
  (`subscribeFields`). O editor sem foco aplica o valor novo; o que está com foco não é interrompido.
- **Autosave:** debounce de 700 ms, gravação periódica a cada 5 s durante digitação contínua (`maxWaitMs`), nunca
  uma gravação por tecla. Uma gravação por vez, em ordem: nunca grava uma versão antiga depois de uma nova.
- **Flush:** ao trocar de conteúdo, de aba, minimizar, fechar o Mini ou trocar de conta (`flushPendingSaves`). Se
  o flush falhar, a janela **não fecha** e mostra o erro; o texto fica na tela e no rascunho de recuperação
  (`localStorage`, por perfil).
- **Indicadores:** "Salvando…", "Salvo às …", "Não salvo — tentar de novo", como no Atlas principal.

## 5. Conflitos

- Título, domínio e listas: chegam pelo barramento de mudanças e a tela recarrega.
- Texto alterado **por fora** (importação, restauração, outra ferramenta) enquanto há texto não salvo: a fila
  compara com a última versão confirmada (`rebase`). Sem edição pendente, aplica. Com edição pendente, guarda a
  outra versão e **todas** as telas abertas mostram o aviso com "Juntar as duas", "Usar a outra versão" e "Manter só
  a minha". Nada é descartado sem a escolha do usuário. O eco da própria gravação não é conflito.
- Não há revisão no banco (coluna de versão). Dentro do mesmo processo isso não é preciso, porque as gravações
  passam por uma fila só. Entre computadores, isso fica para a sincronização da 0.6.1.

## 6. Ações sobre o trecho selecionado (Atlas principal)

- **Anotar:** abre o Mini em "Enviar para anotação". O usuário escolhe o destino e confirma. O trecho é
  **acrescentado no fim** (citação + "Origem: curso › disciplina › unidade › conteúdo"). Nunca substitui nada, e
  entra depois de um texto ainda não salvo, se houver.
- **Explicar com a IA:** abre a Central de IA do Mini com a pergunta **preenchida e editável**. Nada é enviado
  sozinho.
- **Pesquisar / Fórmula:** abre a pesquisa ou as fórmulas do Mini com o trecho.
- **Abrir:** abre o conteúdo atual no Mini.
- A barra só aparece para seleções dentro da área principal (`main`); nunca dentro do próprio Mini nem em campos de senha.

## 7. Persistência e contas

- O estado da janela (aberta, posição, tamanho, maximizada, fixada, abas, caminhos, aba ativa) fica em
  `localStorage`, na chave `profileKey("atlas.miniAtlas.v1")`, que é diferente para cada perfil. Uma conta nunca
  restaura o Mini de outra. O modo local tem a própria chave.
- Os dados vistos no Mini são os do perfil aberto (o banco é o do perfil). Trocar de conta reinicia o Atlas. Antes
  disso, as gravações pendentes são feitas (`savePendingBeforeSwitch`/flush do Mini).
- Dados inválidos ou adulterados no `localStorage` voltam ao padrão; caminhos externos (`//…`, `http…`) são
  descartados.

## 8. Desempenho

- A janela é carregada sob demanda (`React.lazy`): quem nunca abre o Mini não paga por ele.
- No máximo 3 abas montadas.
- Os ouvintes de mudança são removidos ao desmontar; um teste confere o número de ouvintes.
- Arrastar e redimensionar usam pointer capture; o estado é gravado ao soltar, e a seleção de texto fica
  bloqueada durante o arrasto.

## 9. Limitações conhecidas

- Cenário de aceitação 23 (offline com conta) e 24 (duas contas) não executados no desktop; cobertos só por
  testes automatizados (chave por perfil, isolamento de dados por perfil).
- Mapas mentais, configurações e backup não abrem dentro do Mini.
- Duas telas da mesma anotação com o editor **das duas** em foco não acontece (só uma tem foco por vez). A tela sem
  foco recebe o texto novo; o cursor dela não é preservado.
- O botão "Abrir nas ferramentas" da seleção não foi feito; "Fórmula" e "Pesquisar" cobrem a consulta.
- O aviso "Estado alterado automaticamente…" do `ContentPage` pode continuar visível ao trocar de conteúdo na
  mesma aba (ATL-080, preexistente no principal).

## 10. Expansão futura

- 0.6.1: sincronização entre computadores. A fila por conteúdo e o `rebase` já separam "versão confirmada" de
  "edição local", que é a base de um merge com o servidor.
- Abrir PDF da biblioteca lado a lado; mapas mentais no Mini; ação "Abrir nas ferramentas" com o valor
  selecionado.
- Janela nativa separada (segundo monitor) usando o mesmo barramento.
