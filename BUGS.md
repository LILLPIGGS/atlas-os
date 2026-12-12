# BUGS.md — Registro de problemas do Atlas

Fonte: auditoria técnica de 2026-12-02 (Claude) + achados da Fase 0. Base de código auditada: `e5aceb1` (0.5.2.2).

**Legenda**
- **Prioridade:** P0 crítico · P1 alto · P2 médio · P3 baixo
- **Confirmação:** *Confirmado* (evidência no código/teste) · *Potencial* (hipótese ainda não reproduzida)
- **Estado:** `Pendente` · `Corrigido (testes)` = corrigido e coberto por testes automatizados, **ainda não validado no app** · `Parcial` · `Validado` = confirmado no aplicativo real

Ao mudar um estado, registre a evidência e a branch/commit. Novos problemas recebem o próximo ID livre.

## Atlas 0.6.0 — Release Candidate final + Mini Atlas (2026-12-12, `main` local, Claude, sem commit)

Estados atualizados (evidência: testes nomeados; **nenhum validado no app desktop** nesta rodada):

> **Atualização, 2026-12-12 10:15–10:22 (Atlas Test b12 instalado):** cenário do Mini Atlas (TESTING §4f), passos
> 1–22 **aprovados no desktop** depois da atualização b11 → b12, mais arrastar e redimensionar com o mouse real. ATL-079
> e ATL-082 não se repetiram no uso real (edições alternadas nas duas telas, banco igual aos dois editores). O passo 23
> foi feito sem rede com a sessão expirada e, às 11:42, de novo com a conta **conectada**: passou ("Offline", salva e
> volta a "Conectado" sozinho). O passo 24 não foi executado. Por isso o Mini Atlas continua **não validado**. O Auth
> do Supabase respondeu HTTP 526 por cerca de 1 h; isso é do servidor, e o Atlas mostrou a mensagem certa. Nenhum bug novo. A "Sessão expirada" depois da atualização vem da ATL-071: a b10 não gravava a sessão
> no cofre do Windows.

- **ATL-010 (P1):** `save_text_file` gravava em qualquer caminho → `save_text_file_as` com diálogo nativo, recusa a
  pasta de dados do Atlas e extensões desconhecidas. **Corrigido (testes)** `atl010_export_refuses_app_data_and_unknown_extensions`.
- **ATL-056 (P2) / ATL-066 (P3):** instância única por canal. **Corrigido (testes)** `atl056_second_instance_of_the_same_channel_is_refused`.
- **ATL-063 (P2):** **Parcial** — WebView sem `fs`, `asset://` vazio, arquivos sensíveis cobertos
  (`atl063_*`). Continua lógico: sem criptografia em repouso (decisão, documentado em `docs/ACCOUNTS_SECURITY.md`).
- **ATL-064 (P3):** fila de revogação no cofre. **Corrigido (testes)** `atl064_offline_sign_out_is_revoked_when_the_connection_returns`,
  `atl064_sign_out_after_an_offline_start_queues_the_stored_session`.
- **ATL-065 (P3):** apagar dados locais da conta excluída (opcional, no próximo início). **Corrigido (testes)**
  `atl065_deleted_account_local_data_is_erased_only_when_asked` + `account.ui.test.tsx`.
- **ATL-067 (P2, potencial):** exclusão no Supabase hospedado — **Pendente**: não testado no projeto real nesta rodada
  (roteiro §4e passo 13). Bloqueia ligar `ATLAS_ACCOUNTS_ENABLED`.
- **ATL-068 (P3):** limites de e-mail do SMTP padrão — **Parcial**: `rate_limited` e `email_address_not_authorized`
  com mensagens claras (CUR-002); a solução é SMTP próprio (configuração do projeto, fora do código).
- **ATL-069, ATL-070:** inalterados (Pendente).
- **CDX-001, 002, 003, 005, 006, 007, 008, 009, 011, 013; CUR-001, 002, 003, 005, 010, 011:** **Corrigido (testes)** —
  testes `cdx0NN_*`/`cur0NN_*` no Rust e `account.ui.test.tsx`, `LocalDataBanner.test.tsx`, `devcenter.test.ts`.
- **ATL-077 (P1, confirmado — novo):** o importador aceitava `contentId`/`unitId`/refs inventados pela IA e podia
  gravar parte do pacote. Agora todos os IDs são validados antes de gravar; pacote com ID desconhecido é recusado
  inteiro. **Corrigido (testes)** `rc060_unknown_ids_from_the_ai_are_refused_before_writing`,
  `rc060_destination_ids_must_exist_and_be_coherent`, `rc060_package_selection_without_subject_uses_one_subject_only`.
- **ATL-078 (P2, confirmado no navegador — Mini Atlas):** "Explicar com a IA" com a Central de IA já montada (aba
  mantida viva) não preenchia a pergunta: `AiHubPage` lia o rascunho só ao montar. **Corrigido (testes)** —
  `AiHubPage.prefill.test.tsx` "um rascunho novo substitui o campo; nada é enviado"; conferido no modo navegador.
- **ATL-079 (P2, confirmado em teste — Mini Atlas):** o aviso de conflito (texto alterado por fora com edição
  pendente) aparecia só na tela que recarregou; a outra tela da mesma anotação não sabia. O conflito agora fica na
  fila compartilhada. **Corrigido (testes)** `ContentPage.miniSync.test.tsx`.
- **ATL-080 (P3, confirmado no navegador, preexistente):** o aviso "Estado alterado automaticamente…" do
  `ContentPage` continua visível depois de trocar de conteúdo na mesma rota. **Pendente.**
- **ATL-081 (P3, potencial, visto uma vez no navegador):** a barra lateral destacou "Painel" numa rota de conteúdo.
  **Pendente** (não reproduzido de novo).
- **ATL-082 (P3, confirmado em teste — Mini Atlas):** "Anotar" com a aba "Enviar para anotação" já aberta mostrava o
  trecho anterior. **Corrigido (testes)** `MiniAtlas.ui.test.tsx` "Anotar leva o trecho ao Mini…".

## Atlas 0.5.5 — Exercícios e Estabilidade (2026-12-10, `main` local, Claude, sem commit — não publicada, incorporada à 0.6.0)

Correções das auditorias pré-release de 2026-12-10 (Codex: reprovado; Cursor: aprovado com ressalvas) que entram no
Stable 0.5.5. As contas (0.6.0) ficaram no Atlas Test; os achados delas seguem pendentes (lista no fim desta seção).
Todos os itens abaixo têm teste que falha antes e passa depois; nenhum foi validado no app ainda.

- **ATL-071 (P1, confirmado — CDX-004):** `keyring` 3 sem o recurso `windows-native` usa o armazenamento *mock*
  (vale só dentro do objeto `Entry`). Desde a 0.5.0.1 as chaves de IA "gravavam" sem erro, o arquivo de reserva era
  apagado e a chave sumia ao fechar o Atlas; a sessão da conta (0.6.0) também não persistia. Correção:
  `features = ["windows-native"]` e `keyring_store` relê por uma nova `Entry` antes de apagar a reserva.
  Testes `atl071_*` (secrets.rs, session.rs). Consequência: quem tinha chave cadastrada precisa cadastrá-la uma vez.
- **ATL-072 (P2, confirmado — CDX-010):** `create_backup` copiava só o arquivo principal (sem o WAL) e dois backups
  no mesmo segundo tinham o mesmo nome. Agora `VACUUM INTO` sob o lock do banco, nome único e `integrity_check`.
  Testes `cdx010_*` (backup.rs).
- **ATL-027 → Corrigido (testes):** `restore_backup` removido do host e do `invoke_handler`; a tela Backup orienta a
  restauração com o Atlas fechado (`BackupPage.test.tsx`).
- **ATL-073 (P2, confirmado — CDX-012):** filtro por conteúdo da lista de exercícios e das sessões olhava só
  `exercises.content_id`; exercícios vinculados por `material_links` contavam nas estatísticas mas não apareciam.
  Agora usa `EXERCISE_COVERAGE_SQL` (`cdx012_content_filter_includes_linked_exercises`).
- **ATL-074 (P3, confirmado — CDX-016):** "Todos os conteúdos" com mais de 40 gerava um prompt que o importador
  recusaria depois. A tela avisa e bloqueia a cópia (`selectionLimitMessage`, teste de UI).
- **ATL-075 (P3, confirmado — CDX-017/CUR-004):** "Desempenho por conteúdo" ignorava o período da tela
  (`cdx017_content_performance_respects_the_period`).
- **ATL-076 (P3, confirmado — CDX-015/CDX-018):** "Exportar JSON completo" omitia PDFs, mapas mentais, conversas da
  IATLAS e simulados; cancelar o diálogo de salvar caía no download do navegador (`BackupPage.test.tsx`).
- **CDX-019/CUR-008 (processo):** o workflow de release passa a rodar `check:stable-bundle` e falha se houver
  variável de Supabase na build Stable.

Pendentes para a 0.6.0 (contas, só no Atlas Test): CDX-001, 002, 003, 005, 006, 007, 008, 009, 011, 013, 014;
CUR-001, 003, 005, 006, 010, 011; ATL-010, 056, 063–070. Relatórios na conversa de 2026-12-10 (resumo no HANDOFF).

## Atlas 0.6.0 — Account & Authentication (2026-12-09, `main` local, Claude, sem commit)

Limitações e riscos conhecidos da primeira versão das contas. Nenhum é regressão de código publicado; os problemas
achados durante o desenvolvimento e já corrigidos estão em `docs/ACCOUNTS_SECURITY.md` §3. Arquitetura em
`docs/ACCOUNTS.md`.

