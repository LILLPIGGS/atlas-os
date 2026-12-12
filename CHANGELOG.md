# Changelog

## 0.5.5 — Mini Atlas (2026-12-12)

**Publicada no Stable como 0.5.5** (tag `v0.5.5`, instalador `0.5.12` > `0.5.11` da 0.5.4.1), **sem contas**, por
decisão do usuário: leva o Mini Atlas ao Atlas normal antes da validação do servidor de contas. Foi desenvolvida e
testada como "0.6.0 RC" (Atlas Test b12, semver `0.6.0`, só no canal de testes); as **contas ficam para a 0.6.0**.
Inclui a 0.5.5 guardada de 2026-12-10 (seção abaixo). As contas só entram na build oficial com
`ATLAS_ACCOUNTS_ENABLED=true`, depois do roteiro `TESTING.md` §4e no Supabase hospedado. Validado no Atlas Test b12: cenário do Mini Atlas, passos 1–23 (o 24, de duas
contas, foi pulado pelo usuário). O código de contas vai junto, mas desligado: sem Supabase embutido, o app não mostra
Minha conta, o selo nem as telas de login.

### Mini Atlas (novo — `docs/MINI_ATLAS.md`)
- Janela interna, flutuante e não modal (botão no topo ou **Ctrl+Shift+M**). Move, redimensiona pelas 4 bordas e
  4 cantos (mínimo de 360×320), minimiza, maximiza, restaura, fixa à esquerda ou à direita (o Atlas principal
  encolhe) e volta a flutuar. Nunca sai inteira da tela.
- Abas: Anotações, Central de IA, Ferramentas, Fórmulas, Biblioteca, Pesquisa, Exercícios. Cada aba tem navegação
  própria (voltar/avançar), independente do Atlas principal. As 3 abas mais recentes ficam montadas e preservam o
  que foi digitado.
- Reaproveita as telas reais (anotações, Central de IA, ferramentas, biblioteca, exercícios); mesmo banco, mesmas
  regras.
- Anotações: criar em qualquer curso pelo seletor curso › semestre › disciplina › unidade. A mesma anotação
  aberta no principal e no Mini usa uma fila de gravação só: o texto aparece nas duas na hora, com autosave (700 ms,
  gravação periódica a cada 5 s digitando) e gravação antes de trocar de aba, minimizar, fechar ou trocar de conta.