- **ATL-063 (P2, limitação de projeto):** o isolamento entre contas no mesmo PC é lógico. Pastas, banco, chaves de
  IA e rascunhos são separados e as pastas dos outros perfis são proibidas em `asset://` e no plugin `fs`, mas
  quem tem a mesma conta do Windows lê os arquivos de qualquer perfil, sem criptografia em repouso. O escopo
  `fs:default`/`asset://` ainda cobre `$APPDATA` (o arquivo `atlas.db` do modo local não é bloqueado para uma conta).
  Proposta: escopos por perfil definidos na partida e, se pedido, criptografia (SQLCipher) por conta.
- **ATL-064 (P3):** sair sem internet apaga o token do cofre local, mas não revoga a sessão no servidor; ela
  continua válida até expirar. Proposta: guardar a revogação pendente e enviá-la quando a conexão voltar.
- **ATL-065 (P3):** depois de excluir a conta, a pasta local dela fica no disco (decisão: nada destrutivo sem
  recuperação). Não abre mais, mas não há botão para apagar. Proposta: "Apagar dados deste computador" com
  confirmação, numa versão seguinte.
- **ATL-066 (P3, potencial):** sem instância única (ATL-056), duas janelas do mesmo canal podem ficar em perfis
  diferentes depois de uma troca de conta numa delas; o `registry.json` é gravado de forma atômica, mas a última
  gravação vence. Some com ATL-056.
- **ATL-067 (P2, potencial):** `delete_my_account` apaga em `auth.users` com o papel dono da função (`postgres`).
  Funciona no Postgres local (PGlite); no projeto hospedado depende da permissão desse papel. Validar no roteiro
  `TESTING.md` §4e, passo 12; se falhar, a alternativa é uma Edge Function com a chave secreta no servidor.
- **ATL-068 (P3):** com o SMTP padrão do Supabase, os modelos de e-mail não são editáveis: o link de confirmação e o
  de recuperação levam o navegador à Site URL (por padrão uma página que não abre). A confirmação funciona assim
  mesmo; a recuperação pede para colar o endereço no Atlas. Com SMTP próprio, o código numérico resolve.
- **ATL-069 (P3, confirmado no Atlas Test b10):** o campo "URL do projeto" recusa a "API URL" que o painel do
  Supabase mostra em Project Settings › Data API (`https://<ref>.supabase.co/rest/v1/`); só aceita o endereço base.
  A mensagem explica, mas a confusão é provável. Proposta: aceitar e remover o sufixo `/rest/v1` (e `/auth/v1`).
  Não afeta o Stable, que recebe a configuração embutida.
- **ATL-070 (P2, potencial — 1 ocorrência no Atlas Test b10):** no primeiro cadastro no projeto real, com um único
  e-mail de confirmação e um único clique, o navegador chegou a `#error=access_denied&error_code=otp_expired`.
  Hipótese principal: um verificador de links (antivírus/pré-visualização) abriu o link antes do usuário e consumiu
  o token; o usuário seguiu e entrou depois. Não reproduzido. Contorno no app: "Já confirmei — entrar" e
  "Reenviar" + colar o link sem clicar. Correção definitiva: código numérico no e-mail (exige SMTP próprio, ATL-068).

## Atlas 0.5.3 — Developer Edition (2026-12-04, `main` local, Claude, sem commit)

Achados da validação da build 1 do Atlas Test no desktop (detalhes e evidências em `TESTING.md` §5).

- **ATL-056 (P2, preexistente):** o Atlas não usa instância única. Um segundo clique no atalho abriu outro
  `atlas-test.exe` sobre o mesmo banco e a mesma pasta do WebView2. O SQLite em WAL tolera, mas as duas
  interfaces têm caches e filas de gravação independentes (risco de uma sobrescrever a outra). O mesmo vale para o
  Atlas Stable. **Não corrigido nesta entrega** para não mudar o comportamento do Stable sem decisão. Proposta:
  `tauri-plugin-single-instance` (o bloqueio é por identificador, então Stable e Test continuam rodando juntos).
- **ATL-057 (P3):** quatro exibições erradas no Developer Center. Corrigidas com regressões em
  `src/features/devcenter/devcenter.test.ts` (as duas do monitor falham sem a correção) e
  `devcenter::readiness::approval_time_is_human_readable`.
- **ATL-058 (P3):** o WebView2 compartilha um processo de navegador por pasta de dados; com duas instâncias, os
  filhos ficam sob a primeira. Com uma instância só, a árvore é medida inteira. Some junto com ATL-056.

### Renderização matemática (2026-12-06, Claude)

- **ATL-059 (P1):** fórmulas de materiais atlas-ai-v1 apareciam com `$`, `$$`, `\frac`, `\lim` crus. Causas
  reproduzidas em teste:
  1. Anotações, resumos, fórmulas e exemplos abrem no editor visual (TipTap). O Markdown ia para o `marked`, que não
     conhece `$…$`: a fórmula ficava como texto, `\,` virava `,`, `\(` virava `(` e `x_1 … y_1` virava itálico. O
     botão "Fórmula" do editor também inseria texto `$…$` em vez de um nó de fórmula.
  2. Alternativas, títulos de exercícios, lista de flashcards, dúvidas, registro de erros, mapas mentais e a prévia
     de importação mostravam o texto puro, sem renderizador.
  3. O renderizador de leitura tratava `R$ 10,00 e R$ 20,00` como fórmula e não aceitava `\(…\)`/`\[…\]`.
  4. JSON com LaTeX de barra única: `\lim`/`\sqrt` tornavam o JSON inválido; `\frac`/`\theta`/`\beta` viravam
     caracteres de controle (form-feed, TAB, backspace) e a fórmula perdia o comando.
  O armazenamento não tinha defeito: o banco guarda o LaTeX byte a byte (teste Rust
  `latex_survives_import_storage_and_reload_byte_for_byte`). Correção em `src/lib/mathMarkdown.ts`,
  `src/lib/mdBridge.ts`, `SafeMarkdown`/`MathText` e telas; 23 regressões falham no código anterior.
  Na validação da b4, a fórmula em bloco do editor saía no estilo de texto (o `Mathematics` repassava as opções do
  KaTeX sem `displayMode`); corrigido com `InlineMath`/`BlockMath` configurados à parte
  (`VisualEditor.math.test.tsx`, falha sem a correção).
- **ATL-060 (P1, preexistente, achado na validação):** alternativas sem `id` → todas destacadas ao escolher uma e
  correção pela primeira. `parseOptions` (em `sessionRunner.ts`) atribui A, B, C… na leitura, mantém ids válidos
  e troca repetidos; usado pela sessão de estudo e pela página do exercício. `exerciseOptions.test.ts` falha sem a
  correção.
- **Validação no Atlas Test b5 (2026-12-06):** bloco de Bhaskara em destaque e centralizado no editor; alternativa
  "1/2" escolhida sozinha, avaliada como incorreta, resolução renderizada. Resta: a lista de resultados da busca
  global (Ctrl+K) ainda mostra o título do exercício com LaTeX cru (`[MAT] Limite $\lim_{x \to 2}$`) — corrigido na b6 (`TopBar` usa `MathText`; `TopBar.math.test.tsx` falha sem a correção).
- **ATL-061 (P3, preexistente, achado na validação da b6):** no Painel, os cartões cobriam a lista da busca global.
  Cabeçalho em `z-40` (acima do `WidgetGrid`, até `z-30`; abaixo de modais `z-50` e toasts `z-[60]`).
- **ATL-062 (P1, preexistente, relatado pelo usuário em 2026-12-07):** o importador atlas-ai-v1 recusava como
  "JSON inválido" um pacote válido com exemplo de código Markdown nas strings (` ```python … ``` `). A regra que
  desembrulha respostas cercadas por ` ```json ` procurava a primeira cerca em qualquer lugar do texto e lia só o
  trecho de Python. Agora `parsePastedAtlasJson` (`src/domain/atlasPaste.ts`) tenta o texto inteiro primeiro e, se
  falhar, vai da primeira à última cerca. `atlasPaste.test.ts`: 4 dos 6 testes falham com a lógica antiga.

## Revalidação técnica final — 0.5.2.6 (2026-12-03, `main` local, Codex)

**Aprovada com ressalvas para revisão funcional e preparação da distribuição controlada.** No candidato isolado,
as regressões de perda de anotação e de marcações ao reabrir foram corrigidas. A assinatura de produção segue
pendente para distribuição pública. ATL-038 permanece parcial até o diagnóstico na cópia autorizada do acervo afetado.

- **ATL-050 (P1):** a navegação rápida podia criar duas filas para o mesmo ID. A mudança de prioridade regravava
  os campos de anotação a partir de um retrato anterior. Uma resposta tardia do domínio podia deixar a próxima
  página em “Carregando…”. Falha simultânea no banco e no armazenamento de rascunhos afirmava que havia uma
  cópia local. Cobertura negativa e correções em `ContentPage.autosave.test.tsx` e `closeGuard.test.ts`, com
  verificação no desktop dos caminhos de gravação e recuperação. Em falha de espaço, o aviso distingue ausência
  de rascunho. Cópias de recuperação de conteúdos excluídos definitivamente não são removidas por prazo.
- **ATL-051 (P2):** revalidado no desktop para exercícios e flashcards simultâneos com dois conteúdos. A abertura
  de fixture com esquema 010 aplicou a 011, preservou o histórico e passou em verificações de integridade.
- **ATL-052 (P2):** as rotinas de apresentação cortavam o 16º algarismo de inteiros seguros, mesmo com o selo
  “Exato”. O teste novo verifica os dígitos e o TeX. Inteiros fora da faixa segura não recebem o selo.
- **ATL-053 (P2):** pergunta longa recuperou o trecho correto. Também passaram acentos, localização por
  trecho/página, dois documentos e tópico ausente, com citações.
- **ATL-038 (P1):** o diagnóstico deixava gravável uma conexão que já estava em `query_only`. O teste reproduziu o
  efeito e a correção preserva o modo anterior. A interface confirmou vínculo cruzado, sem modificar o registro.
- **ATL-054 (P3):** classificação revalidada automaticamente e cadeia isolada de atualização revisada por
  evidência anterior, sem nova instalação nesta rodada.

## Correções pós-auditoria — 0.5.2.6 (2026-12-03, `main` local, Claude)

**Pronto para nova auditoria, com ressalvas.** Não está pronto para distribuição. ATL-050, ATL-051, ATL-052 e ATL-053
foram reproduzidos antes da correção, corrigidos com testes de regressão e, exceto ATL-051, conferidos no aplicativo
desktop de teste em perfil descartável. ATL-054 surgiu no teste de atualização assinada e foi corrigido. ATL-038
ganhou um diagnóstico somente leitura, que ainda precisa rodar numa cópia autorizada do acervo afetado. Nenhuma
correção automática foi feita. A atualização 0.5.8 → 0.5.9 foi validada de ponta a ponta com **chaves de teste**.
Falta a validação com a chave de produção (só no GitHub Actions). Detalhes em [`TESTING.md`](TESTING.md#5-resultados-registrados)
e na seção "Correções pós-auditoria" abaixo.

## Estado da auditoria independente — 0.5.2.6 (2026-12-03, `main` local)

**Bloqueada para distribuição** (situação antes das correções acima). A rodada independente confirmou o
mecanismo de ATL-038 em SQLite de teste e fechou novas entradas pelo CRUD. A correspondência com o acervo afetado
segue pendente. ATL-046 foi corrigido com regressões simuladas. ATL-050 e a atualização assinada de ponta a ponta
seguiam pendentes. Veja os testes e o smoke parcial em [`TESTING.md`](TESTING.md#5-resultados-registrados) e os
achados ATL-042 a ATL-053 abaixo.

## Registro da implementação — 0.5.2.6 Study Flow & Stability (2026-12-02, `main` local, sem push)

> **Implementada e testada automaticamente na `main` local. NÃO validada no aplicativo real e NÃO publicada.**
> Próximos passos: revisão (Codex, depois Cursor) → roteiro manual do `TESTING.md` §4c no executável de teste (usuário).

| Verificação (`main` local, Node 26, Windows 11) | Resultado |
|---|---|
| `npm test` (Vitest) | 313/313 aprovados (39 arquivos) |
| `cargo test --locked` | 67/67 aprovados |
| `tsc --noEmit` | Sem erros |
| `cargo clippy --all-targets` | Nenhum aviso novo (3 preexistentes: `backup.rs` ×2, `documents.rs`) |
| Testes de regressão rodados sem a correção | Falharam: ATL-017 (migração parcial), ATL-038 (Rust e interface), ATL-040 (marcas sobrepostas) |
| Validação no app real | **Não realizada** |

- **Corrigidos (testes) nesta versão:** ATL-011, ATL-017, ATL-039, ATL-040, ATL-041
- **Parcial:** ATL-038 (causa provável corrigida e coberta por testes; não reproduzido com o banco do usuário)
- **Continuam pendentes:** ATL-013, ATL-018 (índice), ATL-019 e os demais das Fases 1–3

## Estado oficial — 0.5.2.5 Intelligence & Stability Hotfix (2026-12-02, `claude/iatlas-0525` integrada à `main` local, sem push)

> **A 0.5.2.5 reconstrói a recuperação e a montagem de respostas da IATLAS e corrige a exibição de HTML literal. Foi
> validada só por testes automatizados (com acervo sintético). NÃO foi validada no aplicativo real com o acervo do
> usuário.** Próximos passos: revisão (Cursor/Codex) → roteiro manual do `TESTING.md` no executável de teste (usuário).

| Verificação (worktree `iatlas-0525`, Node 26, Windows 11) | Resultado |
|---|---|
| `npm test` (Vitest) | 128/128 aprovados (23 arquivos) |
| `cargo test --locked` | 37/37 aprovados (6 novos em `document_search.rs`) |
| `tsc --noEmit` | Sem erros |
| `cargo clippy --all-targets` | Nenhum aviso novo (3 preexistentes) |
| Testes novos rodados na base `3e37d74` (antes) | 18 de 31 falharam (17 da IATLAS + 1 de renderização); a pergunta do relato respondia com "Uso da vírgula" e tags `<h2>`/`<p>` literais |
| Validação no app real | **Não realizada** |

- **Corrigidos (testes) nesta versão:** ATL-008, ATL-023, ATL-025, ATL-034, ATL-035, ATL-036, ATL-037
- **Parcial:** ATL-018 (busca nos PDFs por relevância e sem acentos; continua lendo todos os trechos a cada pergunta, sem índice)
- **Registrado para 0.5.2.6:** ATL-038 (unidade não mostra os conteúdos)
- **Continuam pendentes:** ATL-013 (a IATLAS acadêmica deixou de usar os vetores por hash; a busca vetorial segue morta) e ATL-019 (uma chamada IPC por disciplina)

## Estado oficial — Fase 0 (2026-12-02, integrada à `main` local em `15166af`, sem push)

> **A Fase 0 foi implementada, integrada à `main` local e validada por testes automatizados, mas ainda NÃO foi
> validada no aplicativo real. O Atlas ainda não deve ser considerado estável.** Próximos passos: revisão independente
> (Codex) → correções restantes → roteiros manuais no app (usuário) → revisão de integração (Cursor).

Resultados na pasta principal depois da integração (Node 26.13.1, Windows 11):

| Verificação | Resultado |
|---|---|
| `cargo test --locked` | 31/31 aprovados |
| `npm test` (Vitest) | 79/79 aprovados (20 arquivos, apenas de `src/`; sem variáveis de ambiente) |
| `tsc --noEmit` | Sem erros (depois do `npm ci`) |
| `npm run build` | Aprovado |
| `cargo clippy --all-targets` | Nenhum aviso novo; 3 avisos preexistentes (`backup.rs:1034`, `backup.rs:1427`, `documents.rs:13`) |
| Problemas catalogados | 32 (ATL-001 a ATL-031 + ATL-033, encontrado na integração) + 1 melhoria pendente (ATL-032) |
| Validação no app real | **Não realizada** |

- **Corrigidos (testes):** ATL-001, 002, 003, 005, 006, 007, 031, 033
- **Parciais:** ATL-004, 020, 021, 022
- **Pendentes:** ATL-008 a 019, 023 a 030, 032
- **Bloqueador da próxima publicação:** **ATL-011** (esquema de versões), além da validação da Fase 0 no app real.

## Visão geral

| ID | P | Confirmação | Problema | Fase | Estado |
|---|---|---|---|---|---|
| ATL-001 | P0 | Confirmado | `redact_secrets` entra em panic com UTF-8 (acentos), corrompe e trunca texto | 0 | Corrigido (testes) |
| ATL-002 | P0 | Confirmado | Mutex do SQLite envenenado após um panic inutiliza todo o banco | 0 | Corrigido (testes) |
| ATL-003 | P0 | Confirmado (panic) / inferido (encerramento) | App fecha ao enviar mensagem: `log_ai_error` com acento → panic no thread da UI | 0 | Corrigido (testes) |
| ATL-004 | P1 | Confirmado | Extração de PDF e outros trabalhos pesados no thread principal | 0 | Parcial |
| ATL-005 | P1 | Confirmado | Chat fica preso em "busy" se criar conversa/gravar mensagem falhar | 0 | Corrigido (testes) |
| ATL-006 | P1 | Confirmado | Remover PDF falha em silêncio; item some sem poder restaurar | 0 | Corrigido (testes) |
| ATL-007 | P1 | Confirmado | Job de PDF preso em "processing"; indexação sem transação | 0 | Corrigido (testes) |
| ATL-008 | P1 | Confirmado | Formatação confusa das respostas (classes `prose` sem plugin; motor local) | 1 | Corrigido (testes) — 0.5.2.5 |
| ATL-009 | P1 | Confirmado | "Interromper" não funciona no desktop; sem timeout nos provedores | 1 | Pendente |
| ATL-010 | P1 | Confirmado | `save_text_file` grava em qualquer caminho do disco | 2 | Corrigido (testes) na 0.6.0 RC — `save_text_file_as` |
| ATL-011 | P1 | Confirmado | Esquema de versões (semver 0.5.x × rótulo 0.5.2.x) e versão fixa no código — causa da tela de Atualizações errada | 1 | Corrigido (testes) — 0.5.2.6 |
| ATL-012 | P2 | Confirmado | Streaming quebra caracteres UTF-8 entre pedaços (`from_utf8_lossy`); erros/stop_reason ignorados | 1 | Pendente |
| ATL-013 | P2 | Confirmado | Busca vetorial morta (`vectorIndex.ts` sem uso); `LIMIT 200` sem ORDER BY | 3 | Pendente |
| ATL-014 | P2 | Confirmado | Linux/macOS: `replace('/', '\\')` quebra caminhos | 3 | Pendente |
| ATL-015 | P2 | Confirmado | Escopo asset `$APPDATA/**` expõe banco e chave mestra; permissões `fs:*` sem uso | 2 | Pendente |
| ATL-016 | P2 | Confirmado | Proteção fraca contra prompt injection; PDF no prompt de sistema | 2 | Pendente |
| ATL-017 | P2 | Confirmado | Migrações não atômicas (`ALTER TABLE` em 009) podem impedir o app de abrir | 3 | Corrigido (testes) — 0.5.2.6 |
| ATL-018 | P2 | Confirmado | Índice inútil em `document_segments(content)`; LIKE sem relevância; `lower()` só ASCII | 3 | Parcial — 0.5.2.5 (BM25 sem acentos; falta índice) |
| ATL-019 | P2 | Confirmado | N+1 chamadas IPC por mensagem do chat | 3 | Pendente |
| ATL-020 | P2 | Confirmado | Ambiente local: `node_modules` desatualizado; Vitest falha no Node ≥ 25 (webstorage) | — | Parcial (falta fixar o Node 22) |
| ATL-021 | P3 | Confirmado | Erros do Rust (string) perdidos por `e instanceof Error` | 1 | Parcial |
| ATL-022 | P3 | Confirmado | Chamadas `void api.x()` sem `catch`; sem handler de `unhandledrejection` | 1 | Parcial |
| ATL-023 | P3 | Confirmado | Mensagem do usuário só aparece quando a resposta termina | 1 | Corrigido (testes) — 0.5.2.5 |
| ATL-024 | P3 | Confirmado | Iframe de URL externa sem `sandbox` | 2 | Pendente |
| ATL-025 | P3 | Confirmado | `excerpt()` remove `_*[]()` e corrompe fórmulas no contexto da IA | 1 | Corrigido (testes) — 0.5.2.5 |
| ATL-026 | P3 | Confirmado | Importação sem limite/cabeçalho `%PDF`; dev server com `host:true` | 2 | Pendente |
| ATL-027 | P1 | Potencial | `restore_backup` renomeia por cima do banco aberto (falha no Windows / risco de corrupção) | 3 | Corrigido (testes) na 0.5.5: comando removido, restauração com o Atlas fechado |
| ATL-028 | P2 | Potencial | Páginas fictícias quando o extrator não separa páginas → citações erradas | 3 | Pendente |
| ATL-029 | P2 | Potencial | Links nas respostas podem navegar a janela do app para fora | 1 | Pendente |
| ATL-030 | P2 | Potencial | Histórico com mensagens de usuário consecutivas após falha (Anthropic) | 1 | Pendente |
| ATL-031 | P1 | Confirmado (novo, Fase 0) | Lixeira do desktop sempre vazia; restaurar/excluir com argumento errado | 0 | Corrigido (testes) |
| ATL-032 | P3 | Confirmado (melhoria) | Exclusão definitiva não libera o espaço da cópia gerenciada do PDF | 2/3 | Pendente (decidido pelo usuário) |
| ATL-033 | P2 | Confirmado (integração) | Vitest da pasta principal executava também os testes das cópias em `.claude/worktrees/` | — | Corrigido (testes) |
| ATL-034 | P1 | Confirmado (0.5.2.5) | Intenção errada: "Explique…" virava follow-up; "como funciona X" virava ajuda do app | 0.5.2.5 | Corrigido (testes) |
| ATL-035 | P1 | Confirmado (0.5.2.5) | HTML do editor (`<h2>`, `<p>`) aparecia como texto nas respostas | 0.5.2.5 | Corrigido (testes) |
| ATL-036 | P0 | Confirmado (0.5.2.5) | Respostas sem relação com a pergunta (eletronegatividade × uso da vírgula) | 0.5.2.5 | Corrigido (testes) |
| ATL-037 | P2 | Confirmado (0.5.2.5) | Sem contexto de conversa: "me dá um exemplo", "e isso tem relação com…", troca de assunto | 0.5.2.5 | Corrigido (testes) |
| ATL-038 | P1 | Mecanismo reproduzido em SQLite de teste | Vínculo cruzado pode deixar conteúdo fora da unidade. | 0.5.2.6 | Parcial: proteção coberta por testes; diagnóstico somente leitura disponível (`e170a36`); falta rodá-lo no acervo afetado |
| ATL-039 | P2 | Confirmado (0.5.2.6) | Extrator de PDF mantinha a trava ao entregar o resultado: falso "Outro PDF ainda está sendo extraído" (teste intermitente) | 0.5.2.6 | Corrigido (testes) |
| ATL-040 | P2 | Confirmado (0.5.2.6) | Remover a marcação de uma dúvida removia também as marcas de outras dúvidas sobrepostas | 0.5.2.6 | Corrigido (testes) |
| ATL-041 | P2 | Confirmado (0.5.2.6) | Atualizações: falha de rede/manifesto virava instrução de chave de assinatura; "mais recente" mostrado sem resposta do verificador | 0.5.2.6 | Corrigido (testes) |
| ATL-042 | P1 | Confirmado (auditoria 0.5.2.6) | Gerador local escrevia a versão pública no manifesto e podia selecionar instalador antigo. Notas antigas podiam substituir um rótulo conhecido. | 0.5.2.6 | Corrigido (testes) |
| ATL-043 | P1 | Confirmado (auditoria 0.5.2.6) | Sessão aceitava item de outro conteúdo e o resultado encerrado mudava depois de ajuste manual de domínio. | 0.5.2.6 | Corrigido (testes) |
| ATL-044 | P1 | Confirmado (auditoria 0.5.2.6) | Índices fora da faixa segura podem impedir o avanço do somatório. Acúmulo também aceitava infinito. | 0.5.2.6 | Corrigido (testes) |
| ATL-045 | P2 | Confirmado (auditoria 0.5.2.6) | Massa molar aceitava fórmula sem elemento, grupos vazios, coeficiente zero e contagens fora da precisão inteira. | 0.5.2.6 | Corrigido (testes) |
| ATL-046 | P0 | Confirmado com provedor simulado | Troca de assistente podia encaminhar histórico de uma conversa local para outro provedor. | 0.5.2.6 | Corrigido (testes) |
| ATL-047 | P1 | Confirmado (navegador) | PDF do IndexedDB chamava leitura exclusiva do desktop. Perfil vazio quebrava a carga e a busca podia citar material removido. | 0.5.2.6 | Corrigido (testes) |
| ATL-048 | P1 | Confirmado (auditoria 0.5.2.6) | Prévia antiga seguia aplicável ao editar o JSON e a rejeição do host ficava sem tratamento. | 0.5.2.6 | Corrigido (testes) |
| ATL-049 | P1 | Confirmado (navegador) | Importador declarava sucesso após descartar referências locais e relações. | 0.5.2.6 | Corrigido (testes), importação relacional restrita ao desktop |
| ATL-050 | P1 | Reproduzido (testes) | Autosave tem janela de 700 ms antes da escrita e rejeição sem tratamento na tarefa agendada. Fechar a janela nesse intervalo pode perder edições. Mudar o domínio desfazia o texto em edição. | 0.5.2.6 | Corrigido (testes) e conferido no app de teste (`edd1f9a`); aguarda revisão |
| ATL-051 | P2 | Reproduzido (teste Rust) | Erro em atividade compartilhada pode bloquear a promoção de outro conteúdo em uma sessão simultânea. | 0.5.2.6 | Corrigido (testes) (`30dc9d9`) |
| ATL-052 | P2 | Reproduzido (testes) | Resultado arredondado a seis algarismos pode aparecer como exato. A integração não impõe orçamento global de avaliações. | 0.5.2.6 | Corrigido (testes) e conferido no app de teste (`ad7fa1d`) |
| ATL-053 | P2 | Reproduzido no aplicativo isolado | O IATLAS não encontra um PDF indexado com uma pergunta em linguagem natural, mas encontra e cita o trecho com os mesmos termos isolados. | 0.5.2.6 | Corrigido (testes) e conferido no app de teste (`50a01c5`) |
| ATL-054 | P3 | Confirmado (atualização de ponta a ponta) | `latest.json` corrompido aparecia como "erro inesperado" em vez de "formato inválido" (o plugin relata "error decoding response body"). A atualização continuava recusada. | 0.5.2.6 | Corrigido (testes) e conferido no app de teste (`6033cef`) |
| ATL-055 | P2 | Reproduzido no desktop e em teste com Tiptap | Ao reabrir a anotação, o realce genérico absorvia a marca de dúvida, que perdia seu identificador no editor. | 0.5.2.6 | Corrigido e validado no desktop isolado |
| ATL-056 | P2 | Confirmado no desktop (Atlas Test b1) | Não há instância única: abrir o atalho de novo cria um segundo processo do mesmo aplicativo sobre o mesmo banco (vale para o Stable e para o Test). | 0.5.3 (preexistente) | Corrigido (testes) na 0.6.0 RC — instância única por canal |
| ATL-057 | P3 | Confirmado no desktop (Atlas Test b1) | Developer Center: latência do banco sumia 2 s depois de aberta; telas abertas pelo menu não eram medidas; volume pequeno anunciava 76 registros (gera 77); datas do checklist em ISO bruto. | 0.5.3 | Corrigido e validado no desktop (Atlas Test b3) |
| ATL-058 | P3 | Confirmado no desktop (consequência de ATL-056) | Memória do Performance Monitor não inclui o WebView2 quando a instância reaproveita o processo do navegador criado por outra instância. | 0.5.3 | Pendente (limitação documentada) |
| ATL-061 | P3 | Confirmado no desktop (Atlas Test b6) | No Painel, os cartões do `WidgetGrid` eram pintados por cima da lista de resultados da busca global e escondiam a seção "Exercícios": o cabeçalho tem `backdrop-blur` (contexto de empilhamento próprio) e não tinha `z-index`. Preexistente. | 0.5.3 | **Validado** no Atlas Test b7 (lista da busca acima dos cartões, título com fórmula renderizada, clique abre o exercício); cabeçalho em `z-40` (`TopBar.layer.test.tsx` falha sem a correção) |
| ATL-071 | P1 | Confirmado (código do keyring 3.6.3 + teste) | Chaves de IA e sessão da conta não persistiam: `keyring` sem `windows-native` usa o armazenamento mock. | 0.5.0.1 → 0.5.5 | Corrigido (testes) |
| ATL-072 | P2 | Confirmado (teste) | Backup sem o conteúdo do WAL e nomes repetidos no mesmo segundo. | 0.5.5 | Corrigido (testes) |
| ATL-073 | P2 | Confirmado (teste) | Filtro por conteúdo de exercícios ignorava vínculos de `material_links`. | 0.5.5 | Corrigido (testes) |
| ATL-074 | P3 | Confirmado (teste) | "Todos os conteúdos" acima de 40 gerava prompt que o importador recusa. | 0.5.5 | Corrigido (testes) |
| ATL-075 | P3 | Confirmado (teste) | Desempenho por conteúdo ignorava o período da tela. | 0.5.5 | Corrigido (testes) |
| ATL-076 | P3 | Confirmado (teste) | Exportar JSON dizia "completo" sem ser; cancelar o diálogo iniciava download. | 0.5.5 | Corrigido (testes) |
| ATL-070 | P2 | Potencial (1 ocorrência, Atlas Test b10) | Link de confirmação chegou como `otp_expired` no primeiro clique (um e-mail, um clique); provável verificador de links consumindo o token. | 0.6.0 | Pendente (observar; código numérico com SMTP próprio resolve) |
| ATL-082 | P3 | Confirmado (teste) | Mini Atlas: "Anotar" com a aba de envio aberta mostrava o trecho anterior. | 0.6.0 | Corrigido (testes) |
| ATL-081 | P3 | Potencial | Barra lateral destacou "Painel" numa rota de conteúdo. | 0.6.0 | Pendente |
| ATL-080 | P3 | Confirmado (navegador) | Aviso "Estado alterado automaticamente…" persiste ao trocar de conteúdo na mesma rota. | preexistente | Pendente |
| ATL-079 | P2 | Confirmado (teste) | Aviso de conflito só numa das telas da mesma anotação. | 0.6.0 | Corrigido (testes) |
| ATL-078 | P2 | Confirmado (navegador) | "Explicar com a IA" não preenchia a Central já aberta. | 0.6.0 | Corrigido (testes) |
| ATL-077 | P1 | Confirmado (teste) | Importador aceitava IDs inventados pela IA e podia gravar parte do pacote. | 0.6.0 | Corrigido (testes) |
| ATL-069 | P3 | Confirmado (Atlas Test b10) | "URL do projeto" recusa a "API URL" do painel (`…supabase.co/rest/v1/`); só aceita o endereço base. | 0.6.0 | Pendente (só Atlas Test; Stable usa configuração embutida) |
| ATL-068 | P3 | Confirmado (documentação do Supabase) | SMTP padrão: modelos de e-mail fixos; links levam à Site URL; recuperação exige colar o endereço no Atlas. | 0.6.0 | Parcial (mensagens claras; SMTP próprio resolve) |
| ATL-067 | P2 | Potencial | `delete_my_account` depende de o papel `postgres` poder apagar em `auth.users` no projeto hospedado. | 0.6.0 | Pendente (validar no projeto real; bloqueia `ATLAS_ACCOUNTS_ENABLED`) |
| ATL-066 | P3 | Potencial | Com duas instâncias (ATL-056), trocar de conta numa janela não afeta a outra; última gravação do registro vence. | 0.6.0 | Corrigido (testes) com ATL-056 |
| ATL-065 | P3 | Confirmado (decisão) | Pasta local de conta excluída fica no disco, sem botão para apagar. | 0.6.0 | Corrigido (testes) — opção de apagar |
| ATL-064 | P3 | Confirmado (teste `sign_out_clears_the_session_but_never_the_data`) | Sair sem internet não revoga a sessão no servidor. | 0.6.0 | Corrigido (testes) — fila de revogação |
| ATL-063 | P2 | Confirmado (limitação de projeto) | Isolamento entre contas é lógico: mesma conta do Windows lê qualquer perfil; sem criptografia em repouso; `fs:default`/`asset://` ainda cobrem `$APPDATA`. | 0.6.0 | Parcial (sem `fs`, `asset://` vazio; sem criptografia em repouso, documentado) |
| ATL-062 | P1 | Confirmado (curso real do usuário e reprodução da regra) | Importação atlas-ai-v1: JSON válido com bloco de código Markdown (` ``` `) dentro de uma string era cortado pela regra de desembrulhar ` ```json ` e recusado como "JSON inválido". A importação no Rust aceitava o mesmo pacote. Preexistente. | 0.5.4.1 | Corrigido (testes); publicado direto no Stable a pedido do usuário; **validação no app pendente** |
| ATL-060 | P1 | Confirmado no desktop (Atlas Test b4) | Alternativas importadas sem `id` (o atlas-ai-v1 permite) tinham todas o mesmo identificador vazio: escolher uma destacava todas e a correção comparava sempre com a primeira alternativa. Preexistente. | 0.5.3 | **Validado** no Atlas Test b5 (escolhida só a alternativa clicada; "Incorreto" contra o gabarito certo); ids por posição só na leitura (`parseOptions`) |
| ATL-059 | P1 | Reproduzido (testes) | Fórmulas do atlas-ai-v1 com `$`/`\frac` crus no editor de anotações e em alternativas, flashcards, dúvidas e mapas; dinheiro (`R$`) virava fórmula; `\(…\)`/`\[…\]` sem suporte; JSON com barra única quebrava a importação ou corrompia comandos. | 0.5.3 | **Validado** no Atlas Test b5 (prévia, editor com bloco em destaque, diálogo da fórmula, exercício, flashcards); falta o restante do roteiro §4d |

---

## Detalhes — Fase 0 (corrigidos nesta branch: `claude/stability-hotfix`)

### ATL-001 — `redact_secrets` e UTF-8 · P0 · Confirmado · Corrigido (testes)
- **Onde:** `src-tauri/src/security/mod.rs`. Antes era chamada sobre texto de documentos (`pdf_extract_cmd.rs`, `documents.rs`, `knowledge.rs`) e sobre erros (`ai.rs`, `secrets_cmd.rs`).
- **Evidência:** teste "antes" falhou com `start byte index 5 is not a char boundary; it is inside 'ç'`. Introduzido em `ff1aff8` (0.5.0.1) e aplicado aos PDFs em `9c5cc0b` (0.5.1), quando começaram os crashes de PDF.
- **Causa:** percorria bytes e fatiava `&str` em índices que não são fronteira de caractere. Também convertia byte em `char` (mojibake) e truncava em 800 caracteres.
- **Correção:** a função só fatia em posições de padrões ASCII (fronteiras garantidas em UTF-8) e não trunca mais. Tokens exigem início de palavra e corpo de pelo menos 12 caracteres, então "risk-free" e "the bearer of" não são mais alterados. Nova `redact_for_log(input, max_chars)` trunca por caractere, só em logs. **O conteúdo de documentos não é mais redigido**: é gravado integralmente.
- **Testes:** `security::tests::atl001_*`, `atl003_*` (incluindo fuzz determinístico de 5.000 strings e todos os prefixos/sufixos).

### ATL-002 — Mutex envenenado · P0 · Confirmado · Corrigido (testes)
- **Onde:** `src-tauri/src/db/mod.rs` (`with_db` → `with_conn` → `with_conn_verified`).
- **Evidência:** teste "antes" retornou `Err("poisoned lock: another task failed inside")` na chamada seguinte ao panic.
- **Correção:** `catch_unwind` dentro do lock, para que o panic vire erro sem envenenar o mutex. Depois de qualquer falha, faz ROLLBACK da transação aberta. Um mutex já envenenado só é reutilizado depois de `verify_connection`: ROLLBACK, conferência do autocommit e `PRAGMA quick_check(1)`. Se a verificação falhar, o mutex continua bloqueado de propósito e cada chamada tenta verificar de novo. Um comando que termina "com sucesso" deixando transação aberta é desfeito e reportado.
- **Testes:** `db::guard_tests::atl002_*` (7 testes).

### ATL-003 — Crash ao enviar mensagem · P0 · Corrigido (testes)
- **Causa:** o `ChatPanel` registrava a mensagem de erro (com acentos) via `log_ai_error`, que chamava `redact_secrets`. Isso gerava um panic num comando síncrono no thread da UI.
- **Correção:** ATL-001 + `redact_for_log` + `with_conn` isolando panics. No frontend, `logAiError(...).catch(() => undefined)`.
- **Pendente:** confirmar no app que "GPT sem chave + enviar mensagem" não fecha mais o Atlas.

### ATL-004 — Trabalho pesado no thread da UI · P1 · Parcial
- **Correção:** `process_library_pdf_host`, `extract_library_pdf_text`, `import_library_pdf` e `read_library_file` agora são `async`, com `spawn_blocking`. A extração roda num thread dedicado com pilha de 64 MiB, com `catch_unwind` e timeout de 180 s. Um único extrator por vez (um trabalho abandonado por timeout bloqueia novos pedidos até terminar), e o mesmo item não pode ser processado duas vezes ao mesmo tempo. Nenhum lock do banco é mantido durante a extração.
- **Riscos que permanecem:** estouro de pilha ou falta de memória **ainda abortam o processo**, porque `catch_unwind` não cobre esses casos. A pilha grande reduz o risco de estouro, mas o isolamento completo exige extração em processo separado (sidecar, Fase 3). Os demais ~150 comandos de banco continuam síncronos (são rápidos). Um trabalho abandonado por timeout continua consumindo CPU até terminar.

### ATL-005 — Chat preso em "busy" · P1 · Corrigido (testes)
- **Correção:** o turno inteiro fica dentro de `try/finally`. Se a mensagem não foi gravada, o texto volta para a caixa de entrada; a tela recarrega o histórico gravado; o erro aparece com a mensagem real.
- **Testes:** `ChatPanel.regression.test.tsx` (3 dos 4 falhavam antes).

### ATL-006 — Remoção de anexos · P1 · Corrigido (testes)
- **Correção:** remover move o item para a Lixeira e mostra erro quando falha. **O índice e o arquivo são preservados**, para permitir restaurar; as buscas de segmentos e de vetores ignoram itens na Lixeira. O navegador não apaga mais o blob do IndexedDB ao remover. Depende de ATL-031.
- **Pendente:** o PDF em disco continua ocupando espaço mesmo após a exclusão definitiva na Lixeira. A decisão do usuário foi registrada como **ATL-032**.

### ATL-007 — Job preso / indexação não atômica · P1 · Corrigido (testes)
- **Correção:** `index_document_atomic` troca páginas, segmentos, vetores e o status do job **numa transação**; se falhar, o índice anterior continua. O host controla o ciclo do job; o frontend não grava status no desktop. `recover_interrupted_jobs` marca `processing`/`pending` como `failed` na inicialização. Limites maiores (2.000 páginas, 200 mil caracteres por página, 20 mil segmentos) e status `partial` com mensagem quando algum é atingido. Antes, o texto era truncado em silêncio e aparecia como "Indexado".
- **Também:** `replace_document_segments`, `clear_document_index` e `replace_knowledge_vectors` agora são transacionais.

### ATL-031 — Lixeira do desktop quebrada · P1 · Confirmado (novo) · Corrigido (testes)
- **Onde:** `src-tauri/src/commands/academic.rs` (`list_trash`, `restore_trash_item`, `purge_trash_item`).
- **Evidência:** o Rust devolvia `{contents, units, exercises}` com campo `id`; o frontend espera `TrashItem[]` com `entityId`. O resultado: `items.length` indefinido, tela sempre "Lixeira vazia", e restaurar/excluir falhavam por argumento ausente (`id`).
- **Correção:** o comando devolve uma lista em camelCase, ordenada por data; os comandos aceitam `entityId`; o tipo `library` foi adicionado. A exclusão definitiva só afeta itens que já estão na Lixeira e roda em transação.
- **Testes:** `commands::academic::trash_tests::atl031_*`.

### ATL-032 — Liberar espaço da cópia gerenciada após exclusão definitiva · P3 · Pendente
- **Contexto:** a importação copia o PDF para a pasta de dados do Atlas. A exclusão definitiva na Lixeira (ATL-031) apaga as linhas
  do banco, mas mantém essa cópia de propósito. Na Fase 0, nenhum arquivo é apagado sem decisão do usuário.
- **Decisão do usuário (2026-12-02):** no futuro, o Atlas deve liberar esse espaço, respeitando estas regras:
  1. **Nunca** excluir automaticamente o documento **original** do usuário (só a cópia gerenciada dentro da pasta de dados do app).
  2. Não excluir arquivos usados por outros materiais: verificar referências compartilhadas (outros `library_items` com o mesmo `file_path`/hash) antes de remover.
  3. Preservar a restauração enquanto o material estiver na Lixeira: só remover depois da exclusão definitiva.
  4. Tratar falhas de exclusão: o arquivo em uso/bloqueado no Windows não pode quebrar a exclusão do banco. Registrar e tentar de novo depois (ex.: limpeza de órfãos na inicialização).
- **Fora do escopo da Fase 0.** Sugestão de implementação: depois do commit da transação de exclusão, verificar se o caminho está dentro
  do diretório gerenciado e se não há outras referências, e só então remover o arquivo, com teste de regressão para cada regra.

---

## Detalhes — 0.5.2.6 (`main` local)

### ATL-011 — Versão fixa no código · P1 · Confirmado · Corrigido (testes)
- **Sintoma (relato):** com o 0.5.2.5 instalado, Atualizações mostrava "0.5.2.2" e dizia que era a versão mais recente.
- **Causa:** `get_app_version` (`stats.rs`) devolvia o texto fixo `"0.5.2.2"`. O manifesto publicado era 0.5.8 (= 0.5.2.5),
  igual ao instalado, então o verificador respondia corretamente "nada novo", e a tela juntava as duas informações.
  `get_diagnostics`, a barra lateral, a Central de IA e `MODEL_LOCAL` também tinham versões fixas.
- **Correção:** a versão vem de `package_info().version` (Rust) e de `APP_VERSION` (interface); `SEMVER_TO_PUBLIC` converte
  o semver do instalador (0.5.9) para o rótulo público (0.5.2.6). `src/lib/version.consistency.test.ts` confere
  `package.json`, `tauri.conf.json`, `Cargo.toml`, `appVersion.ts`, as notas de versão e a ausência de versões fixas.
- **Publicação:** nada chega ao GitHub Actions sem push e tag; o envio é do Cursor (`git push github main`) depois das revisões.

### ATL-041 — Mensagens de atualização · P2 · Confirmado · Corrigido (testes)
- `updateStatus.runUpdateCheck` só diz "você está na versão mais recente" quando o verificador respondeu `null`.
  Rede, manifesto ausente (404) e assinatura inválida viram "Não foi possível verificar atualizações", com o motivo.
  Testes: `src/features/updates/updateStatus.test.ts`.

### ATL-017 — Migrações atômicas · P2 · Confirmado · Corrigido (testes)
- `db/migrate.rs` `apply()` roda cada migração numa transação junto com o registro da versão: uma falha no meio não deixa
  o banco num estado intermediário. Teste `db::migrate::tests::failed_migration_leaves_nothing_behind` (falha com o
  `apply()` antigo, sem transação: a primeira instrução ficava gravada).

### ATL-039 — Trava do extrator de PDF · P2 · Confirmado · Corrigido (testes)
- `pdf_extract_cmd.rs` liberava a trava só depois de entregar o resultado; uma segunda extração imediata recebia
  "Outro PDF ainda está sendo extraído". Era a causa de um teste intermitente. Verificado com 5 execuções seguidas.

### ATL-040 — Marcas de dúvidas sobrepostas · P2 · Confirmado · Corrigido (testes)
- `VisualEditor.removeDoubtMarkById` removia a marca **por tipo** no trecho, apagando as de outras dúvidas sobrepostas.
  Agora remove só a instância com aquele `doubtId`. Teste `src/components/editor/doubtMarkRemoval.test.ts` (o caso de
  sobreposição falhava com o código antigo).

### ATL-038 — Unidade não mostra os conteúdos · P1 · Relação inconsistente reproduzida · Parcial
- **Mecanismo reproduzido em SQLite de teste:** chaves estrangeiras independentes permitem um registro cuja disciplina
  difere da disciplina da unidade. A importação aceitava um `unitId` vindo do JSON (ou um destino de outra disciplina) sem
  conferir a disciplina da unidade. O conteúdo ficava com `subject_id` de uma disciplina e `unit_id` de outra; a página
  da unidade lista os conteúdos pela disciplina **dela**, então ele não aparecia em lugar nenhum da unidade.
- **Correção:** `ensure_unit_in_subject` (`academic.rs`) recusa a importação inteira e a criação/movimentação pelo CRUD
  se a unidade não existe, está na
  Lixeira ou é de outra disciplina. `UnitDetailPage` mostra o erro e "Tentar novamente" quando o carregamento falha
  (antes, tela vazia ou "Carregando…" sem fim).
- **Testes:** `content_never_lands_in_a_unit_of_another_subject` (Rust) e `UnitDetailPage.load.test.tsx`; ambos falham
  sem a correção.
- **Falta:** confirmar se o acervo afetado contém esse caso. Nenhum conteúdo legado foi alterado. Diagnóstico em uma
  cópia de teste ou backup exportado com acesso somente leitura:
  `SELECT c.id, c.subject_id, c.unit_id, u.subject_id AS unit_subject_id FROM contents c LEFT JOIN units u ON u.id = c.unit_id WHERE c.deleted_at IS NULL AND c.unit_id IS NOT NULL AND (u.id IS NULL OR u.deleted_at IS NOT NULL OR u.subject_id <> c.subject_id);`
- **Recuperação proposta:** verificar cada vínculo na cópia e confirmar a unidade correta na disciplina já cadastrada
  ou desvincular apenas a unidade. Fazer a correção transacional com backup e conferir as contagens e os vínculos
  de exercícios, cartões e mapas antes de replicar qualquer recuperação. Preserve os IDs e as anotações.

### Evidências da auditoria da 0.5.2.6

- **ATL-002:** `db/mod.rs::with_conn_verified` agora põe a conexão em quarentena se a verificação de uma transação
  aberta falhar, inclusive quando o comando retorna erro em vez de panic. A mensagem não promete desfazer gravações
  já confirmadas em autocommit.
- **ATL-042:** `scripts/generate-latest-json.ps1` e o workflow usam o mesmo gerador e selecionam o instalador pelo
  semver; a UI usa a equivalência registrada. Sem validação de instalação/assinatura com artefato real nesta rodada.
- **ATL-043/044/045:** casos novos de associação, reabertura, limites de soma e fórmulas químicas rejeitadas em
  `study_tests.rs` e `catalog.test.ts`.
- **ATL-046:** `ChatPanel.regression.test.tsx` reproduziu o histórico anterior entrando no payload simulado durante
  uma troca para GPT e a lista local retornando após a criação assíncrona de uma conversa. O envio separa rascunhos
  e histórico, e a troca descarta resultados atrasados do assistente anterior. A releitura pós-erro não bloqueia
  o campo (ATL-005).
- **ATL-047/048/049:** regressões exercitam o índice browser, a busca depois de remover o original, a prévia atual,
  erro de confirmação e a recusa de referências que o navegador não persiste.
- **ATL-050:** `ContentPage.tsx::autosave` faz debounce de 700 ms e chama `void flushSave` em um timer. O
  tratamento de `flushSave` exibe erro e relança a rejeição, que fica sem consumidor no caminho automático.
  A navegação interna usa `saveBeforeLeaving` e alguns links gerais a contornam. Uma troca de rota não cancela
  o timer por si só. Falta validar fechamento imediato e falha de persistência com injeção de erro.
- **ATL-051:** `study.rs::errors_since` soma registros da sessão e o histórico avulso, que usa o vínculo direto.
  Em um material compartilhado, esses vínculos podem divergir. Falta teste de duas sessões com esse caso específico.
- **ATL-052:** `number.ts::exactness` avalia a classificação antes da renderização por `formatNumber`. O limite
  de profundidade de Simpson controla cada ramo de `symbolic.ts`, mas não o total de avaliações.
- **ATL-053:** importação e indexação do PDF sintético concluíram com uma página e um segmento. O chat respondeu
  que não encontrou material para “Busque no meu PDF a frase sobre polaridade sintetica”. Na mesma conversa,
  “polaridade sintetica” recuperou o trecho e a página 1. `knowledgeEngine.ts` e o ranqueamento textual são
  pontos de investigação. O teste observado confirma o falso negativo, sem isolar a etapa que o produz.

## Correções pós-auditoria — 0.5.2.6 (2026-12-03, `main` local, sem push)

Evidência de app real: build Tauri de release com overlay de teste (identificadores `com.atlas.pls.upd0526r2` e
`com.atlas.pls.val0526r2`, chave de atualização descartável), controlado pela interface via WebView2/CDP.
Digitação real (`Input.insertText`) e fechamento real da janela (`WM_CLOSE`, o mesmo do botão X). Sem banco ou
chaves reais. Roteiro e resultados em `TESTING.md` §4c/§5.

### ATL-050 — Anotações podiam se perder no autosave · P1 · Corrigido (testes) e conferido no app de teste
- **Causas:** (1) o debounce de 700 ms chamava `void flushSave()` num timer; a rejeição ficava sem tratamento.
  (2) Fechar a janela não esperava a gravação. (3) Respostas do servidor (domínio, prioridade, confiança, desfazer)
  substituíam o conteúdo inteiro, inclusive o texto ainda não gravado, e a edição se perdia. (4) `save_content_notes`
  respondia sucesso mesmo sem gravar nada (conteúdo na Lixeira).
- **Correção (`edd1f9a`):** fila de gravação com revisões (`noteSaveQueue.ts`), rascunho local com Restaurar/Descartar,
  `withLocalNotes` sobre as respostas do servidor, registro de gravações pendentes e guarda de fechamento
  (`pendingSaves.ts`, `closeGuard.ts`, `core:window:allow-destroy`), estados "Salvando…/Alterações não
  salvas/Salvo às…/Não foi possível salvar + Tentar novamente". O host recusa gravação sem linhas afetadas.
- **Testes:** `noteSaveQueue.test.ts` (9), `ContentPage.autosave.test.tsx` (7; 6 falhavam antes, mais uma rejeição
  não tratada), `closeGuard.test.ts` (5) e o teste Rust `atl050_notes_are_never_reported_saved_when_nothing_was_written`.
- **App de teste:** edições rápidas → banco igual à tela; fechar no X 2–4 ms depois de digitar (status "Alterações
  não salvas") → ao reabrir, o texto estava no banco (repetido no executável final); falha real (conteúdo levado à
  Lixeira com a página aberta) → "Não foi possível salvar." + rascunho guardado, nunca "Salvo"; restaurar e
  "Tentar novamente" → gravado; processo encerrado à força antes do debounce → rascunho sobreviveu, "Restaurar"
  gravou e limpou o rascunho.

### ATL-051 — Erro numa sessão bloqueava o domínio de outro conteúdo · P2 · Corrigido (testes)
- **Causa:** `errors_since` somava os erros da sessão (pelo conteúdo da sessão) e o histórico avulso pelo
  vínculo direto do material. As respostas de sessão também ficavam no histórico, e por isso um erro dado na
  sessão do conteúdo A num material compartilhado contava de novo para o conteúdo B.
- **Correção (`30dc9d9`):** migração 011 (`session_id` em `exercise_attempts` e `flashcard_reviews`). O histórico
  só conta registros avulsos (`session_id IS NULL`).
- **Testes:** 4 `atl051_*` (2 falhavam antes) e `migration_011_keeps_legacy_attempts_and_reviews`. **App:** não
  executado; o cenário exige duas sessões simultâneas com material compartilhado.

### ATL-052 — Valor arredondado como "exato" e cálculos sem limite global · P2 · Corrigido (testes) e conferido no app de teste
- **Causas:** a marca de exatidão era decidida antes da formatação a 6 algarismos, então um valor arredondado
  aparecia como exato. Simpson, somatório e `simplify` não tinham orçamento total: houve bloqueios de 7,5 s,
  9,5 s e 33 s na interface.
- **Correção (`ad7fa1d`):** `displayValue`/`texValue` (exato completo, `p/q ≈ decimal`, `≈` no aproximado),
  tolerância de fração de 32 ulps, `LIMITS` (avaliações, trabalho do somatório, nós, tempo) e `simplifyCore`
  acima de 300 nós. As 53 calculadoras foram mantidas.
- **Testes:** `atl052.test.ts` (13; 11 falhavam antes). **App:** ∫x² de 0 a 3 = 9 "Exato"; ∫exp(−x²) de 0 a 1
  ≈ 0,746824133 "Aproximado"; "doze" → alerta claro; somatório de 10⁶ termos de uma expressão de 35 operações
  recusado na hora com o máximo sugerido (285.714).

### ATL-053 — Falso negativo da IATLAS em PDF · P2 · Corrigido (testes) e conferido no app de teste
- **Causa:** "Busque no meu PDF a frase sobre polaridade sintetica" virava `busqu pdf fras polar sintet`. As
  palavras do pedido não existem no PDF e derrubavam a cobertura abaixo de `MIN_COVERAGE` (0,5).
- **Correção (`50a01c5`):** palavras de pedido e marcadores de assunto em `ptText.topicTerms`. Limiares inalterados.
- **Testes:** `atl053.pdfQuery.test.ts` (8; 5 falhavam antes). **App:** PDF sintético gerado no teste e
  processado pela Biblioteca. A pergunta longa respondeu o trecho e citou "PDF sintético ATL-053 (p. 1)". Para
  "fotossintese lunar" (ausente), respondeu "Não encontrei nos seus materiais…".

### ATL-054 — Manifesto corrompido aparecia como "erro inesperado" · P3 · Corrigido (testes) e conferido no app de teste
- **Encontrado** no teste de atualização assinada: o plugin 2.2.0 relata `latest.json` truncado como "error decoding
  response body". A atualização era recusada corretamente; só a explicação estava errada.
- **Correção (`6033cef`):** `describeUpdateError` reconhece "decod" como formato inválido. Os testes usam as quatro
  mensagens reais capturadas. **App (executável final):** "O arquivo de versão publicado está em um formato inválido."

### ATL-038 — diagnóstico (`e170a36`) · continua Parcial
- `get_academic_integrity_report` (somente leitura, `PRAGMA query_only`) e Configurações › Diagnóstico ›
  "Verificar integridade". Três testes Rust (achados, nenhuma escrita, escrita normal depois), dois de interface.
  **App:** o relatório rodou e as gravações seguiram normais depois; a importação do exemplo `atlas-ai-v1` manteve
  o relatório limpo.
- **Não executado no acervo afetado:** não há cópia autorizada nesta rodada e o banco original não foi tocado.
  Próximo passo do usuário: no Atlas instalado, Configurações › Backup › criar backup (gera
  `%APPDATA%\com.atlas.pls\backups\atlas-backup-<data>.db`). Com o executável de teste **fechado**, esvaziar a pasta de
  teste `%APPDATA%\com.atlas.pls.val0526r2` (só tem dados sintéticos; inclui `-wal`/`-shm` antigos) e copiar
  o backup para lá com o nome `atlas.db`. Nada é feito no perfil real. Depois abrir `Atlas TESTE 0.5.2.6 pos-auditoria.exe` → Configurações ›
  Diagnóstico › "Verificar integridade" e enviar o relatório. A cópia recebe a migração 011; o original não muda. Correção somente depois, com backup, prévia, transação e IDs preservados; casos ambíguos com o usuário.

## Detalhes — 0.5.2.5 (branch `claude/iatlas-0525`)

### ATL-036 — Respostas sem relação com a pergunta · P0 · Confirmado · Corrigido (testes)
- **Sintoma (relato do usuário):** "Explique um pouco sobre eletronegatividade das moléculas" respondeu misturando
  vírgula, vocativo e conectivos.
- **Causa:** a pontuação lexical somava qualquer palavra da pergunta encontrada no conteúdo, incluindo palavras do pedido
  ("explique", "pouco") e palavras genéricas ("moléculas"). Não havia limiar mínimo, foco de disciplina nem segmentação:
  o conteúdo inteiro (com HTML) entrava no contexto. Os "embeddings" eram hashes de palavras (sem significado).
- **Correção:** `ptText.ts` (termos do tema, sem palavras do pedido, com radical e sem acentos) → `passages.ts` (trechos
  com disciplina/unidade/campo/página) → `retrieval.ts` (BM25F, cobertura ponderada ≥ 0,5, limiar relativo 0,2, peso
  menor para termos genéricos e qualificadores, termo desconhecido rebaixa a confiança, foco na disciplina dominante,
  deduplicação) → `composer.ts` (frases de definição, exemplo e relação; "não encontrei" honesto quando nada passa do limiar).
- **Testes:** `iatlas.functional.test.ts` (24 testes; a pergunta do relato e variações em outras disciplinas, termo
  inexistente, perguntas sem acento, ambiguidade).

### ATL-035 — HTML literal nas respostas · P1 · Confirmado · Corrigido (testes)
- **Causa:** as anotações do editor (TipTap) são gravadas em HTML; a IATLAS copiava esse HTML para a resposta e o
  `react-markdown` (sem `rehype-raw`, por segurança) mostrava as tags como texto.
- **Correção:** formato interno único = Markdown + LaTeX. `src/lib/richText.ts` converte HTML → Markdown com um parser
  próprio (descarta `script`, `style`, `iframe`, `svg`… com o conteúdo; links só `http(s)`; tabelas, listas aninhadas,
  `data-latex`). O `SafeMarkdown` normaliza também mensagens antigas já gravadas, sem tocar em blocos de código.
  Nada de HTML é executado.
- **Testes:** `richText.test.ts` (15), `SafeMarkdown.render.test.tsx` (7), `ChatPanel.regression.test.tsx` (mensagem antiga).

### ATL-034 — Classificação de intenção · P1 · Confirmado · Corrigido (testes)
- **Causa:** regex amplas: "explique" casava com follow-up; "como funciona" casava com ajuda do sistema sem citar o Atlas.
- **Correção:** `classifyIntent` novo: saudação removida antes de classificar o resto; ajuda do sistema só com
  vocabulário do Atlas; intenções `define`, `example`, `compare`, `deepen`; profundidade (breve/normal/detalhada).

### ATL-037 — Contexto da conversa · P2 · Confirmado · Corrigido (testes)
- **Correção:** `dialogue.ts` resolve o tema do turno pelas últimas 8 mensagens do usuário (anáforas, "e o/a…",
  comparação "X e Y"), detecta troca de assunto e evita repetir frases da resposta anterior ao aprofundar.

### ATL-008 / ATL-025 / ATL-023 — Corrigidos (testes)
- **ATL-008:** estilos `.atlas-md` próprios (títulos, listas com marcador, tabelas, código, citações, fórmulas em bloco).
- **ATL-025:** `excerpt()` e resumos usam `richText` (as fórmulas ficam inteiras).
- **ATL-023:** a pergunta aparece na hora, com o indicador "Consultando seus materiais…". Na correção apareceu uma
  condição de corrida: a primeira mensagem de uma conversa nova era apagada pelo carregamento do histórico (vazio).
  A conversa criada pelo envio agora não recarrega o histórico, e respostas atrasadas de outra conversa são descartadas.
  O teste falhou com a corrida e passa depois.

### ATL-018 — Busca nos PDFs · Parcial
- **Feito:** `document_search.rs` com comparação sem acentos, termos como prefixo de radical e ordenação BM25 (6 testes Rust).
- **Falta:** índice (FTS5 ou tabela de termos). Hoje cada pergunta acadêmica lê todos os trechos ativos (limite de
  4.000 candidatos em memória). Aceitável para acervos pessoais pequenos; medir com o acervo real.

### ATL-038 — Unidade não mostra os conteúdos · P1 · Potencial · Pendente (0.5.2.6)
- **Relato:** ao abrir uma unidade, os conteúdos não aparecem.
- **A IATLAS não depende disso:** ela lê `listContents` por disciplina, então o problema ficou fora do escopo da 0.5.2.5.
- **Hipóteses (não reproduzidas):** `UnitDetailPage.load()` não trata erro de `getUnit`/`getSubject`/`listContents` (uma
  falha deixa a tela vazia); ou conteúdos com `unitId` nulo/diferente ficam de fora pelo filtro `c.unitId === u.id`.
  Próximo passo: reproduzir com o banco do usuário (cópia na instância de teste) antes de corrigir.

---

## Detalhes resumidos — demais problemas (Fases 1–3, não iniciadas)

- **ATL-008:** o chat usa `prose`/`prose-sm` sem `@tailwindcss/typography`; o preflight do Tailwind 4 remove marcadores e tamanhos de título. O motor local junta título e trecho numa linha só; `R$` vira fórmula (`remark-math`).
- **ATL-009:** `credentials.ts` ignora `signal` no Tauri; `reqwest::Client::new()` sem timeout.
- **ATL-010:** `backup.rs` `save_text_file(path, contents)` sem validação de caminho.
- **ATL-011:** `tauri.conf.json`/`Cargo.toml` 0.5.6 × roadmap 0.5.3–0.5.6. Versão fixa em `stats.rs` (`get_app_version`), `ai.rs` (`get_diagnostics`), `appVersion.ts`, `orchestrator.ts` (`MODEL_LOCAL`), `documentEngine.ts`.
- **ATL-012:** `secrets_cmd.rs` aplica `from_utf8_lossy` a cada pedaço; eventos `error`/`stop_reason` ignorados; `max_tokens` 2048 fixo.
- **ATL-013:** `knowledge_vectors` nunca é preenchida; o ROADMAP marca isso como ✅.
- **ATL-014:** `phase40.rs` / `pdf_extract_cmd.rs` `normalize_windows_path`.
- **ATL-015:** `tauri.conf.json` `assetProtocol.scope`; CSP `img-src https:`, `frame-src http: https:`; `capabilities/default.json` `fs:*`.
- **ATL-016:** `securityEngine.ts` (3 regex em inglês); `orchestrator.ts` coloca o contexto no prompt de sistema.
- **ATL-017 (Corrigido, testes — 0.5.2.6):** `db/migrate.rs` `apply()` sem transação.
- **ATL-018:** `008_phase51.sql` `idx_doc_segments_content`; `documents.rs` busca LIKE ordenada por página.
- **ATL-019:** `knowledgeEngine.ts` `listUnits`/`listContents` por disciplina.
- **ATL-020 (Parcial):** na pasta principal faltavam pacotes (`marked`, `pdfjs-dist` etc.; o `tsc` dava 31 erros). Em 2026-12-02 foi rodado `npm ci` com autorização (lockfile intacto, nenhuma versão alterada), e o `tsc` ficou limpo. No Node ≥ 25, o `localStorage` nativo quebrava 6 testes: agora o `vite.config.ts` passa `--no-experimental-webstorage` aos workers de teste só no Node ≥ 25, e `npm test` passa sem variáveis. **Falta:** fixar o Node 22 (`.nvmrc`/`engines`) para alinhar o ambiente local ao CI.
- **ATL-033 (Corrigido, testes):** o Vitest não lê o `.git/info/exclude` e coletava os testes do worktree em `.claude/worktrees/` (40 arquivos em vez de 20; 7 falhas vindas da outra cópia). Correção: `test.exclude = [...configDefaults.exclude, "**/.claude/**", "**/.cursor/**", "**/.codex/**", "**/.worktrees/**"]` e as mesmas pastas em `server.watch.ignored`. Evidência: `vitest list --filesOnly` coleta exatamente os 20 arquivos de teste de `src/`.
- **ATL-021/022 (Parcial):** `src/lib/errors.ts` (`errorMessage`) foi aplicado no chat, na biblioteca, na Lixeira e no `pdfProcessor`; o resto do app ainda usa `instanceof Error` / `void api.x()`.
- **ATL-023:** `ChatPanel` só atualiza `messages` no fim do turno.
- **ATL-024:** `PdfViewer.tsx` `<iframe>` sem `sandbox`.
- **ATL-025:** `knowledgeEngine.ts` `excerpt()`.
- **ATL-026:** `import_library_pdf` sem limite de tamanho/cabeçalho; `vite.config.ts` `host: true`.
- **ATL-027 (Potencial):** `backup.rs` `restore_backup` + WAL/`-shm` antigos; não verificado se a interface faz backup antes de restaurar.
- **ATL-028 (Potencial):** `split_pages` com separação por `\n\n\n` ou fatias de 3.500 caracteres. Possível correção: API do extrator que separa por página.
- **ATL-029 (Potencial):** `<a href>` em respostas do `react-markdown` dentro do WebView.
- **ATL-030 (Potencial):** depois de uma falha, ficam mensagens de usuário consecutivas no histórico enviado ao provedor.
- **Outros:** a chave de assinatura do updater está sem senha (commit `a96f45e`), recomendo proteger. `latest.json` e `sig.txt` fora do controle de versão são artefatos antigos da 0.2.0 (sem segredos).