- Alteração externa com texto não salvo: aviso de conflito em todas as telas abertas ("Juntar as duas", "Usar a
  outra versão", "Manter só a minha").
- Barramento de mudanças local (`dataEvents`): títulos, listas, exercícios, biblioteca e estatísticas se atualizam
  nas duas interfaces sem recarregar e sem polling.
- Trecho selecionado no Atlas principal: Anotar em outra anotação (acrescenta no fim, com a origem), Explicar com a
  IA (só preenche), Pesquisar, Fórmula, Abrir no Mini.
- Fórmulas: índice dos conteúdos com busca sem acento por nome, disciplina, unidade e conteúdo; LaTeX renderizado
  e "Copiar".
- Estado da janela salvo por perfil (`profileKey`): outra conta nunca vê as abas da anterior.

### Contas e segurança (Release Candidate)
- ATL-063 (reduzido): WebView sem permissão `fs`, escopo `asset://` vazio; arquivos sensíveis de todos os perfis
  listados; exportação de texto por diálogo nativo que recusa a pasta de dados (ATL-010).
- ATL-064: sair sem internet põe a sessão numa fila de revogação no cofre; ela é encerrada no servidor quando a
  conexão volta.
- ATL-065: excluir a conta pode apagar os dados dela deste computador (opção marcada por padrão); contas já
  excluídas ganham "Apagar dados deste computador…". Não é apagamento seguro (documentado).
- ATL-056 / ATL-066: instância única por canal.
- CDX-001: link colado precisa declarar o propósito certo. CDX-002: cadastro com e-mail existente não revela se a
  conta existe. CDX-003: telemetria sem query/hash. CDX-005/006/007: migração para a conta com diário, recuperação
  de troca interrompida e trava. CDX-008/009: Developer Center só restaura/abre o banco do próprio perfil de teste.
  CDX-011: falha ao identificar o perfil mostra "Tentar de novo" (antes caía no modo local). CDX-013: depois de
  trocar de conta, nada online até reiniciar.
- CUR-001: com dados locais, "Continuar sem conta" é a opção principal + aviso no Painel de conta vazia. CUR-002:
  mensagem de e-mail não autorizado sem caminho do repositório. CUR-003: rascunhos salvos antes do cadastro.
  CUR-005/010: prévia da migração conta todas as tabelas do usuário. CUR-011: aviso de registro corrompido.
- Release: interruptor explícito `ATLAS_ACCOUNTS_ENABLED`, recusa de chave secreta.

### Importador atlas-ai-v1
- ATL-077: IDs inventados pela IA (`contentId`, `unitId`, `subjectId`, refs `sel-N`) são validados **antes** de gravar;
  qualquer ID desconhecido recusa o pacote inteiro (nada parcial). Pacotes antigos continuam aceitos.

### Correções achadas durante o RC
- ATL-078: "Explicar com a IA" com a Central já aberta não preenchia a pergunta.
- ATL-079: o aviso de conflito aparecia só numa das telas da mesma anotação.
- ATL-082: "Anotar" com a aba de envio já aberta mostrava o trecho anterior.

## 0.5.5 (parte 1) — Exercícios e Estabilidade (2026-12-10) — publicada junto com o Mini Atlas na 0.5.5

**Estado:** nunca publicada; todo o conteúdo abaixo faz parte da 0.6.0.
Instalador `0.5.12` (> `0.5.11`). Compilada **sem Supabase**: as contas (seção 0.6.0 abaixo) continuam só no Atlas
Test; no Atlas normal não aparecem Minha conta, chip de conta nem telas de login, e os dados ficam na pasta de
sempre. Sem mudança no esquema do banco local.

### Exercícios e estatísticas
- Exercícios a partir de vários conteúdos e Desempenho por conteúdo (descritos na seção 0.6.0 abaixo, que ficou só
  no Atlas Test; esta parte vai para o Stable na 0.5.5).
- CDX-012: o filtro por conteúdo (lista de exercícios e sessões) usa a mesma cobertura das estatísticas — conteúdo
  principal e vínculos em `material_links`.
- CDX-016: "Todos os conteúdos" com mais de 40 conteúdos avisa e bloqueia a cópia do prompt (o importador já
  recusava acima de 40).
- CDX-017 / CUR-004: Desempenho por conteúdo segue o período escolhido na tela (antes, sempre o histórico todo).

### Estabilidade e segurança
- ATL-071 (CDX-004): o `keyring` sem o recurso `windows-native` usava o armazenamento *mock* (só em memória) — as
  chaves de IA nunca chegavam ao Gerenciador de Credenciais e se perdiam ao fechar o Atlas. Agora a gravação é
  conferida relendo de uma nova entrada; se o cofre não confirmar, usa o arquivo cifrado de reserva. Quem já tinha
  chave cadastrada precisa cadastrá-la uma vez.
- CDX-010: backup com `VACUUM INTO` sob o lock do banco (inclui o que está no WAL), nome único mesmo no mesmo
  segundo e `integrity_check` do arquivo gerado.
- ATL-027: o comando `restore_backup` (copiava sobre o banco aberto) foi removido; a tela Backup explica como
  restaurar com o Atlas fechado.
- CDX-015: "Exportar JSON completo" virou "Exportar JSON (dados acadêmicos)" e diz o que não inclui.
- CDX-018: cancelar o diálogo de salvar não inicia mais um download.
- CDX-019 / CUR-008: o fluxo de release roda `check:stable-bundle` e falha se houver variável de Supabase na build.

## 0.6.0 — Account & Authentication (2026-12-09)

**Estado (2026-12-10):** só no Atlas Test; não vai para o Stable na 0.5.5. Antes: implementada no `main` local, **sem commit**, aguardando revisão do Codex e validação no Atlas Test com
um projeto Supabase real. Instalador `0.6.0` (> `0.5.11`). O Atlas Stable **não** recebe configuração de
Supabase nesta entrega: sem ela, a 0.6.0 funciona exatamente no modo local. Arquitetura em
[`docs/ACCOUNTS.md`](docs/ACCOUNTS.md); segurança em [`docs/ACCOUNTS_SECURITY.md`](docs/ACCOUNTS_SECURITY.md);
configuração em [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md).

### Conta Atlas (opcional)
- Criar conta (nome, e-mail, senha), confirmar o e-mail (link ou código), entrar, sair, recuperar e redefinir a
  senha colando o link do e-mail. Sessão renovada sozinha e lembrada entre aberturas.
- Primeiro acesso com três caminhos: entrar, criar conta ou continuar localmente. Mostrado uma vez e só quando as
  contas estão configuradas.
- Configurações › **Minha conta**: nome, e-mail, iniciais, ID, estado da sessão e do e-mail, trocar nome e senha,
  sair, excluir a conta (senha + `EXCLUIR`, autorizado no servidor). Selo da conta na barra lateral.
- Três estados: modo local, conta conectada e conta sem internet. Falha de rede nunca desconecta nem apaga dados;
  sessão recusada pelo servidor vira "expirada" sem fechar os dados locais.

### Dados separados por conta
- Cada conta tem a própria pasta no computador (banco, biblioteca, backups, histórico e memória da IATLAS,
  preferências), as próprias chaves de IA e os próprios rascunhos. Trocar de conta reinicia o Atlas depois de
  salvar as anotações pendentes.
- **Os dados existentes continuam no modo local, na mesma pasta.** Copiar para uma conta é opcional, pede
  confirmação, faz backup, confere a integridade e desfaz tudo se algo falhar; o modo local não é alterado.

### Exercícios a partir de vários conteúdos
- Central de IA › Importar materiais › **Somente exercícios**: Curso → Semestre (quando houver) → Disciplina →
  Unidade (opcional) → Conteúdos, com três opções: **conteúdo específico** (como antes), **selecionar múltiplos**
  (com "Selecionar todos" e "Desmarcar todos") e **todos os conteúdos** da disciplina ou da unidade.
- A quantidade é o **total da sessão**, distribuída de forma equilibrada (prévia na tela); "por conteúdo" só quando
  escolhido. O prompt atlas-ai-v1 lista os conteúdos com referências `sel-N` e trechos do material, pede a
  dificuldade escolhida e permite exercícios que relacionam conteúdos.
- Importação: a seleção da tela vai em `destination.contents` (IDs reais conferidos no host: existem, fora da
  lixeira, da disciplina de destino). Cada exercício fica ligado ao conteúdo principal e aos demais por
  `material_links` — o mesmo sistema de exercícios de antes, ampliado. Resposta gerada para outra seleção é
  recusada. Pacotes antigos e o conteúdo único não mudam.
- O detalhe do exercício mostra todos os conteúdos que ele aborda. Estatísticas › **Desempenho por conteúdo**
  (exercícios, acertos, erros, domínio, "revisar"); exercícios com vários conteúdos contam uma vez em cada um, e
  "Conteúdos com maior dificuldade" passou a usar a mesma contagem (e não lista mais conteúdos da lixeira).
  Regras de domínio inalteradas.

### Infraestrutura
- Supabase Auth chamado só pelo Rust (sem `supabase-js`, CSP inalterada); refresh token no Gerenciador de
  Credenciais; chaves administrativas recusadas.
- Migração SQL versionada `supabase/migrations/20261209120000_atlas_accounts.sql`: tabela `profiles` com RLS por
  usuário e função `delete_my_account`.
- Nova dependência **só de desenvolvimento**: `@electric-sql/pglite` 0.6.3 (Postgres em WebAssembly para testar o
  SQL). Nenhuma dependência nova de produção.

### Limitações conhecidas
- ATL-063 a ATL-068 (`BUGS.md`): isolamento lógico (não criptográfico) entre contas; saída offline não revoga a
  sessão no servidor; pasta de conta excluída fica no disco; exclusão a validar no projeto hospedado; modelos de
  e-mail fixos no SMTP padrão. Sem sincronização entre computadores (0.6.1).

## 0.5.4.1 — Math & Formulas, correção (2026-12-07)

**Estado:** publicada no Atlas Stable como **0.5.4.1** (instalador `0.5.11`, tag `v0.5.4.1`) direto, a pedido do
usuário, sem passar antes pelo Atlas Test.

### Correções
- **ATL-062:** a importação atlas-ai-v1 recusava como "JSON inválido" pacotes válidos com exemplos de código
  Markdown (` ```python … ``` `) dentro dos conteúdos. O texto colado agora é lido inteiro primeiro; o desembrulho
  de respostas cercadas por ` ```json ` vai da primeira à última cerca.

## 0.5.4 — Math & Formulas + Developer Edition (2026-12-07)

**Estado:** publicada no Atlas Stable como **0.5.4** (instalador `0.5.10`, tag `v0.5.4`), aprovada pelo usuário
depois da validação no Atlas Test (builds b4–b7, `TESTING.md` §5). Foi desenvolvida sob o nome provisório "0.5.3";
a tag `v0.5.3` já existia no GitHub (aponta para a 0.5.2.1) e não foi reusada. No Atlas Stable chegam as correções
de fórmulas e Markdown (abaixo); o Developer Center e o atualizador local existem só no Atlas Test. Detalhes da
Developer Edition: [`docs/DEVELOPER_EDITION.md`](docs/DEVELOPER_EDITION.md).

### Atlas Test — aplicativo separado
- Novo aplicativo **Atlas Test** gerado do mesmo código: identificador `com.atlas.pls.test`, `atlas-test.exe`,
  instalador e atalho próprios, ícone roxo-azulado com faixa TEST, pastas de dados, banco, logs e cache próprios.
  Roda ao mesmo tempo que o Atlas Stable.
- As chaves de IA passam a ser guardadas por aplicativo. O Atlas Stable continua usando exatamente o mesmo nome no
  Gerenciador de Credenciais (`com.atlas.pls.ai`); o Atlas Test usa `com.atlas.pls.test.ai`.
- Cada executável confere a própria identidade ao abrir: o Developer Center nunca abre sobre os dados do Stable.

### Atualização local
- O Atlas Test se atualiza a partir de `%USERPROFILE%\AtlasBuilds\test` — sem GitHub e sem internet. Antes de
  instalar ele confere canal, identificador, sistema, arquitetura, tamanho, SHA-256 e a assinatura com a chave de
  teste. Builds do Stable, pacotes alterados e assinaturas de outra chave são recusados com mensagem clara.
- Reinstalar uma build anterior exige confirmação. Nenhuma etapa apaga dados.
- `scripts/build-test-channel.ps1` gera, assina (chave de teste) e publica a build na pasta local.

### Developer Center (só no Atlas Test)
- Painel, Debug Console em tempo real (filtros, busca, exportação sanitizada, limpeza com confirmação), Bug Tracker
  com anexos, logs e exportação Markdown, Feature Flags com histórico, Inspetor de banco somente leitura com
  integridade, backups e restauração confirmada, gerador de dados fictícios removíveis, monitor de desempenho com
  medições reais, executor de testes predefinidos e Release Readiness com publicação desabilitada.

### Segurança da build oficial
- O Developer Center não existe na build Stable: feature Cargo `devcenter` desligada por padrão e código eliminado
  pelo Vite. `npm run check:stable-bundle` falha se algum vestígio aparecer em `dist/`.

### Matemática e Markdown em todo o Atlas (ATL-059)
- Fórmulas renderizadas com KaTeX, local e sem internet, em anotações, resumos, fórmulas, exemplos resolvidos,
  exercícios e alternativas, gabaritos e resoluções, flashcards (estudo e lista), simulados, mapas mentais, respostas
  do IATLAS/ChatGPT/Claude, Central de dúvidas, Registro de erros e prévia de importação. Um único renderizador
  (`SafeMarkdown`, com os atalhos `Markdown` e `MathText`).
- Aceita `$…$`, `$$…$$`, `\(…\)` e `\[…\]`. `$$…$$` sozinho na linha vira bloco centralizado; fórmulas longas rolam
  na horizontal sem deformar a tela.
- Cifrões de dinheiro (`R$ 10,00`, `US$5`, `$5 e $10`) e blocos de código nunca viram fórmula.
- Editor de anotações: fórmulas aparecem renderizadas também nas anotações antigas, sem reimportar. Clique numa
  fórmula para ver, copiar ou editar o LaTeX original. O botão "Fórmula" insere uma fórmula de verdade (em linha ou
  em destaque). O banco guarda só o LaTeX original, nunca o HTML renderizado.
- Importação atlas-ai-v1: JSON com LaTeX de barra única (`"\lim"`, `"\frac"`) é aceito e reparado; a prévia mostra
  uma amostra renderizada do material. O esquema não mudou.
- Fórmula inválida aparece em vermelho, sem derrubar a tela. KaTeX em modo seguro (`trust: false`, limites de
  tamanho e de macros). Leitores de tela recebem MathML.
- Visual revisado: listas, citações, separadores, títulos e tabelas no editor e nas telas de leitura; cores sempre
  do tema (claro/escuro).
- Correções encontradas na validação: alternativas importadas sem `id` eram todas destacadas e corrigidas pela
  primeira (ATL-060); títulos com fórmula na busca global (Ctrl+K) e lista da busca escondida atrás dos cartões do
  Painel (ATL-061).

## 0.5.2.6 — Study Flow & Stability (não publicada)

**Estado:** implementada na `main` local, testada por testes automatizados, **não validada no app real e não publicada**.
Instalador Tauri (semver interno): **0.5.9**. A interface mostra 0.5.2.6. Decisões técnicas: `docs/STUDY_FLOW.md`.

### Correções pós-auditoria independente (2026-12-03)
- **Anotações (ATL-050):** o salvamento automático passou a usar uma fila com revisões: uma gravação por vez, sempre
  com o texto mais recente, e "Salvo" só depois da confirmação do banco. Mudar domínio, prioridade ou confiança não
  desfaz mais o texto digitado. Cada edição fica num rascunho local até ser gravada. Ao reabrir, o Atlas oferece
  "Restaurar" ou "Descartar". Fechar a janela espera as gravações pendentes. Se uma falhar, o Atlas pergunta antes de
  fechar. A falha aparece como "Não foi possível salvar." com "Tentar novamente", e gravar num conteúdo que foi para
  a Lixeira dá erro em vez de "Salvo".
- **Sessões simultâneas (ATL-051):** um erro dado numa sessão não bloqueia mais o domínio de outro conteúdo que
  compartilha o mesmo material. As respostas registram a sessão de origem (migração 011).
- **Cálculos (ATL-052):** valor arredondado não aparece mais como exato. Frações mostram também o decimal, e
  resultados aproximados mostram "≈". Integrais, somatórios e simplificações têm limites de trabalho e de tempo,
  com mensagem clara, e não travam mais a interface. As 53 calculadoras foram mantidas.
- **IATLAS e PDFs (ATL-053):** pedidos como "Busque no meu PDF a frase sobre …" passaram a encontrar o trecho. As
  palavras do pedido não contam mais como assunto da busca. Os limiares de relevância não mudaram.
- **Integridade acadêmica (ATL-038):** novo diagnóstico somente leitura em Configurações › Diagnóstico. Ele lista
  conteúdos fora da unidade, materiais ligados a outra disciplina e relações quebradas, sem alterar nada.

### Atualizações
- A tela de Atualizações mostrava **0.5.2.2** com o 0.5.2.5 instalado e dizia que essa era a versão mais recente.
  Causa: `get_app_version` (Rust) devolvia um texto fixo. Agora a versão vem do executável em todo o app.
- Falha de rede, manifesto ausente ou assinatura inválida aparecem como "Não foi possível verificar atualizações", com o
  motivo — antes, erros de rede abriam instruções sobre chave de assinatura. "Você está na versão mais recente" só
  aparece quando o verificador responde que não há versão nova.

### Sessões de estudo e domínio
- Sessões de exercícios e de flashcards com progresso, uma resposta por item, resultado (acertos, erros, pulados,
  domínio antes → depois), lista "Para rever" e próximos passos sem cair em ciclo.
- Recarregar a página retoma a sessão.
- Flashcards: espaço revela; teclas 1–4 avaliam.
- Domínio automático: um erro leva o conteúdo para **Compreendido**; **Dominado** só com uma sessão do conteúdo
  concluída, completa e sem erros.
- "Praticar este conteúdo" na página do conteúdo, com os exercícios, flashcards e mapas relacionados.

### Dúvidas e navegação
- Menu na marcação da dúvida: abrir no Caderno de dúvidas, perguntar à IATLAS (com o texto preenchido, sem enviar) ou
  remover a marcação (só a marca ou a dúvida inteira, com confirmação).
- Remover uma dúvida não apaga mais as marcações de outras dúvidas no mesmo trecho.
- Anterior / próximo e "Voltar à unidade" na ordem acadêmica da unidade.

### Ferramentas › Cálculos (novo)
- 53 calculadoras: matemática (integral indefinida e definida, derivada, somatório, porcentagem, potência e raiz,
  logaritmo, trigonometria, distância entre pontos, áreas), eletrônica (resistores e capacitores em série/paralelo,
  divisores, código de cores, RC, frequência, duty cycle, pico ↔ RMS), eletricidade (Ohm, potência, energia, kWh e custo,
  potência CA), física (movimento, Newton, trabalho, energias, potência, pressão, densidade, lentes, refração, ondas),
  química (mols, massa molar pela fórmula, concentrações, diluição, gases ideais, pH/pOH) e conversões.
- Escolha do que calcular, unidades por campo, resultado automático, marca **Exato/Aproximado**, substituição e
  resolução passo a passo, condições de aplicação e mensagens claras para entradas inválidas.
- Busca por nome, grandeza ou fórmula (ex.: "V = R I"), sem diferenciar acentos.
- Tudo local e determinístico: sem IA e sem executar o texto digitado. O que não é suportado é informado.

### Importação atlas-ai-v1
- Referências locais (`ref`, `contentRef`, `contentRefs`, `anchor`), materiais relacionados e mapas mentais. A IA externa
  não precisa (nem deve) escrever IDs do banco.
- O gerador de prompt passa a pedir essas referências; exemplo em `docs/examples/atlas-ai-v1-relacoes.json`.

### Estabilidade
- Migrações do banco são atômicas (ATL-017).
- Falso "Outro PDF ainda está sendo extraído" (ATL-039).
- Importação não grava mais um conteúdo numa unidade de outra disciplina; a página da unidade mostra o erro e
  "Tentar novamente" quando o carregamento falha (ATL-038 — causa provável; falta confirmar com o acervo real).

### Limites conhecidos
- O integrador simbólico cobre regras comuns; integração por partes, frações parciais e substituições não lineares não
  são suportadas (a integral definida cai no cálculo numérico, marcado como aproximado).
- Dúvidas excluídas não vão para a Lixeira.

## 0.5.2.5 — Intelligence & Stability Hotfix (não publicada)

**Estado:** implementada (branch `claude/iatlas-0525`, integrada à `main` local), testada por testes automatizados, **não validada no app real e
não publicada**. Instalador Tauri (semver interno): **0.5.8**. A interface mostra 0.5.2.5.

### IATLAS — respostas relevantes (ATL-036, ATL-034)
- Perguntas como "Explique um pouco sobre eletronegatividade das moléculas" não misturam mais conteúdos de outras
  disciplinas (ex.: uso da vírgula). Palavras do pedido ("explique", "um pouco") e palavras genéricas não contam como tema.
- Recuperação por trechos com disciplina, unidade e página; ranking por relevância (BM25F); limiar mínimo; foco na
  disciplina dominante; aviso quando o termo aparece em mais de uma disciplina.
- Quando não há material sobre o assunto, a IATLAS diz isso e indica o material mais próximo, em vez de responder com outro tema.
- Intenções novas: definir, explicar, exemplo, comparar, resumir e aprofundar, com profundidade (breve/detalhada).
- "Explique…" e "como funciona X" não são mais confundidos com follow-up ou ajuda do aplicativo.

### Conversa (ATL-037, ATL-023)
- Entende "me dá um exemplo", "explica melhor", "qual a relação disso com…", comparações "X e Y" e troca de assunto.
- Ao aprofundar, não repete as frases da resposta anterior.
- A pergunta aparece imediatamente no chat, com o indicador "Consultando seus materiais…".
- Fontes discretas abaixo de cada resposta (disciplina › unidade › conteúdo, ou documento e página).

### Formatação (ATL-035, ATL-008, ATL-025)
- Tags HTML (`<h2>`, `<p>`) não aparecem mais nas respostas, inclusive em conversas antigas.
- Formato interno único: Markdown + LaTeX. Títulos, listas, tabelas, fórmulas e código formatados; HTML nunca é executado.
- Fórmulas não são mais corrompidas nos trechos usados pela IA.

### PDFs processados (ATL-018, parcial)
- Busca nos trechos sem diferenciar acentos ("moleculas" encontra "moléculas") e ordenada por relevância, não por página.

### Limites conhecidos
- A IATLAS continua extrativa (não é um modelo de linguagem) e a busca é por palavras, não por significado.
- Unidade que não mostra os conteúdos (ATL-038): tratado na 0.5.2.6.

## 0.5.2.2 — 2026-12-02 — Stability & AI Response Refinement (+ Fase 0)

Tag/release GitHub: **v0.5.2.2**. **UI / Preferências / Atualizações: sempre 0.5.2.2.**  
Instalador Tauri (semver interno, 3 números): **0.5.7** → arquivo `Atlas_0.5.7_…` (não é o nome do produto).

Inclui estabilização Fase 0 + hotfixes de host PDF. Detalhes: `BUGS.md`, `HANDOFF.md`.

### Fase 0
- Fechamento com acentos (UTF-8) em PDF/chat (ATL-001, ATL-003)
- Banco após falha interna + recuperação (ATL-002)
- Job PDF atômico; status parcial explícito (ATL-007)
- Chat sem ficar preso; erro real no toast (ATL-005)
- Remover → Lixeira + Lixeira desktop (ATL-006, ATL-031)

### Host PDF / UI (já 0.5.2.2)
- Processar no Rust; Abrir via asset://; SafeMarkdown + ErrorBoundary
- Rótulo público 0.5.2.2 (nunca exibir 0.5.6/0.5.7 na interface)

## 0.5.2.1 — 2026-12-02 — Stability (primeira passagem)

Host extract inicial + SafeMarkdown; rótulo 0.5.2.1; semver instalador 0.5.4/0.5.5.

## 0.5.2 — 2026-12-01 — Knowledge Engine & System Awareness

### Correção crítica (PDF)
- **Causa do crash 0.5.1:** OCR com `tesseract.js` + canvas em cascata em PDFs acadêmicos com pouco texto nativo (ex.: Química com geometria/polaridade) esgotava memória do WebView Tauri e encerrava o app
- OCR agora é **opt-in**, limitado (máx. 3 páginas, canvas limitado), com yield/cleanup e `try/catch` — falha vira mensagem, documento original preservado
- UI: checkbox “OCR ao processar”; processamento nativo é o padrão

### Knowledge Engine
- Embeddings locais determinísticos (feature hashing) + tabela `knowledge_vectors` (`009_phase52.sql`)
- Busca híbrida (lexical + semântica) com reranking
- Indexação incremental ao processar PDFs e ao consultar conteúdos
- RAG: só trechos relevantes entram no contexto; fontes com nome + página

### System Awareness
- Catálogo estruturado (não um prompt único): app, features, limitações, releases, validações
- Integração com Central de Dúvidas (`helpContent`) e versão instalada real
- Orienta testes (PDF, busca, rename, versão) sem afirmar validação sem evidência

### Chat
- Renomear conversas (Enter confirma / Esc cancela); `title_locked` impede sobrescrita automática

### Preservado
- Naturalidade do Conversation Engine 0.5.1
- Sem 0.5.3 Knowledge Graph / 0.5.4 Memory / 0.5.5 Tools / sync nuvem

## 0.5.1 — 2026-12-01 — Document Intelligence & IATLAS Refinement

### IATLAS
- Conversation Engine: cumprimentos, agradecimentos, meta, follow-ups, intenções acadêmicas
- Respostas naturais sem IDs/UUIDs/caminhos; distinção cadastrado vs em estudo
- Resumos extrativos de anotações/fórmulas; continuidade de conversa (“o segundo”)
- Funciona offline/sem API (motor local); GPT/Claude permanecem opcionais

### Documentos
- Extração de texto PDF local (pdf.js) por página
- OCR opcional no dispositivo (tesseract.js) para páginas sem texto
- Índice textual SQLite (`008_phase51.sql`) + busca; UI “Processar IATLAS” na Biblioteca
- Fontes com página; índice limpo ao remover documento

### Preservado
- Security Patch 0.5.0.1 (cofre, proxy, CSP, etc.)
- Sem push/release nesta entrega local

## 0.5.0.1 — 2026-12-01 — Security Patch

### Segurança
- Credenciais de API no cofre do SO (Credential Manager / Keychain) ou fallback AES-GCM em `app_data/secure/`
- Migração automática de chaves em texto puro fora do SQLite
- Chamadas OpenAI/Anthropic no host Tauri (URLs fixas); chave fora do webview no desktop
- `read_library_file` restrito à pasta da biblioteca; restore de backup valida SQLite
- Redação de secrets em logs/erros; CSP `connect-src` com allowlist
- `mathjs` 15.3.0; import atlas-ai-v1 com limite de tamanho e bloqueio de campos de secret
- `SECURITY_AUDIT.md` + roteiro Gitleaks local

### Não incluído
- Sem push/release GitHub; sem avanço 0.5.1; sem mudanças de UX do IATLAS

## 0.5.0 — 2026-12-01 — Intelligent Foundation

### Adicionado
- **IATLAS Alpha** — IA acadêmica de conhecimento fechado com recuperação estruturada/textual e fontes verificáveis
- Central de IA com chat real: IATLAS · GPT (OpenAI) · Claude (Anthropic), histórico, streaming, Markdown/LaTeX
- Camada modular de provedores + motor local sem API
- Diagnóstico em Configurações (versão, DB, biblioteca, provedores, erros)
- Migração `007_phase50.sql` (conversas/mensagens/log de erros de IA)
- Proteção de credenciais (mascaramento, exclusão de backups acadêmicos)

### Preservado
- Importação atlas-ai-v1, biblioteca PDF, mapas, ferramentas 0.4.5, dados existentes

### Limitações
- GPT/Claude exigem chave de API (assinatura web ≠ API)
- IATLAS Alpha sem OCR/embeddings/grafo (0.5.1+)
- Motor externo do IATLAS só envia contexto recuperado se o usuário autorizar

## 0.4.5 — 2026-12-01 — Mind Map Refinement & Usability Improvements

### Alterado
- Menu lateral reorganizado: Painel, Acadêmico, Semestre, Central de Estudos, Biblioteca, Ferramentas, Estatísticas, Central de IA, Configurações
- Central de Estudos unificada (anotações, dúvidas, exercícios, erros, simulados, flashcards) com filtros acadêmicos
- Mapas mentais: conexões reta/curva/ortogonal, waypoints, portas, grade/snap, alinhamento, distribuição, auto-layout com desfazer, zoom/pan
- Calculadora científica com teclado, histórico, Ans/memória, DEG/RAD (mathjs)
- Conversor de unidades ampliado (SI + elétricas + temperatura)
- Roadmap oficial da família 0.5.x / I Atlas (somente planejamento)

### Adicionado
- Construtor de gráficos (funções, tabela, dispersão, barras, salvar/exportar)
- Migração `006_phase045.sql` (`saved_graphs`)

### Preservado
- Dados, atlas-ai-v1, biblioteca PDF, identidade visual

## 0.4.1 — 2026-12-01 — Hotfix mapas mentais e PDF

### Corrigido

- **Mapas mentais**: criação por duplo clique na posição, edição imediata de texto, nós livres, arraste estável, arestas selecionáveis/apagáveis (Delete + menu), reconexão, estilo por nó (cores/forma), contraste e espessura de ligações, persistência completa do grafo
- **Biblioteca PDF**: visualizador não fica mais em tela azul vazia com caminhos locais Windows; erros explícitos para CORS/URL/arquivo ausente

### Adicionado

- **Importar PDF** copia o arquivo para `app_data/library/` (persiste após reinício mesmo se o original mudar de pasta); no browser usa IndexedDB
- Visualizador com loading, voltar, páginas, zoom e contagem (pdf.js) para arquivos importados; URLs https embutidas quando o site permite

### Preservado

- Identidade visual, dados existentes, Central de IA / atlas-ai-v1 / hierarquia acadêmica sem mudanças de roadmap

### Limitações

- URLs de sites que bloqueiam iframe/CORS ainda falham — use Importar PDF
- Roadmap suspenso nesta versão (só hotfix)

## 0.4.0 — 2026-12-01 — Active Learning Update

### Adicionado

- **Símbolo oficial** do Atlas (branding/, ICO/PNG, ícones Tauri, sidebar, favicon)
- **Seta de voltar** contextual nas páginas internas
- **Navegação contínua** entre aulas (anterior/próxima, progresso, salvar e avançar)
- **Auto Em estudo** ao abrir conteúdo “Não iniciado” (com desfazer)
- **Caderno de Dúvidas**: seleção no editor, marcações, página dedicada, prompts IA
- **Edição rápida** de nome/cor da disciplina (lápis)
- **Biblioteca acadêmica** com visualizador por URL/arquivo
- **Mapas mentais** interativos (nós, ligações, persistência)
- **Ferramentas de engenharia** (calculadora, unidades, bases, constantes)
- **Semestres e notas** com médias ponderadas
- Migração `005_phase40.sql` (dúvidas, biblioteca, mapas, erros, simulados, notas, `started_at`)

### Alterado

- Roadmap Fase 3 (expansão acadêmica) marcada como entregue em 0.4.0
- Central de Ajuda e Novidades atualizadas

### Preservado

- Temas, widgets, lixeira, Central de IA com destino hierárquico (0.3.6)
- Compatibilidade `atlas-ai-v1` e atualizador in-app

### Limitações conhecidas

- Visualizador PDF depende de URL/caminho acessível (anotações densas/OCR ficam para depois)
- Cache de ícones do Windows pode exigir limpeza manual após instalar
- Projetos acadêmicos avançados e sync entre dispositivos permanecem no roadmap futuro

## 0.3.6 — 2026-11-30 — Destino hierárquico na Central de IA

### Adicionado

- Separação **O que produzir** × **Onde adicionar** na Central de IA
- Seletores hierárquicos Curso → Disciplina → Unidade → Conteúdo, dinâmicos por modalidade
- Personalização do **pacote completo de estudo** com checkboxes de materiais
- Prompt gerado com destino, IDs reais, materiais selecionados e instruções anti-duplicação
- Campo opcional `destination` (e IDs em subject/content) no contrato `atlas-ai-v1`
- Prévia de importação com **correção de destino** sem regenerar o JSON
- Importador (browser + Rust) prioriza IDs do destino; merge append sem sobrescrever materiais

### Alterado

- Modalidades ampliadas (anotações, resumos, fórmulas, exemplos, tarefas, plano, complementação…)
- Associação por nome passa a respeitar o curso/disciplina de destino (homônimos em cursos distintos)

### Preservado

- Compatibilidade com JSONs `atlas-ai-v1` anteriores sem `destination`
- Progresso, anotações e exercícios existentes

## 0.3.5 — 2026-11-30 — Refinamento e Integração

### Corrigido / aprofundado (pós-lançamento na mesma versão)

- Reordenação de conteúdos com `position` persistente (migração `004`)
- Comparação visual IA × edição do usuário (manter / acrescentar / substituir)
- Editor de fórmulas com MathLive (montagem visual + presets + opção avançada)

### Adicionado

- **Contrato centralizado `atlas-ai-v1`**: esquema, validação Zod e geração de prompts a partir da mesma fonte (`atlasContract` + `atlasFormat`)
- **Modos de geração na Central de IA**: curso, disciplina, unidade, conteúdo, pacote completo, somente exercícios/flashcards/resumos/fórmulas, complementar conteúdo
- **Prévia de importação em árvore** com seleção de seções e aviso de conflitos por nome
- **Importação hierárquica**: cursos → períodos → disciplinas → unidades → conteúdos → materiais, com reutilização por nome e criação de `*_ai_md`
- **Página própria de unidade** (`/units/:id`) com objetivos, conteúdos, progresso e navegação hierárquica
- **Editor visual TipTap** na Central de Estudos (anotações, resumo, fórmulas, exemplos) com inserção de fórmulas por presets
- **Comentário da IA** recolhível (preserva original importado; edições do usuário são a fonte principal)
- **Lixeira** com restauração e exclusão definitiva (conteúdos, unidades, exercícios, flashcards, planos)
- **Exclusão em massa** no Banco de Exercícios (seleção, filtrados, por disciplina)
- **Arquivar / exclusão múltipla** de planos de estudo (sem apagar conteúdos)
- Migração versionada `003_phase35.sql` (soft-delete, unidades enriquecidas, campos de origem IA)

### Alterado

- Widgets do painel: prévia de destino, empurrão de colisões sem compactação forçada (espaços vazios preservados)
- Tutoriais da Central de Dúvidas alinhados à interface 0.3.5
- Mensagens de erro com opção de copiar detalhes técnicos (Central de Estudos)
- Interface acadêmica sem jargão técnico desnecessário

### Preservado

- Compatibilidade com pacotes `atlas-ai-v1` existentes
- Temas, identidade visual, atualizador, flashcards e histórico de estudos

## 0.3.1 — 2026-11-30

### Corrigido

- Build do Release: import `Serialize` em `list_incorrect_attempts`

## 0.3.0 — 2026-11-30

### Adicionado

- **Grade de widgets reformulada**: arrastar fluido, prévia da posição, reorganização automática dos vizinhos, redimensionamento e persistência do layout (incluindo com rolagem)
- **Cores de domínio** globais: Não iniciado (cinza), Em estudo (azul), Precisa de revisão (âmbar), Compreendido (verde), Dominado (violeta) — com texto + cor em todo o app
- **Exclusão de planos de estudo** com confirmação (preserva disciplinas, conteúdos e anotações)
- **Caderno de erros**: lista tentativas incorretas, filtros e marcação de revisado
- **Simulados**: sessão cronometrada a partir do banco de exercícios

### Alterado

- Removidos rótulos técnicos desnecessários da interface (Markdown/LaTeX/SM-2 etc. na UI); formatação e fórmulas continuam funcionando
- Publicação contínua via GitHub Actions documentada como fluxo padrão do atualizador
- Roadmap e página Novidades atualizados

## 0.2.1 — 2026-11-30

### Alterado

- Marca do Atlas na barra lateral: ícone do app no lugar da letra "A" (teste do atualizador)

## 0.2.0 — 2026-11-30

### Adicionado

- **Atualizador integrado** (Tauri Updater) em Configurações → Atualizações: verificação, download com progresso, instalação, reinício, histórico e verificação automática
- **Widgets 2.0**: modo de edição, biblioteca em pt-BR, arrastar/redimensionar, ocultar/restaurar, widgets personalizados seguros, persistência em `dashboard_items`
- **Flashcards**: baralhos, editor, import/export, revisão espaçada, histórico no SQLite
- **Estatísticas**: indicadores reais, gráficos, filtros por disciplina e período, estados vazios honestos
- **Central de dúvidas**: tutoriais offline, FAQ, pesquisa, ajuda contextual, visita guiada do painel
- **Novidades e próximas atualizações** (`/whats-new`)
- Melhorias na **Central de IA**: fluxo em 9 passos, exemplos, mais modelos de prompt, importação real de flashcards
- Migração versionada `002_phase2.sql` com preservação do layout legado
- Documentação `docs/UPDATES.md` (publicação assinada em GitHub Releases)
- i18n centralizado em `src/i18n/pt-BR.ts`

### Alterado

- Removido “Em breve” de Flashcards e Estatísticas (agora módulos ativos)
- Roadmap atualizado com próximos módulos planejados
- Versão do app: `0.2.0`

### Segurança

- Chaves privadas de assinatura fora do repositório (`.secrets/`, `*.key` no `.gitignore`)
- Updater valida assinatura com pubkey embutida

## 0.1.0 — 2026-11-30

### Adicionado

- Aplicativo Atlas (Tauri 2 + React + SQLite)
- Dashboard com widgets configuráveis
- Módulos: Acadêmico, Central de estudos, Exercícios, Planejamento, Central de IA, Backup, Configurações
- Formato de importação `atlas-ai-v1`
- Exportação JSON / Markdown / CSV e backup do banco
- Temas escuro (padrão) e claro
- Pesquisa global (`Ctrl+K`)
- Testes de domínio (médias, planos, schema IA)
- Documentação de arquitetura, banco, build e roadmap
