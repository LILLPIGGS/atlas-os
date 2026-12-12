# HANDOFF.md — Registro de entregas entre agentes

Entradas mais recentes no topo. Cada entrega lista: arquivos, decisões, causas corrigidas, testes, riscos
e pontos para revisão. Estados e evidências dos bugs ficam em [`BUGS.md`](BUGS.md); comandos e roteiros
manuais, em [`TESTING.md`](TESTING.md); regras de colaboração, em [`AGENTS.md`](AGENTS.md).

---

## 2026-12-12 — Claude → Codex e Cursor · Publicação da 0.5.5 "Mini Atlas" no Atlas Stable (sem contas)

**Aprovada pelo usuário**, que também autorizou o Claude a fazer o commit, enviar ao GitHub e criar a tag. O usuário
pediu o Mini Atlas no Atlas normal já, sem esperar as contas, e sem usar o número 0.6. O trabalho da entrada abaixo
(0.6.0 RC + Mini Atlas) sai como **0.5.5**:
- Tag `v0.5.5`. A `v0.5.4` e a `v0.5.4.1` já existem e não foram reusadas.
- Instalador `0.5.12`, maior que a `0.5.11` da 0.5.4.1. O Atlas Test b12 (semver `0.6.0`) fica só no canal de testes.

- **Versão:**
  - `package.json` 0.5.5; `tauri.conf.json`, `Cargo.toml` e `Cargo.lock` 0.5.12; `appVersion.ts` 0.5.5 "Mini Atlas";
  - rótulo do Atlas Test "0.5.5 — Developer Edition";
  - `versionLabel.ts` já tinha `0.5.12 → 0.5.5` e mantém `0.6.0 → 0.6.0` (b12).
- **Notas** ("O que há de novo", IATLAS e CHANGELOG): o nome passa a ser "Mini Atlas". As contas aparecem como
  "ficam para a 0.6.0; desligadas no Atlas normal". O texto evita a expressão "Atlas Test", que reprovaria o
  `check:stable-bundle`.
- **Contas:** o código vai junto, mas desligado. O workflow só embute o Supabase com `ATLAS_ACCOUNTS_ENABLED=true`
  (não definida), e sem Supabase o app esconde Minha conta, o selo e o login (`accountsVisible`).
- **Testes:** Vitest 644/644 (74 arquivos), `tsc` sem erros, Rust Stable 173/173, build e `check:stable-bundle` OK.
  Mini Atlas validado no Atlas Test b12, passos 1–23 (o 24, de duas contas, foi pulado pelo usuário).
- **Fora do commit:** `latest.json`, `sig.txt` e `.claude/`.

**Pendente:**
- As auditorias do Codex e do Cursor serão feitas depois da publicação, por decisão do usuário (prompts em
  `atlas-0.6.0-rc-auditoria-prompts.md`, na pasta de notas da sessão).
- Conferir no Atlas Stable a atualização 0.5.4 → 0.5.5 com os dados preservados.
- Contas: TESTING §4e (ATL-067/068) e SMTP próprio, para a 0.6.0.

---

## 2026-12-12 — Claude → Codex e Cursor (auditorias em paralelo) · 0.6.0 Release Candidate final + Mini Atlas

**Pedido:** fechar a 0.6.0 como RC final (ATL-063..068, IDs inventados no importador, auditoria, suítes, Atlas
Test, documentação) e, no meio, implementar o **Mini Atlas** dentro da 0.6.0. Escopo congelado; nada da 0.6.1;
sem sincronização em nuvem.

**Estado:** `main` local sobre `224e6bf`, **sem commit**, sem tag, sem push. Versão pública e instalador `0.6.0`. A
0.5.5 (nunca publicada) foi incorporada. Stable instalado não foi tocado.

**Atlas Test b12 (0.6.0).** Por que b12: o contador da pasta local já tinha a b11 (instalador `0.5.12`, rotulado
0.5.5) e o script nunca reaproveita número. A versão volta a `0.6.0`, maior que `0.5.12`, então o atualizador
local aceita b11 → b12. Instalador `C:\Users\eders\AtlasBuilds\test\atlas-test_b12_0.6.0_x64-setup.exe` (8 652 654 bytes),
SHA-256 `bd2696ebd7fb98687835ffb6d70b4d50ca72a2391870d9145f612d5e8bf94ca8` (conferido contra `latest.json`), assinado com a
chave de teste, identificador `com.atlas.pls.test`, b11 arquivada em `history\b11`.

**Atualização da mesma data: b12 instalada e testada no desktop (10:15–10:22).** A pedido do usuário. Instalação
silenciosa pelo terminal comum por cima da b11 (`0.5.12`), com cópia prévia dos dados de teste em
`AtlasBuilds\backups\com.atlas.pls.test-real-antes-b12-20261212-101455`. Resultados:
- Abre na 0.6.0 build 12 e os dados continuam lá.
- Cenário do Mini Atlas (TESTING §4f): passos 1–22 aprovados, e o arrasto e o redimensionamento com o mouse real
  também. O salvamento foi conferido lendo o banco em modo só leitura.
- Passo 23 sem rede (proxy inexistente só para o processo): abriu, restaurou o Mini e salvou. Mas a sessão estava
  expirada, então o caso "conta conectada que perde a rede" não foi testado.
- Passo 24 não executado: precisa da senha do usuário.
- A sessão expirada vem da ATL-071: a b10 não gravava a sessão no cofre. Entrar de novo resolve.
- Stable intacto: mesmo hash do executável e mesmos arquivos de dados.
- Os dados de teste "Pré-Engenharia", "Pré-Engenharia Pessoal", "Matemática", "Estudos livres" e "Minhas anotações
  pessoais" ficaram no perfil da conta de teste.
- Atenção: um instalador executado de dentro do app Claude (MSIX) grava em `Packages\Claude_*\LocalCache`, não na
  instalação real. Use um terminal comum.

Às 11:42, o passo 23 passou com a conta **conectada**: o usuário entrou de novo, a sessão ficou no cofre do Windows,
o app abriu sem rede como "Offline", salvou e voltou a "Conectado" sozinho. Antes disso, o Auth do Supabase
respondeu HTTP 526 por cerca de 1 h (era do servidor; o Atlas mostrou "servidor indisponível").

Ainda pendentes: contas no Supabase real (TESTING §4e). O passo 24 (duas contas) do §4f foi **pulado por decisão do usuário**; por isso o Mini Atlas fica "aprovado no desktop, exceto duas contas", não "Validado".

**Entregue**
- Contas/segurança: ATL-064 (fila de revogação no cofre), ATL-065 (apagar dados da conta excluída, no próximo
  início, só `profiles/<uuid>`), ATL-063 (sem `fs`, `asset://` vazio), ATL-010, ATL-056/066 (instância única),
  CDX-001/002/003/005/006/007/008/009/011/013, CUR-001/002/003/005/010/011. Detalhes e testes em `BUGS.md`.
- Importador: ATL-077 (IDs validados antes de gravar, sem importação parcial).
- Mini Atlas: `src/features/mini-atlas/*`, `src/lib/dataEvents.ts`, `src/lib/contentNotes.ts`, fila compartilhada
  (`noteSaveQueue.ts`: `subscribeFields`, `rebase`, conflito compartilhado, `maxWaitMs`), `ContentPage` (conflito),
  `VisualEditor` (valor externo sem foco), `useDataChanged` nas páginas de listas, `App.tsx`, `AppShell.tsx`,
  `TopBar.tsx`, `index.css`. Achados e corrigidos durante o RC: ATL-078, 079, 082.
- Versão 0.6.0: `package.json`, `tauri.conf.json`, `Cargo.toml/.lock`, `appVersion.ts`, `versionLabel.ts`
  (`0.6.0`), `channel.ts`, O que há de novo, notas da IATLAS e conhecimento (`features.ts`: Mini Atlas, sem
  prometer nuvem).
- `release.yml`: contas só com a variável de repositório `ATLAS_ACCOUNTS_ENABLED=true`; recusa chave secreta;
  sem a variável, nenhuma `ATLAS_SUPABASE_*` pode chegar à build. `check:stable-bundle` mantido.
- Docs: `docs/MINI_ATLAS.md` (novo), `docs/SHORTCUTS.md` (novo), `ARCHITECTURE.md`, `CHANGELOG.md`, `BUGS.md`,
  `TESTING.md` (§3h, §4f, §5), `docs/ACCOUNTS_SECURITY.md`, `docs/SUPABASE_SETUP.md`.

**Testes alterados de propósito (não enfraquecidos — revisar):**
- `failure_midway_rolls_back_everything` (import): o ID inventado agora é recusado antes de gravar (nenhum
  `ai_imports`). A reversão no meio da gravação passou a ser provada por uma falha provocada (gatilho SQL), com mais
  asserções que antes.
- `account.ui.test.tsx` (exclusão): a tela mudou ("Neste computador:", caixa `eraseLocal` marcada); a asserção
  segue a tela nova e há um teste a mais para a caixa desmarcada.
- `flow_tests.rs` cadastro com e-mail existente (CDX-002): o resultado esperado passou de erro "já existe" para
  `confirm_email` neutro, para não revelar se a conta existe (é a correção de segurança pedida).

**Resultados:** Vitest 644/644 (74 arquivos) · `tsc` sem erros · Rust Stable 173/173 · Rust devcenter 209/209 ·
Clippy: só os 4 avisos preexistentes (o novo, em `flow_tests.rs`, foi corrigido) · build + `check:stable-bundle`
OK · varredura de credenciais sem achados (`latest.json`/`sig.txt` na raiz seguem fora do índice). Cenário do
Mini Atlas: passos 1–22 aprovados no modo navegador; **23 e 24 não executados** (TESTING §4f).

**Não feito / riscos**
- Supabase hospedado **não testado** nesta rodada: ATL-067 (exclusão) e ATL-068 (e-mail para quem não é da equipe)
  continuam abertos. Não ligar `ATLAS_ACCOUNTS_ENABLED` antes do §4e.
- Mini Atlas ainda não validado: passos 1–22 aprovados na b12 instalada; faltam o offline com a conta conectada e
  as duas contas.
- ATL-063 continua lógico (sem criptografia em repouso, decisão documentada). O apagamento de ATL-065 não é seguro
  em SSD.
- ATL-080 e ATL-081 (P3) pendentes.
- O barramento recarrega listas depois de cada mutação confirmada (150 ms de coalescência): observar desempenho
  com bancos grandes.

**Próximos:** Codex e Cursor auditam ao mesmo tempo (prompts na nota da sessão
`atlas-0.6.0-rc-auditoria-prompts.md`). Depois, o usuário decide commit/publicação.

---

## 2026-12-10 — Claude → Codex · 0.5.5 Exercícios e Estabilidade (Stable sem contas, NÃO publicada)

**Pedido:** depois das auditorias pré-release da 0.6.0 (Codex: reprovado; Cursor: aprovado com ressalvas), o usuário
escolheu o "caminho B": publicar no Stable só o que está pronto, com o nome **Atlas 0.5.5 — Exercícios e
Estabilidade**, sem contas. As contas continuam no Atlas Test até as correções. Publicação só com aprovação expressa.

**Estado:** `main` local sobre `224e6bf`, **sem commit**, sem tag, sem push. Versão pública `0.5.5`, instalador `0.5.12`.

**O que entra no Stable 0.5.5**
- Exercícios de vários conteúdos e Desempenho por conteúdo (implementados na 0.6.0).
- ATL-071 (CDX-004): `keyring` com `windows-native` + gravação conferida por nova `Entry` (`secrets.rs`,
  `account/session.rs`). Chaves antigas não existiam de fato: o usuário cadastra uma vez.
- ATL-072 (CDX-010): `backup_into` com `VACUUM INTO`, nome único, `integrity_check`.
- ATL-027: `restore_backup` removido (host e `invoke_handler`); a tela Backup explica a restauração com o Atlas
  fechado. `looks_like_sqlite_file` fica com `#[allow(dead_code)]` para a restauração futura.
- ATL-073 (CDX-012): `query_exercises` (lista e sessão) filtra por conteúdo usando `EXERCISE_COVERAGE_SQL`.
- ATL-074 (CDX-016): `selectionLimitMessage` (> 40 conteúdos) bloqueia a cópia do prompt.
- ATL-075 (CDX-017/CUR-004): `content_performance(conn, subject, days)` e `getContentPerformance(subject, days)`.
- ATL-076 (CDX-015/018): rótulo "Exportar JSON (dados acadêmicos)" com o que fica de fora; cancelar não baixa.
- Contas fora do Stable: `accountsVisible`/`useAccountsVisible` (Test sempre; Stable só com Supabase embutido),
  `AccountsOnly` nas rotas `/conta/*` e `/settings/account`, aba e item de menu escondidos. O chip já se escondia.
  Sem configuração o Rust abre o perfil local = pasta de sempre (`profile_dir(Local) = root`), sem mudança de esquema.
- `release.yml`: o passo do Supabase da entrega anterior foi trocado por "Check no Supabase in Stable" (falha se
  houver `ATLAS_SUPABASE_*` no ambiente) e as variáveis não são passadas ao build; novo passo `check:stable-bundle`
  (CDX-019/CUR-008). As variáveis do repositório ficam guardadas para a versão com contas.

**Testes:** Vitest 587/587 (66 arquivos) · `tsc` sem erros · build e `check:stable-bundle` OK · Rust Stable 156/156 ·
Rust `--features devcenter` 190/190. Regressões novas, todas conferidas falhando sem a correção: `atl071_*`,
`cdx010_*`, `cdx012_*`, `cdx017_*`, `BackupPage.test.tsx` (3), CDX-016 em `AiImportPanel.multiContent.test.tsx`
e `exerciseSelection.test.ts`, `accountsVisibility.test.tsx` (3).

**Riscos / para revisão (Codex)**
- Atlas Test b11 tem semver `0.5.12` instalado sobre o `0.6.0` da b10 (o atualizador local compara o número da
  build). Conferir se o NSIS aceita sem pedir desinstalação.
- Não dá para validar o Stable sem contas no app real sem tocar na pasta de dados do Stable; a regra está coberta por
  `accountsVisibility.test.tsx` e pelo passo do workflow. Conferir depois da publicação: sem "Minha conta".
- O repositório `atlas-os` continua público (o updater do Stable lê os Releases dele). A separação em
  `atlas-releases` precisa do repositório e de um token criados pelo usuário; não foi feita.
- Pendentes da 0.6.0: lista no `BUGS.md`, seção 0.5.5.

---

## 2026-12-10 — Claude → Codex/Cursor · 0.6.0 no projeto Supabase central e preparação para o Stable (NÃO publicada)

**Pedido:** configurar o projeto Supabase central do usuário (um só projeto, plano gratuito, todos os usuários nele,
ninguém configura nada), validar as contas no Atlas Test e preparar a publicação da 0.6.0 no Stable. Google Drive fica para depois.
**Estado:** nada commitado nem publicado. O usuário suspendeu a publicação até concluir uma auditoria independente
(Codex e Cursor, só leitura) e aprovar expressamente a release. Pendente de decisão: tornar o repositório `atlas-os`
privado e publicar os instaladores num repositório público separado (`atlas-releases`) — proposto, não implementado.

**Decisões:**
- Um projeto central para Stable e Test (antes: dois projetos). Documentado em `docs/SUPABASE_SETUP.md` §1.
- Stable recebe a URL e a chave publishable embutidas pelo workflow Release, a partir das **variáveis** do
  repositório `ATLAS_SUPABASE_URL` e `ATLAS_SUPABASE_PUBLISHABLE_KEY`. Novo passo "Check Supabase config" interrompe
  o release se faltarem ou tiverem formato errado (nunca sai um Stable sem contas por esquecimento; nunca chave
  secreta).
- Migração SQL: `grant usage on schema public to authenticated` explícito, `revoke` também de `public`, função do
  gatilho de `updated_at` sem `execute` para a API e `notify pgrst, 'reload schema'`. Motivo: o projeto real foi
  criado com a concessão automática de acesso a novas tabelas **desligada** (e RLS automático ligado); sem o
  `grant usage`, numa simulação PGlite com essas opções, 5 de 7 testes falham com "permission denied for schema
  public".

**Arquivos:** `supabase/migrations/20261209120000_atlas_accounts.sql`, `.github/workflows/release.yml`,
`docs/SUPABASE_SETUP.md` (§1, §3, §6, §7), `BUGS.md` (ATL-069, ATL-070), `TESTING.md` (registro e pré-requisito §4e).

**Testes:** Vitest 579/579 · Rust Stable 149/149 · devcenter 183/183 · build e `check:stable-bundle` OK · PGlite 7/7
(e 7/7 numa cópia temporária, já removida, simulando as opções do projeto real).

**Validação no projeto real (Atlas Test b10):** migração aplicada e conferida; configuração aceita; boas-vindas;
cadastro e entrada com o e-mail do dono. Primeiro link de confirmação chegou como `otp_expired` (ATL-070).
**Não validados:** isolamento entre contas, offline, recuperação, migração de dados, exclusão (ATL-067), sessão
encerrada fora — §4e passos 8–14.

**Riscos:** só membros da equipe do projeto recebem e-mail (SMTP padrão; ATL-068) — outras pessoas ainda não
conseguem criar conta; projeto gratuito pausa após ~7 dias sem uso; no Stable, a tela de boas-vindas aparece uma
vez para quem atualiza (dados continuam no modo local).

**Para o Codex:** revisar a migração (privilégios mínimos), o passo novo do workflow e o fluxo de confirmação
(ATL-070); tornar permanente o teste PGlite com a concessão automática desligada; executar §4e 8–14 no Atlas Test.

---

## 2026-12-09 — Claude → Codex · 0.6.0 Account & Authentication (sem commit)

**Pedido:** contas opcionais com Supabase Auth (plano gratuito), dados separados por conta no mesmo PC, modo
local preservado, migração só com confirmação, infraestrutura Supabase versionada, preparo para 0.6.1/0.6.2.
Sem publicar no GitHub, sem distribuir ao Stable e sem configurar produção. Versão pública **0.6.0**,
instalador **0.6.0**.

**Decisões de arquitetura** (detalhes em `docs/ACCOUNTS.md`):
- Auth inteiro no Rust (`src-tauri/src/account/`, `reqwest`/rustls, sem `supabase-js`); tokens nunca chegam ao
  WebView; CSP inalterada. Refresh token no Gerenciador de Credenciais (`<identificador>.auth`); access token só em
  memória; senha nunca guardada.
- Perfil local = pasta de sempre (nada muda para quem atualiza); contas em `profiles/<uuid>/`; registro
  `profiles/registry.json`. Todos os caminhos de dados passam por `profiles::active_dir` (banco, biblioteca,
  diagnóstico, cofre). Chaves de IA por perfil (local mantém o serviço histórico). Rascunhos com prefixo por conta.
- Troca de perfil = reinício do Atlas (após `flushPendingSaves`); uma conta conectada por canal.
- Estados `none/checking/online/offline/expired`; rede nunca desconecta; recusa do servidor → expirado, dados
  continuam abertos.
- Recuperação de senha por link colado (modelos de e-mail não são editáveis no SMTP padrão de projetos novos);
  link `verify` aceito só do host do projeto.
- Configuração: embutida na compilação (`ATLAS_SUPABASE_URL`, `ATLAS_SUPABASE_PUBLISHABLE_KEY`) ou, só no Atlas
  Test, `auth/supabase.json` via Minha conta. Chaves administrativas recusadas.
- Exclusão via RPC `delete_my_account('EXCLUIR')` (SECURITY DEFINER, exige `amr` password ≤ 10 min).
- Migração local → conta: só para conta vazia, backup `VACUUM INTO` + `integrity_check`, montagem em pasta
  temporária, troca atômica com reversão; modo local intacto.

**Arquivos novos:** `src-tauri/src/account/{mod,commands,config,client,error,session,profiles,migration,validate,flow_tests}.rs`;
`src/features/account/*` (AccountProvider, AuthLayout, AuthPages, AccountSettingsPage, AccountUi, AccountChip,
WelcomeGate, accountApi, accountErrors, profileSwitch, useSubmit + testes); `src/domain/accountValidation.ts`;
`src/lib/profileStorage.ts`; `supabase/migrations/20261209120000_atlas_accounts.sql`;
`supabase/tests/atlas_accounts.pglite.test.ts`; `docs/ACCOUNTS.md`, `docs/ACCOUNTS_SECURITY.md`,
`docs/SUPABASE_SETUP.md`.
**Alterados:** `lib.rs` (init + comandos), `build.rs` (recompila quando as variáveis do Supabase mudam),
`db/mod.rs`, `commands/{phase40,pdf_extract_cmd,ai}.rs`, `security/secrets.rs`, `App.tsx` (rotas `/conta/*`,
`settings/account`), `SettingsLayout.tsx`, `Sidebar.tsx`, `noteSaveQueue.ts`, `index.css`; versão em
`package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `appVersion.ts`,
`versionLabel.ts`, `version.consistency.test.ts`, `channel.ts` (rótulo do Test), `WhatsNewPage.tsx`,
`releases.ts`, `docs/UPDATES.md`; docs `CHANGELOG`, `BUGS` (ATL-063–068), `TESTING` (§3g, §4e), `ROADMAP`,
`ARCHITECTURE`, `docs/DATABASE.md`, `docs/DEVELOPER_EDITION.md`.
**Banco:** nenhuma migração SQLite nova. Supabase: tabela `profiles` + RLS + `delete_my_account`.
**Dependências:** só de desenvolvimento, `@electric-sql/pglite` 0.6.3 (Apache-2.0).

**Testes (simulado × real):**
- Vitest 579/579 (64 arquivos) · `tsc` limpo · `npm run build` e `check:stable-bundle` OK (com os exercícios).
- Rust Stable 149/149 · `--features devcenter` 183/183 · Clippy sem avisos novos (4 preexistentes).
- Atlas Test: b9 (só contas) e b10 (contas + exercícios) compiladas e publicadas na pasta local; **não
  instaladas nem abertas** pelo Claude.
- *Simulado:* 19 fluxos de conta contra servidor HTTP local que imita GoTrue/PostgREST; telas com `accountApi`
  simulado. *Real:* SQL em Postgres (PGlite) com esquema `auth` imitado; migração local → conta em SQLite real.
- **Não testado:** projeto Supabase hospedado (sem credenciais) e app real — roteiro `TESTING.md` §4e.

**Riscos e pontos para revisão:** ATL-063–068 (`BUGS.md`); `config.rs` (validação de chave),
`client.rs::parse_pasted_link`, `mod.rs::ensure_fresh`, `profiles.rs::other_profile_dirs`/`canonical_account_id`,
`migration.rs::migrate`, SQL `delete_my_account`; tela de boas-vindas não pode aparecer no Stable sem
configuração; o Stable 0.6.0 sem variáveis de ambiente deve se comportar como a 0.5.4.1.

### Complemento de escopo — exercícios a partir de vários conteúdos (pedido do usuário, 2026-12-09)

**Decisão:** ampliar o fluxo atlas-ai-v1 existente, sem segundo sistema. Associação N:N já existia
(`exercises.content_id` = principal + `material_links` "practice", 0.5.2.6); a 0.6.0 só acrescenta a seleção de
conteúdos **existentes** e a leitura do desempenho por conteúdo.
- **Tela** (`AiImportPanel.tsx`, modo "Somente exercícios"): Semestre (quando o curso tem), Unidade opcional e a
  etapa Conteúdos com três modos (específico / múltiplos com selecionar-desmarcar todos / todos), quantidade
  "total da sessão" (padrão) ou "por conteúdo", prévia da distribuição e aviso para disciplina sem conteúdos.
- **Domínio** (`src/domain/exerciseSelection.ts`): escopo ordenado por unidade e posição, refs `sel-N`,
  distribuição equilibrada (diferença ≤ 1, máx. 200), bloco do prompt com trechos do material (orçamento de
  6.000 caracteres), `applySelectionToRaw` (a seleção com IDs reais vem da tela; resposta gerada para outra
  seleção é recusada).
- **Contrato** (`atlasContract.ts`, `aiDestination.ts`, `atlasFormat.ts`, `atlasRefs.ts`): `destination.contents`
  opcional; refs da seleção valem como refs de conteúdo. Pacotes antigos inalterados.
- **Host** (`import_relations.rs`, `backup.rs`): `SelectedContent`, `validate_refs_with`, `check_selection`
  (existe, fora da lixeira, da disciplina) na prévia e na aplicação, `bind_selection`; `contentId` ecoado pela IA
  não fixa o destino quando a tela manda seleção.
- **Desempenho** (`study.rs`): `EXERCISE_COVERAGE_SQL` (UNION principal + vínculos nos dois sentidos),
  `content_performance`, `exercise_content_ids`, comandos `get_content_performance` e `list_exercise_contents`;
  `stats.rs` "maior dificuldade" usa a mesma cobertura e ignora conteúdos da lixeira. Tela: Estatísticas ›
  Desempenho por conteúdo; detalhe do exercício lista os conteúdos.
- **Regras de domínio inalteradas** (`study.rs`, ATL-051): sessão de um conteúdo → esse conteúdo; avulso →
  conteúdo principal. Exercício misto não rebaixa nem concede domínio aos outros conteúdos (decisão para revisão:
  a alternativa seria rebaixar todos os conteúdos do exercício num erro avulso).
- **IATLAS:** a IATLAS local não gera exercícios (não há gerador local); a geração é pela IA externa com o prompt.
  O conhecimento do sistema (`features.ts`, `releases.ts`) descreve o recurso.
- Testes: ver `TESTING.md` §3g (tabela por exigência) e roteiro §4e passos 16–22.
- Ponto preexistente notado, **não alterado**: o importador ainda aceita `contentId` cru de cada exercício
  vindo da IA como último recurso; um ID inexistente faz a importação falhar por chave estrangeira (mensagem
  técnica). Candidato a correção separada.

**Fora do commit:** `latest.json` e `sig.txt` da raiz. **Revisão seguinte:** Codex.

---

## 2026-12-07 — Claude → Codex/Cursor · 0.5.4.1: importação com blocos de código (ATL-062)

**Pedido do usuário:** o curso "Preparatório para engenharia" (JSON atlas-ai-v1 válido, gerado por IA) era
recusado como "JSON inválido" no modo Curso completo. O usuário pediu a correção e a publicação **direto no
Stable**, não só no Atlas Test, e autorizou o Claude a fazer commit, push e tag. Versão pública **0.5.4.1**,
instalador **0.5.11**, tag `v0.5.4.1`.

**Causa:** `AiImportPanel` desembrulhava respostas cercadas com `/```(?:json)?\s*([\s\S]*?)```/`, sem âncora.
Num JSON puro com ` ```python ` dentro de uma string, a regra achava essa cerca e tentava ler só o trecho de
Python. A importação no Rust aceitava o mesmo pacote (conferido num banco em memória: 1 curso, 7 disciplinas,
23 unidades, 64 conteúdos, 56 exercícios, 69 flashcards, 9 mapas, 70 relações).

**Correção:** `src/domain/atlasPaste.ts` (`parsePastedAtlasJson`): tenta o texto inteiro; só se falhar,
desembrulha da primeira à última cerca (cercas dentro das strings não cortam o pacote; texto da IA antes e
depois continua aceito). `AiImportPanel` usa a função. Era o único ponto com essa regra.

**Arquivos:** `src/domain/atlasPaste.ts` e `atlasPaste.test.ts` (novos); `AiImportPanel.tsx`; versão em
`package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `appVersion.ts`, `versionLabel.ts`
(`0.5.11 → 0.5.4.1`), `version.consistency.test.ts` (caso de versão desconhecida passa a `0.5.12`);
`WhatsNewPage.tsx`, `releases.ts`; `CHANGELOG.md`, `BUGS.md`, `TESTING.md` (§3f, §5), `ROADMAP.md`,
`docs/UPDATES.md`.

**Testes:** `atlasPaste.test.ts` — 4 dos 6 falham com a lógica antiga e passam com a nova. Vitest 518/518
(57 arquivos) · `tsc` sem erros · `npm run build` e `check:stable-bundle` OK · Rust Stable 88/88. O JSON do
usuário (não versionado) passa por `parsePastedAtlasJson` + `parseAtlasPayload`, puro e cercado por ` ```json `.

**Riscos e pendências:**
- Publicada sem rodada prévia no Atlas Test, por decisão do usuário. **Validação no app pendente:** importar no
  Stable atualizado um pacote com ` ```python ` nos conteúdos.
- Texto com ` ``` ` antes do bloco JSON (prosa da IA com código antes do pacote) ainda não é desembrulhado;
  continua recusado com "JSON inválido", como antes.

**Revisão seguinte:** Codex (teste e validação no app); Cursor sincroniza o remoto `origin`, que ficou atrás.

---

## 2026-12-07 — Claude → Codex/Cursor · Publicação da 0.5.4 no Atlas Stable

**Aprovada pelo usuário** depois da validação no Atlas Test (b5–b7), que também autorizou o Claude a enviar ao
GitHub. Versão pública **0.5.4**, instalador **0.5.10**, tag `v0.5.4`: a tag `v0.5.3` já existia no GitHub
(aponta para a 0.5.2.1) e não foi reusada; o trabalho desenvolvido como "0.5.3" sai como 0.5.4.

- Versão: `package.json`, `tauri.conf.json`, `Cargo.toml`/`Cargo.lock`, `appVersion.ts`, `versionLabel.ts`
  (`0.5.10` → `0.5.4`), "O que há de novo" e notas do IATLAS. `version.consistency.test.ts` passa a usar `0.5.11`
  como versão desconhecida.
- Roadmap: a 0.5.4 planejada ("Academic Memory") e as seguintes da família 0.5.x foram renumeradas +1
  (`ROADMAP.md`, `ROADMAP_NEXT` e o texto de limitações do IATLAS; Knowledge Graph já estava na 0.7.2).
- Rótulo do Atlas Test: "0.5.4 — Developer Edition".
- O Stable recebe as correções de fórmulas (ATL-059/060/061). O Developer Center fica fora da build oficial
  (`check:stable-bundle` OK no `dist/` desta versão). Nenhuma migração de banco nova.
- Fora do commit: `latest.json` e `sig.txt` da raiz (arquivos locais).
- O workflow Release do GitHub compila e assina com o secret de produção; o Claude não usa a chave.

**Pendente:** revisão do Codex e do Cursor (feita depois da publicação, por decisão do usuário); roteiro manual de
fórmulas §4d, passos 3 e 6–11; conferir no Atlas Stable a atualização 0.5.2.6 → 0.5.4 com os dados preservados.

---

## 2026-12-06 — Claude → Codex · Renderização matemática global (ATL-059)

**Parecer: corrigido, coberto por testes e validado no Atlas Test b5 nos fluxos centrais (roteiro `TESTING.md` §4d,
passos 1, 2, 4 e 5); passos 3 e 6–11 ainda não executados no app.**
Sem commit, sem push, sem release; Atlas Stable intocado (0.5.2.6 / instalador 0.5.9). Faz parte da 0.5.3.

**Causa real (reproduzida em teste antes da correção)**
1. Editor de anotações (Anotações, Resumo, Fórmulas, Exemplos): `mdToEditorHtml` passava o Markdown pelo `marked`,
   que não conhece `$…$`. A fórmula ficava como texto e o `marked` ainda comia barras (`\,`→`,`, `\(`→`(`) e
   transformava `x_1 … y_1` em itálico. O botão Σ inseria texto `$…$`, não um nó de fórmula.
2. Alternativas, títulos de exercício, lista de flashcards, dúvidas, registro de erros, mapas mentais e prévia de
   importação exibiam texto puro.
3. `SafeMarkdown` interpretava `R$ 10,00 e R$ 20,00` como fórmula e não aceitava `\(…\)`/`\[…\]`.
4. JSON com barra única: `\lim`/`\sqrt` invalidavam o JSON; `\frac`/`\theta`/`\beta`/`\rightarrow` viravam
   caracteres de controle.
O armazenamento estava correto (teste Rust novo confirma o byte a byte).

**Solução**
- `src/lib/mathMarkdown.ts` (novo): tokenizador único código/texto/fórmula com as regras do Pandoc para `$`
  (dinheiro nunca abre fórmula), `\(…\)`/`\[…\]`, reparo de caracteres de controle (na importação, só o
  inequívoco) e de escape duplo uniforme (na exibição), `parseJsonWithLatex` (dobra só escapes JSON inválidos).
- `SafeMarkdown` é o renderizador único: `prepareMarkdownMath` + remark-math + rehype-katex com `trust: false`,
  `maxSize`, `maxExpand`, `throwOnError: false`, saída HTML+MathML; memoizado. `MathText` (em linha) e `Markdown`
  (bloco) são atalhos. Removido o "balanceamento" que acrescentava `$`/`\end{aligned}` ao fim do texto.
- `mdBridge`: Markdown → nós `inline-math`/`block-math` do TipTap com o LaTeX em `data-latex`; HTML antigo com
  `$…$` digitado e Markdown acrescentado ao HTML (importação "acrescentar") migram **ao abrir**, sem gravar nada
  até o usuário editar. `htmlToMd` passa a usar `richTextToMarkdown` (preserva fórmulas).
- `VisualEditor`: KaTeX seguro; clique na fórmula abre `FormulaModal` em modo edição (LaTeX original, copiar,
  pré-visualização, salvar, remover; somente leitura respeitado). Σ insere nó em linha ou em destaque.
- Telas: `ExerciseDetailPage`, `StudySessionPage`, `ExercisesPage`, `FlashcardsPage`, `DoubtsPage`,
  `ErrorNotebookPage`, `MindMapsPage`, `AiImportPanel` (árvore + amostra renderizada), `ContentPage` (comentário da
  IA via `htmlToMd`). Já usavam o renderizador: `ChatPanel` (IATLAS/ChatGPT/Claude), `UnitDetailPage`,
  `ContentVersionCompare`, `WhatsNewPage`.
- `parseAtlasPayload` aplica `repairPayloadLatex`. Esquema atlas-ai-v1 inalterado.
- CSS (`src/styles/index.css`): fórmulas em bloco centralizadas com rolagem horizontal, erro em vermelho discreto,
  nós clicáveis no editor, listas/citações/separadores/títulos no editor, tudo por variáveis de tema.

**Arquivos**: novos `src/lib/mathMarkdown.ts`, `src/test/mathFixtures.ts` e 5 arquivos de teste; alterados
`src/components/{SafeMarkdown,Markdown,FormulaModal,VisualEditor}.tsx`, `src/lib/mdBridge.ts`,
`src/domain/atlasFormat.ts`, as 8 telas acima, `src/styles/index.css`,
`src-tauri/src/commands/import_relations_tests.rs`; docs `CHANGELOG.md`, `BUGS.md`, `TESTING.md` (§3e, §4d),
`docs/ATLAS_AI_FORMAT.md`.

**Testes**: Vitest 505/505 (52 arquivos, 71 novos; 23 falham com o código anterior). Rust Stable 88/88, devcenter
122/122. `tsc` limpo. `npm run build` + `check:stable-bundle` OK; 19 fontes KaTeX empacotadas localmente.

**Riscos / pontos para revisão (Codex)**
- Heurística de `$`: `$x$5` e `$ texto $` sem LaTeX não abrem fórmula (como no Pandoc); um cifrão de dinheiro
  seguido de algo que pareça LaTeX ainda pode abrir. O autor pode escrever `\$`.
- Reparo de `\n` perdido: só dentro de fórmula (em linha: qualquer letra; em bloco: lista de comandos). Fora de
  fórmula, `\n` + "eq" continua quebra de linha (teste cobre).
- Migração de HTML antigo é feita na abertura: o HTML no banco só muda quando o usuário edita. A comparação do
  efeito de sincronização do `VisualEditor` não foi alterada.
- Desempenho medido em jsdom (300+ fórmulas ≈ 0,3 s); medir no app com um documento grande.
- Busca global (Ctrl+K): na b5 os títulos com fórmula apareciam com LaTeX cru; corrigido na b6 (`TopBar` usa
  `MathText`; `TopBar.math.test.tsx` falha sem a correção). Na b6 apareceu o ATL-061 (preexistente): no Painel, os
  cartões cobriam a lista da busca; cabeçalho em `z-40` na b7 (`TopBar.layer.test.tsx`). Conferido na b7: lista
  visível sobre o Painel, título com fórmula renderizada, clique abre o exercício.
- No Painel, o conteúdo [MAT] passou de "Continuar estudando" para "Revisões recomendadas" depois da resposta errada
  registrada na validação: comportamento existente (`needs_review`), não defeito.
- O material de teste "[MAT] Pré-Cálculo e Cálculo" (1 conteúdo, 1 exercício, 1 flashcard e 1 tentativa) foi
  importado no banco do Atlas Test, dentro de "[TESTE] Unidade 1" do Gerador de dados; pode impedir a remoção
  automática desses dados fictícios.

**Validação no app (b4 → b5)**: a b4 revelou dois defeitos, corrigidos na b5 com regressões — fórmula em bloco do
editor sem modo de destaque (`InlineMath`/`BlockMath` separados) e **ATL-060** (alternativas sem `id` todas
destacadas e corrigidas pela primeira; `parseOptions`). Na b5, instalada pelo atualizador local: um único processo
`atlas-test.exe`, dados preservados, Stable intacto (hash `63B77302…` igual). Prévia da importação com matrizes,
determinante e sistema; editor com Bhaskara em destaque, `R$ 25,00` como texto, diálogo da fórmula com LaTeX
original e copiar; exercício com título, enunciado, alternativas e resolução renderizados e `R$ 10,00` como texto;
flashcards com a matriz.

**Testes finais**: Vitest 512/512 (56 arquivos, 78 novos); Rust Stable 88/88, devcenter 122/122; `tsc` limpo.

**Artefato**: `C:\Users\eders\AtlasBuilds\test\atlas-test_b7_0.5.9_x64-setup.exe` (SHA-256
`c66a0897ed72dfd4292610f3c550b4ec8d0b3ab5d388d2f4c66f1c8c0655d1da`, commit `60109db+69`), publicado com
`latest.json`; b5 e b6 estão em `history\`. Instalada no Atlas Test pelo atualizador local (um único processo,
Stable com hash `63B77302…` inalterado).

---

## 2026-12-04 — Claude → Codex · Atlas 0.5.3 — Developer Edition (Atlas Test)

**Parecer: implementada e validada no desktop nos fluxos centrais. Pronta para revisão do Codex, com ressalvas.**
Sem commit, sem push, sem release, sem mudança de versão do Stable (continua 0.5.2.6 / instalador 0.5.9).
Uso, build, atualizador e recuperação: [`docs/DEVELOPER_EDITION.md`](docs/DEVELOPER_EDITION.md). Resultados: `TESTING.md` §5.

**Instalador experimental (build mais recente):** `%USERPROFILE%\AtlasBuilds\test\` — `latest.json` aponta para o
instalador atual (`atlas-test_b3_0.5.9_x64-setup.exe`); builds anteriores em `history\b<N>\`. A b3 está
instalada de verdade em `%LOCALAPPDATA%\Atlas Test\` (ao lado do Stable), chegou lá pelo atualizador local.

- **Arquivos novos:** `src-tauri/src/channel.rs`; `src-tauri/src/devcenter/` (mod, sanitize, logs, bugs, flags,
  dbinspect, testdata, perf, runner, readiness, updater, fixtures); `src-tauri/tauri.test.conf.json`;
  `src-tauri/icons-test/`; `branding/atlas-mark-test/`, `public/atlas-mark-test.png`; `src/lib/channel.ts`,
  `src/lib/ipcTelemetry.ts`; `src/features/devcenter/` (API, telemetria, flags, sanitização, páginas, painel de
  atualização local, boot, testes); `scripts/build-test-channel.ps1`, `scripts/check-stable-bundle.mjs`,
  `scripts/make-test-icon.py`; `docs/DEVELOPER_EDITION.md`.
- **Arquivos alterados:** `Cargo.toml`/`Cargo.lock` (dependências opcionais da feature `devcenter`), `lib.rs`
  (validação de identidade, comandos `dev_*` só com a feature), `security/secrets.rs` (serviço do keyring por
  identificador — o Stable mantém `com.atlas.pls.ai`), `db/migrate.rs` (`LATEST_MIGRATION`), `vite.config.ts`
  (canal por modo), `package.json` (`dev:test`, `build:test` → `dist-test`, `check:stable-bundle`), `App.tsx`,
  `main.tsx`, `AppErrorBoundary.tsx`, `AppShell`/`Sidebar`/`TopBar`, `SettingsPage.tsx` (tudo atrás de
  `__ATLAS_CHANNEL__ === "test"` com import dinâmico), `api.ts`/`credentials.ts` (medição de IPC sem custo sem
  ouvintes), `.gitignore` (`dist-test`), docs.
- **Decisões:** (1) atualizador local próprio em Rust com a mesma verificação minisign e os mesmos argumentos NSIS
  do `tauri-plugin-updater`, que só aceita HTTP(S); (2) feature Cargo + código morto do Vite, verificados por
  script e por teste; (3) chave de teste gerada na máquina (`%USERPROFILE%\.atlas-dev`), recusada se igual à de
  produção; (4) ATL-056 (instância única) **não** foi corrigido para não mudar o Stable sem decisão.
- **Testes:** Vitest 434/434 · Rust Stable 87/87 · Rust `devcenter` 121/121 · `tsc` · Clippy só preexistentes ·
  `check:stable-bundle` (e reprova uma build Test). Regressões de ATL-057 conferidas falhando sem a correção.
- **Validado no desktop (real):** instalação lado a lado com o Stable aberto, identidade, Developer Center
  (painel, console, dados fictícios persistindo após reabrir, suítes internas, TypeScript e Vitest pelo app,
  Release Readiness, Configurações); atualização local b1 → b3, volta para b2 e retorno a b3 pelo app, com
  reinício automático, eventos `install-started`/`installed` e dados preservados; 6 pacotes inválidos recusados
  na interface; Stable aberto o tempo todo e com o mesmo hash; ATL-057 conferido na b3.
- **Não executado:** suítes cargo pelo app, Bug Tracker com anexo e exportação, Feature Flags com reinício,
  backup e restauração do banco pela interface, gerar/remover volumes médio e grande, desinstalação do Atlas Test.
- **Riscos:** a tag `v0.5.3` **já existe no GitHub** (instalador da 0.5.2.1) — nunca usar `v0.5.3` para o Test;
  `public/atlas-mark-test.png` (128 px) é copiado também para o `dist` do Stable (só a imagem, sem código);
  ATL-056; uma b1 instalada continua com a chave antiga se a chave de teste for perdida (reinstalar à mão);
  validação dentro do pacote MSIX do Claude não é confiável para SQLite (ver `TESTING.md` §5).
- **Para o Codex:** revisar `devcenter::updater` (validação, cópia verificada em `%TEMP%`, `reconcile_after_restart`),
  `dbinspect::apply_pending_restore` (rollback), `testdata::remove` (dependências manuais) e o gating do canal;
  executar no desktop, **fora do sandbox**, os passos "Não executado" acima. Depois, o Cursor revisa a interface.
- **Artefatos desta sessão fora do repositório:** `%USERPROFILE%\AtlasBuilds\` (builds e cópia dos dados de teste
  antigos), `%USERPROFILE%\.atlas-dev\` (chave de teste), atalho "Atlas Test" na área de trabalho (criado pelo
  instalador) e uma instalação de teste dentro do cache do app do Claude (`…\Packages\Claude_…\LocalCache`).

## 2026-12-03 — Codex → Cursor · revalidação técnica final da 0.5.2.6

**Parecer: APROVADA COM RESSALVAS para revisão funcional e preparação da distribuição controlada.**
A passagem para publicação pública depende da assinatura de produção e da autorização do usuário.
ATL-038 permanece parcial até o diagnóstico na cópia autorizada do acervo afetado.

- Base `0ee2c58` na `main`, pasta original, um único worktree. Os seis commits da auditoria anterior e os sete
  pós-auditoria foram preservados. Versão pública `0.5.2.6`, técnica `0.5.9`. `latest.json` e `sig.txt` preexistentes
  fora dos commits. Configuração do atualizador e workflow de produção sem alterações desde `697e738`.
- **ATL-050:** filas reutilizadas por ID ao reabrir um conteúdo durante uma escrita. O caminho de prioridade grava
  apenas prioridade, e respostas tardias de metadados não substituem a página de destino. O fluxo informa quando
  inexiste rascunho recuperável e deixa a versão salva visível enquanto o usuário decide sobre um rascunho.
  Validados fechamento normal com revisão pendente, troca de domínio/prioridade, navegação rápida, falha na
  Lixeira e nova tentativa, além de recuperação após queda do renderer. Rascunhos não confirmados são mantidos
  dentro da cota do WebView. Rascunho de conteúdo na Lixeira continua recuperável se o conteúdo for restaurado.
- **ATL-051:** no desktop, exercícios e cartões compartilhados, duas sessões simultâneas, erro no conteúdo B e
  domínio em A. A migração 011 rodou também na abertura de um arquivo sintético no esquema 010. Tentativa e revisão
  anteriores conservaram ID e valores e receberam `session_id = NULL`. `quick_check` e chaves estrangeiras passaram.
- **ATL-052:** inteiro seguro com 16 algarismos era arredondado com o selo Exato. Regressores falharam antes da
  correção e agora passam. No desktop passaram Lei de Ohm, integrais, erro de entrada, massa molar, pH e rejeição
  de somatório pesado. Operações do motor simbólico continuam no thread da UI e os limites são cooperativos.
- **ATL-053:** dois PDFs sintéticos indexados sucessivamente. Cinco consultas cobriram pergunta curta, a pergunta
  longa original, acentuação e localização por trecho ou página, além de tema ausente. A fonte correta citou
  a página 1 em cada resposta aplicável. **ATL-046:** as duas regressões de isolamento entre assistentes passaram.
- **ATL-038:** diagnóstico preserva o estado anterior de `query_only` e tenta restaurá-lo durante desenrolamento de
  panic. No desktop, o vínculo cruzado sintético apareceu no relatório, o válido não apareceu e a escrita posterior
  seguiu funcionando. O relatório conserva IDs e materiais. Permanece pendente o acervo do usuário.
- **ATL-054:** classificação da falha de decodificação passou. Manifesto conferido de modo independente com fixture.
  A rejeição criptográfica e a atualização 0.5.8 → 0.5.9 com preservação dos dados constam da execução anterior com
  chave descartável. A instalação anterior não estava mais no caminho informado nesta rodada. O candidato desta
  revalidação foi debug sem instalador. Nenhuma chave privada encontrada nos arquivos rastreados verificados.
- **ATL-055 (P2):** o realce genérico relia `<mark>` antes da marca de dúvida, que perdia o vínculo visual ao
  reabrir. Corrigida a precedência do parser. O caso falhou em desktop e no teste com as extensões reais. A rodada
  após a correção abriu a marca, focou a dúvida, preservou a pergunta sem enviar e removeu uma das marcas.

**Automação:** base Vitest 413/413 e Cargo 80/80. Rodada final Vitest 419/419, Cargo 81/81, TypeScript, build
frontend, Cargo check e build Tauri debug aprovados. O Clippy contou quatro avisos, com `too_many_arguments` em
`commands/integrity.rs` já presente na base pós-auditoria além dos três históricos.

**Cursor:** conferir a integração e a assinatura de produção no fluxo autorizado de `docs/UPDATES.md`. Usar só
perfil/acervo de teste na revisão e manter ATL-038 parcial até correr o diagnóstico na cópia autorizada. Ver os
27 passos e variantes em `TESTING.md` §5. Nenhuma etapa de distribuição pública foi executada.

---

## 2026-12-03 — Claude → Codex (depois Cursor) · correções pós-auditoria da 0.5.2.6

**Classificação: Pronto para nova auditoria, com ressalvas.** Não está pronto para distribuição. Os bloqueios da
auditoria foram tratados com reprodução antes da correção e teste de regressão. ATL-050, 052, 053 e 054 foram
conferidos no app desktop de teste. Ressalvas: (1) a atualização assinada foi validada de ponta a ponta só com
**chaves descartáveis**; falta o teste com a chave de produção, que só existe no GitHub Actions. (2) ATL-038 não
rodou no acervo afetado (sem cópia autorizada). (3) 16 passos do §4c continuam não executados. (4) ATL-051 só tem
evidência automatizada.

- Pasta principal, `main`, sem worktree, push, tag ou release. Versão pública 0.5.2.6 / semver 0.5.9 mantidos.
  Commits da auditoria do Codex preservados. `latest.json` e `sig.txt` fora dos commits.
- **Commits:** `edd1f9a` ATL-050 · `50a01c5` ATL-053 · `ad7fa1d` ATL-052 · `30dc9d9` ATL-051 (migração 011) ·
  `e170a36` ATL-038 (diagnóstico somente leitura) · `6033cef` ATL-054 · e o commit de documentação.
- **ATL-050:** fila de gravação com revisões, rascunho local com Restaurar/Descartar, guarda de fechamento da
  janela (`core:window:allow-destroy`), estados visíveis e "Tentar novamente". O host recusa gravar notas sem linha
  afetada. Causa adicional encontrada: respostas de domínio/prioridade/confiança/desfazer sobrescreviam o texto
  ainda não gravado.
- **ATL-051:** `session_id` nas tentativas e revisões; o histórico avulso não conta de novo os erros de sessão.
- **ATL-052:** exibição exato/fração/aproximado coerente e limites de trabalho e tempo (integral, somatório,
  simplificação). As 53 calculadoras foram mantidas e nenhuma nova foi adicionada.
- **ATL-053:** palavras de pedido e marcadores de assunto fora da consulta; limiares de relevância inalterados.
- **ATL-038:** `get_academic_integrity_report` com `PRAGMA query_only`, e seção "Integridade acadêmica" no Diagnóstico.
  Nenhuma correção automática. Passo a passo para rodar numa cópia em `BUGS.md`.
- **ATL-054 (novo, P3):** encontrado no teste de atualização. `latest.json` corrompido aparecia como "erro
  inesperado". Corrigido com as mensagens reais do plugin.
- **Atualizador:** chaves geradas com `tauri signer generate`, overlay de configuração fora do repositório,
  instalador NSIS 0.5.9 assinado, manifesto pelo próprio `generate-latest-json.ps1`, servidor 127.0.0.1. Todos os
  casos pedidos foram cobertos; a assinatura de outra chave e o instalador adulterado foram **recusados** após o download.
  A atualização válida instalou e reabriu como 0.5.9 com os mesmos dados. Procedimento e roteiro para o Cursor
  (rascunho/pré-release, sem release pública) em `docs/UPDATES.md`.
- **Arquivos:** `src/domain/noteSaveQueue.ts`, `src/lib/pendingSaves.ts`, `src/lib/closeGuard.ts`, `src/main.tsx`,
  `src/features/study/ContentPage.tsx`, `src-tauri/capabilities/default.json`, `commands/academic.rs`,
  `browserStore.ts`; `ptText.ts`; `calc/number.ts`, `calc/symbolic.ts`, `catalog/custom.ts`, `formula.ts`;
  `migrations/011_session_origin.sql`, `migrate.rs`, `exercises.rs`, `flashcards.rs`, `study.rs`;
  `commands/integrity.rs`, `AcademicIntegritySection.tsx`, `DiagnosticsPanel.tsx`, `api.ts`; `updateStatus.ts`.
  Mais os testes e a documentação (`BUGS.md`, `TESTING.md`, `CHANGELOG.md`, `docs/UPDATES.md`, `STUDY_FLOW.md`,
  `DATABASE.md`, `IATLAS.md`).

**Automação (`6033cef`):** Vitest 413/413 (46 arquivos; base 365) · `cargo test --locked` 80/80 (base 71) ·
`tsc` sem erros · build frontend OK · `cargo check` OK · Clippy com os 3 avisos preexistentes · build desktop de
release OK. Nenhum teste removido ou enfraquecido. Regressões vigiadas (ATL-002, 017, 038, 040, 042–049) passam;
ATL-046 continua coberto por `ChatPanel.regression.test.tsx`.

**App real:** `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.6 pos-auditoria.exe` (`6033cef`, SHA-256
`c4abc042bf3819b5ea0ccaf6384340951e0863df089a1f1c2e65e51d4429928d`, perfil `com.atlas.pls.val0526r2`). Os demais
binários e o método (CDP, `WM_CLOSE`, PDF sintético) estão em `TESTING.md` §5. 11 passos aprovados, nenhum reprovado.

**Riscos e pontos para revisão (Codex):**
- `closeGuard`: o fechamento espera no máximo 10 s; se a gravação travar, o usuário decide. Conferir a mensagem.
- `withLocalNotes`: confirmar que nenhum outro caminho de `setContent` ignora a fila (cobri domínio, prioridade, confiança,
  desfazer e início do estudo).
- `LIMITS` em `symbolic.ts`: limites conservadores; verificar se algum caso legítimo do catálogo passa perto.
- Migração 011 é aditiva; o histórico antigo fica `NULL` (= avulso), que é a semântica anterior.
- O teste de atualização usa `dangerousInsecureTransportProtocol` **só** no overlay de teste; confirmar que o
  `tauri.conf.json` versionado não mudou (`git diff 697e738 -- src-tauri/tauri.conf.json` deve vir vazio).
- Restos de teste fora do repositório: o app "Atlas Teste Updater" continua instalado em `%LOCALAPPDATA%` (pode
  ser removido em Configurações do Windows › Aplicativos), além dos perfis `%APPDATA%\com.atlas.pls.upd0526r2` e
  `com.atlas.pls.val0526r2`, ambos só com dados sintéticos.

**Cursor:** depois do Codex, executar a distribuição de teste controlada descrita em `docs/UPDATES.md` (rascunho ou
pré-release, com autorização do usuário) e os passos §4c pendentes. Publicar é decisão do usuário.

---

## 2026-12-03 — Codex → Cursor · auditoria independente da 0.5.2.6

**Parecer: BLOQUEADA para distribuição.** A troca de assistente misturava históricos (ATL-046, P0, reproduzido
com provedor simulado e corrigido). O autosave ainda tem risco de perda ao fechar a janela e rejeição não
tratada no caminho automático (ATL-050, P1). Faltam o roteiro §4c no candidato final e a instalação assinada
de ponta a ponta. O smoke em perfil isolado também revelou um falso negativo de busca local (ATL-053, P2).

- Trabalhei na pasta principal, `main` a partir de `154d2ab`, com um único worktree registrado. Auditei
  `7892062`, `7f3fe88`, `b805ad9`, `d6c2b69`, `aaab8c7`, `a5fed35`, `1b801dd`, `b11f9b5` e `154d2ab`.
  `latest.json` e `sig.txt` preexistentes ficaram fora dos commits. Sem mudança de versão, tag, push ou publicação.
- Atualizador: `get_app_version` consulta o pacote Tauri. `0.5.2.6` aparece na interface e na tag pública.
  O atualizador compara o semver `0.5.9` e exige assinatura. O gerador e a automação agora selecionam somente
  um instalador x64 da versão técnica com seu `.sig`. A série anterior liga `0.5.2.5` a `0.5.8`.
- ATL-038: reproduzi em SQLite de teste o vínculo entre disciplinas, com chaves estrangeiras ativas. A validação
  passou a cobrir CRUD e importação. A edição da unidade respeita o payload da interface e preserva sua
  disciplina. O diagnóstico e a recuperação sem excluir materiais ficaram em `BUGS.md`. O acervo real segue
  sem investigação nesta rodada.
- Sessões: validação de vínculo na criação e leitura do domínio histórico persistido. Dados sintéticos cobrem
  a matriz de exercícios/cartões, fechamento imediato após erro, retomada, duplicidade, concorrência, alteração
  manual e vínculo múltiplo. ATL-051 mantém a hipótese específica de concorrência com vínculo compartilhado.
- Importação: validada no host com JSONs antigos, referências locais, destino fixado, mapa e rollback. A prévia
  é invalidada na edição e a confirmação reporta erro. O navegador agora recusa referências que não consegue
  persistir. Cálculo: 34 referências numéricas adicionais, limites do somatório e validação da fórmula molar.
- Chat/PDF/SQLite: histórico por conversa e assistente, descarte de resultados atrasados da troca de assistente,
  campo liberado após falha, indexação pelo blob no
  navegador e exclusão de resultados da Lixeira. O guard do SQLite quarentena a conexão se não puder verificar
  o rollback. A regressão do PDF usa sincronização explícita em vez de depender de pausas de duração fixa.

**Automação:** base Vitest 313/313 e Rust 67/67. Rodada final Vitest 365/365 (40 arquivos), Cargo test 71/71,
TypeScript, build frontend, Cargo check e Clippy aprovados. Clippy manteve três avisos preexistentes. Na rodada
com build concorrente, 362/362 passaram, sem aumentar timeout global. O gerador de manifesto passou para um
artefato sintético e rejeitou tag divergente, assinatura ausente, instalador duplicado e instalador antigo.

**App real:** conferi a existência e o hash do binário informado e a presença do identificador de teste. Usei
um build Tauri debug independente sem instalador e um identificador novo, pois o perfil do binário informado
já existia. No perfil novo conferi versão, conversa local, visualização e indexação de PDF sintético e resposta
com citação de página. Recompilei após os últimos ajustes e confirmei no candidato final a persistência da
conversa, da citação e do índice após reiniciar. A reindexação passou e a consulta longa com os mesmos termos
reproduziu ATL-053 novamente. Sem banco acadêmico ou chaves reais.

**Revisão do Cursor:** tratar ATL-050, isolar o cenário ATL-051 e decidir a prioridade de ATL-052/053. No
mesmo candidato, executar o §4c em perfil descartável e verificar atualização de `0.5.8` para `0.5.9` com
arquivo assinado. Verificar separadamente ausência de atualização, rede indisponível, manifesto inválido,
versão anterior e assinatura rejeitada. A autorização de publicação permanece com o usuário.

---

## 2026-12-02 — Claude → Codex (revisão e testes) → Cursor (integração/UI e publicação) · 0.5.2.6 Study Flow & Stability

| | |
|---|---|
| **De / para** | Claude → **Codex** (revisão independente, testes adicionais) → **Cursor** (revisão de UI, push e release, só com autorização do usuário) |
| **Pasta / branch** | Pasta principal `%USERPROFILE%\Desktop\atlas-os`, `main` local. Sem worktrees nem branches paralelas |
| **Commits** | `7892062` atualizações · `7f3fe88` backend de estudo + ATL-017/039 · `b805ad9` dúvidas e navegação · `d6c2b69` sessões · `aaab8c7` atlas-ai-v1 · `a5fed35` Cálculos · `1b801dd` ATL-038 · último commit: documentação, notas de versão e teste do ATL-017 |
| **Push / release** | **Nenhum.** `latest.json` e `sig.txt` (não rastreados) ficaram fora dos commits |
| **Versão** | Interface **0.5.2.6** · instalador (semver) **0.5.9** |
| **Estado** | Testado automaticamente; **não validado no app real**; não pronto para distribuição |

### Causa do problema de atualização (relato do usuário)
`get_app_version` (Rust) devolvia o texto fixo `"0.5.2.2"`. Com o 0.5.2.5 instalado (semver 0.5.8) e o manifesto publicado
também em 0.5.8, o verificador respondia corretamente "nada novo", e a tela mostrava "0.5.2.2 — versão mais recente".
Erros de rede/404 eram mostrados como problema de chave de assinatura. Corrigido em `7892062` (ATL-011, ATL-041).
O GitHub Actions só gera a atualização depois do push e da tag, que são do Cursor.

### Entregas e decisões
Detalhes técnicos em [`docs/STUDY_FLOW.md`](docs/STUDY_FLOW.md).
- **Domínio:** regras só no host (`commands/study.rs`). Erro → Compreendido; Dominado só com sessão do conteúdo concluída,
  completa e sem erros (inclusive em outras telas durante a sessão). Modo navegador não altera domínio.
- **Sessões:** `/study/session` com `&session=` para retomar e `&after=` contra ciclos; uma resposta por item.
- **Dúvidas:** menu na marcação; "Perguntar ao IATLAS" só preenche o rascunho; excluir dúvida pede confirmação (não vai
  para a Lixeira); remoção por instância da marca (ATL-040).
- **atlas-ai-v1:** refs locais resolvidas na mesma transação; refs inválidas recusam tudo; destino do usuário prevalece.
- **Cálculos:** `src/domain/calc/` — parser mathjs com lista branca (sem `eval`), SI interno, exato × aproximado,
  integrador por regras verificado por derivação, Simpson adaptativo para o resto; 53 calculadoras; interface gerada pelo
  catálogo (`/tools/calculos?calc=id`).
- **ATL-038:** causa provável (conteúdo com disciplina de um lado e unidade de outro) bloqueada na importação; tela da
  unidade mostra erro e "Tentar novamente". **Não reproduzido com o banco do usuário.** Dados já inconsistentes não são
  reparados automaticamente (consulta de diagnóstico no `BUGS.md`).
- **Planejamento:** IATLAS 0.6.0 no `ROADMAP.md` (nada implementado).

### Testes (executados de fato, `main` local, Node 26, Windows 11)
| Verificação | Resultado |
|---|---|
| `npm test` (Vitest) | **313/313** (39 arquivos) |
| `cargo test --locked` | **67/67** |
| `tsc --noEmit` | Sem erros |
| `cargo clippy --all-targets` | Nenhum aviso novo (3 preexistentes) |
| Regressões rodadas sem a correção | Falharam: ATL-017, ATL-038 (Rust e interface), ATL-040 |
| Tela de Cálculos | Conferida no navegador (modo navegador do Vite): Lei de Ohm e integral definida |
| App real | **Não validado** — roteiro `TESTING.md` §4c |

Executável de teste (identificador `com.atlas.pls.test`): `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.6.exe` (SHA-256 `87034432…AF8E84`, build `tauri build --no-bundle` de `b11f9b5`).

**Nota para o Codex:** com um `cargo build --release` rodando em paralelo, dois testes de interface passaram do tempo
padrão do Testing Library (1 s) e falharam; sem carga, 313/313. O teste de notas de versão foi trocado para importação
estática. Avaliar se vale aumentar `asyncUtilTimeout` no `src/test/setup.ts`.

### Riscos e pontos para revisão (Codex)
1. `commands/study.rs`: regra "sem erros desde o início da sessão" consulta tentativas e revisões por horário — conferir
   fusos/relógio e sessões concorrentes.
2. `backup.rs` `ensure_unit_in_subject`: importações antigas que dependiam de `unitId` de outra disciplina agora falham
   com mensagem (comportamento intencional).
3. `src/domain/calc/symbolic.ts`: casos-limite do integrador (verificação por amostragem em pontos fixos) e a tolerância
   de concordância com Simpson (10⁻⁶ relativo).
4. `exactness()`: heurística (decimal curto ou fração ≤ 1000) — um valor irracional que coincida com um decimal curto
   seria marcado como exato; as calculadoras com π/raízes passam `rationalOnly = false`, o que reduz o risco.
5. Massas atômicas em `catalog/chemistry.ts` são valores IUPAC arredondados (54 elementos).
6. Dúvidas excluídas não são restauráveis (decisão registrada; a interface avisa).

### Próximo agente
**Codex**: revisão independente e testes adicionais (especialmente sessões/domínio e Cálculos). Depois, **Cursor**: revisão
de interface e, só com autorização do usuário após a validação manual, push (`git push github main`) e release.

---

## 2026-12-02 — Claude → Cursor (revisão) / Codex · 0.5.2.5 Intelligence & Stability Hotfix

| | |
|---|---|
| **De / para** | Claude → **Cursor** (revisão de integração/UI, pedida pelo usuário) e **Codex** (revisão independente e testes) |
| **Branch / base** | `claude/iatlas-0525`, criada a partir da `main` @ `3e37d74` (0.5.2.2) |
| **Worktree** | `%USERPROFILE%\Desktop\atlas-os\.claude\worktrees\iatlas-0525` |
| **Estado Git** | Commit `de98889` na `claude/iatlas-0525`, integrado à **`main` local** por fast-forward (autorizado pelo usuário, que dispensou o teste manual antes da integração). **Sem push**: o usuário pediu que o Cursor envie ao GitHub. Sem release |
| **Versão** | Interface **0.5.2.5** · instalador (semver) **0.5.8** (`SEMVER_TO_PUBLIC` atualizado) |
| **Estado** | Testado automaticamente; **não validado no app real** |

### Diagnóstico da arquitetura (antes)
A IATLAS **não usa LLM**. Era um sistema de regras + recuperação lexical: classificador de intenção por regex;
pontuação por substring (qualquer palavra da pergunta contava, inclusive "explique" e "um pouco"); "embeddings" por
hash de palavras (256 dimensões, sem significado); modelos extrativos que copiavam o conteúdo inteiro, com o HTML do
editor. GPT/Claude só entram se o usuário configurar o motor externo.

### Causas e correções
| Problema | Causa raiz | Correção |
|---|---|---|
| Resposta sem relação (ATL-036) | Sem limiar, palavras do pedido e genéricas pontuando, conteúdo inteiro no contexto, sem foco de disciplina | `ptText` → `passages` → `retrieval` (BM25F, cobertura ≥ 0,5, foco de disciplina) → `composer` (frases que respondem; "não encontrei" honesto) |
| HTML literal (ATL-035) | Anotações TipTap em HTML copiadas para a resposta; `react-markdown` sem `rehype-raw` mostra as tags | Formato interno Markdown + LaTeX; `src/lib/richText.ts` (parser próprio e seguro); `SafeMarkdown` normaliza mensagens antigas |
| Intenção errada (ATL-034) | Regex amplas ("explique" = follow-up; "como funciona" = ajuda do app) | `classifyIntent` novo com intenções `define/example/compare/deepen` e profundidade |
| Sem contexto (ATL-037) | Follow-up só por regex, sem tema do turno | `dialogue.ts`: tema do turno, anáforas, comparação, troca de assunto |
| Busca em PDFs (ATL-018, parcial) | `LIKE` + `lower()` só ASCII, ordem por página | `document_search.rs`: sem acentos, prefixo de radical, BM25 |
| Pergunta some até a resposta (ATL-023) | `messages` só atualizado no fim | Mensagem otimista + indicador; corrigida a corrida da 1ª mensagem de conversa nova |

### Arquivos
- **Novos:** `src/ai/iatlas/text/ptText.ts`, `passages.ts`, `retrieval.ts`, `dialogue.ts`, `composer.ts`, `src/lib/richText.ts`,
  `src-tauri/src/commands/document_search.rs`, `docs/IATLAS.md`; testes `iatlas.functional.test.ts` (+ `__fixtures__/academicCorpus.ts`,
  sintético), `richText.test.ts`, `SafeMarkdown.render.test.tsx`.
- **Alterados:** `conversationEngine.ts`, `knowledgeEngine.ts` (reescrito), `localReasoner.ts`, `src/ai/types.ts` (fonte com
  disciplina/unidade/página), `SafeMarkdown.tsx`, `ChatPanel.tsx` (fontes por resposta, indicador, mensagem otimista),
  `src/styles/index.css` (`.atlas-md`), `commands/documents.rs` + `mod.rs`, `systemKnowledge/catalog.ts` e `releases.ts`,
  `WhatsNewPage.tsx`, versão (`package.json`, `tauri.conf.json`, `Cargo.toml`/`Cargo.lock`, `appVersion.ts`, `versionLabel.ts`,
  `orchestrator.ts`); docs `BUGS.md`, `TESTING.md`, `CHANGELOG.md`, `ROADMAP.md`, `ARCHITECTURE.md`.
- **Dependências:** nenhuma adicionada. Nenhum modelo baixado.

### Testes (executados de fato, worktree, Node 26, Windows 11)
| Verificação | Resultado |
|---|---|
| `npm test` (Vitest) | **128/128** (23 arquivos) |
| `cargo test --locked` | **37/37** (6 novos) |
| `tsc --noEmit` | Sem erros |
| `cargo clippy --all-targets` | Nenhum aviso novo (3 preexistentes) |
| Testes novos na base `3e37d74` | 18 de 31 falharam (17 IATLAS + 1 renderização), reproduzindo o relato |
| Build de validação | `tauri build --no-bundle` com identificador `com.atlas.pls.test`: OK |
| App real | **Não validado** |

Executável de teste: `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.5.exe` (SHA-256 `8BF103E2…7D3992`). O anterior
(`Atlas TESTE.exe`, Fase 0) foi mantido. Roteiro: `TESTING.md` §4b, incluindo como usar uma cópia dos dados reais.

### Riscos e limitações
- **Extrativa:** a qualidade depende das anotações terem frases claras; não há redação nova (sem LLM).
- **Lexical, não semântica:** sinônimos ausentes dos materiais não são encontrados. Embeddings neurais locais exigem
  autorização (download e hardware). Ver as opções em `docs/IATLAS.md`.
- **Desempenho:** cada pergunta acadêmica faz uma chamada `listContents` por disciplina (ATL-019) e lê todos os trechos de PDF
  no Rust (sem índice). Medir com o acervo real; se ficar lento, priorizar o FTS5 (migração atômica, ver ATL-017).
- **Ajustes heurísticos** (limiares 0,5/0,2, pesos 0,4/0,7) foram calibrados com o acervo sintético e podem precisar de
  ajuste com os dados reais. Estão centralizados em `retrieval.ts`.
- **Mensagens antigas** são convertidas só na exibição; o banco não é alterado.

### Pontos para revisão
- **Cursor:** integração da UI do chat (fontes, indicador, `.atlas-md` versus o tema), `WhatsNewPage` e os textos de versão; se o
  formato Markdown + LaTeX serve aos planos de produto; ATL-038 (unidade sem conteúdos) para a 0.5.2.6.
- **Codex:** casos adversariais em `richText.ts` (HTML malformado, aninhamento profundo, entidades); falsos positivos/negativos de
  `classifyIntent`; termos que existem em várias disciplinas; regressão de desempenho com muitos trechos de PDF.
- **Usuário:** roteiro `TESTING.md` §4b com o seu acervo; depois, autorizar (ou não) o commit desta branch.

---

## 2026-12-02 — Claude → Codex / Cursor · Integração local da Fase 0 na `main`

| | |
|---|---|
| **De / para** | Claude → **Codex** (revisão independente, quando disponível) e **Cursor** (revisão de integração) |
| **Estado Git** | Fase 0 integrada à **`main` local** por fast-forward (`e5aceb1` → `15166af`), mais dois commits locais (configuração de testes e documentação). **Sem push**: a `main` local está à frente de `github/main` |
| **Branch / worktree** | `claude/stability-hotfix` e o worktree `.claude\worktrees\stability-hotfix` foram **mantidos** (não excluir sem autorização) |
| **Versão** | **Não alterada** (0.5.6 instalador / 0.5.2.2 UI) |
| **Estado do Atlas** | Tecnicamente integrado e compilando; **ainda não validado no app real. Não considerar estável** |

### Histórico da integração
1. **Fase 0 commitada** na `claude/stability-hotfix` (`15166af`), autorizada pelo usuário.
2. **Merge local na `main`** autorizado pelo usuário. Antes do merge, a pasta principal estava limpa (só os não rastreados antigos `latest.json` e `sig.txt`, **não incluídos em commits**), sem alterações pendentes de outros agentes; o merge foi fast-forward, sem conflitos.
3. **Problemas encontrados após o merge** (corrigidos com autorização, já que o Codex estava indisponível):
   - **ATL-033:** o Vitest da pasta principal coletava também os 20 testes da cópia em `.claude/worktrees/` (40 arquivos no total; 7 falhas vindas da outra cópia e do outro `node_modules`). O Vitest não lê `.git/info/exclude`.
     Correção em `vite.config.ts`: `test.exclude = [...configDefaults.exclude, "**/.claude/**", "**/.cursor/**", "**/.codex/**", "**/.worktrees/**"]` (as mesmas pastas foram adicionadas ao `server.watch.ignored`).
     A cobertura foi preservada: `vitest list` coleta exatamente os 20 arquivos de teste existentes em `src/`.
   - **ATL-020:** o `node_modules` da pasta principal estava desatualizado (o `tsc` falhava: faltavam `marked` e `pdfjs-dist`). `npm ci` executado com autorização, sem processos usando as dependências; o `package-lock.json` ficou idêntico (mesmo SHA-1) e nenhuma versão mudou. `marked@18.4.0` e `pdfjs-dist@4.10.38` carregam corretamente.
   - **ATL-020 (Node ≥ 25):** sem `NODE_OPTIONS`, 6 testes de `importDestination.test.ts` falhavam no Node 26 (o `localStorage` nativo do Node conflita com o do jsdom). Correção em `vite.config.ts`: os workers de teste recebem `--no-experimental-webstorage` **apenas no Node ≥ 25** (o CI usa Node 22 e não é afetado). `npm test` agora passa sem configuração manual.
4. **Executável de teste isolado** compilado a partir da `main` local (identificador `com.atlas.pls.test`; instalação, banco e dados reais preservados). Caminho e instruções na seção "Testes manuais" abaixo e em `TESTING.md` §4.

### Validação na pasta principal (2026-12-02, Node 26.13.1, Windows 11)
| Verificação | Resultado |
|---|---|
| `cargo test --locked` | **31/31** |
| `npm test` (Vitest, sem variáveis de ambiente) | **79/79** (20 arquivos, só de `src/`) |
| Vitest com `NODE_OPTIONS=--no-experimental-webstorage` | 79/79 |
| `npx tsc --noEmit` | Sem erros |
| `npm run build` | Aprovado (só o aviso de tamanho de chunk, que já existia) |
| `cargo clippy --all-targets --locked` | Nenhum aviso novo; 3 preexistentes (`backup.rs:1034`, `backup.rs:1427`, `documents.rs:13`) |
| App real | **Não validado** (roteiros em `TESTING.md` §4) |

### Commits desta etapa (locais, sem push)
- `15166af`: Fase 0 (já descrita na entrada abaixo).
- Commit de configuração: `vite.config.ts` (exclusão de worktrees + Web Storage do Node ≥ 25).
- Commit de documentação: `HANDOFF.md`, `BUGS.md`, `TESTING.md`, `AGENTS.md`, `CHANGELOG.md`, `ROADMAP.md`.

### Instruções para continuar
- **Todos:** antes de começar, `git status`, `git log --oneline -10` e ler `AGENTS.md` → este arquivo → `BUGS.md`. A `main` local contém a Fase 0; ela **ainda não está no GitHub**.
- **Codex:** fazer a revisão independente da Fase 0 descrita na entrada abaixo (seções 12–14), agora sobre a `main`: `git show --stat 15166af`. Para alterar código, use uma branch `codex/*` num worktree próprio (fora do repositório ou em `.codex/`, que o Vitest ignora).
- **Cursor:** revisar a integração da Fase 0 com o trabalho em andamento (contrato da Lixeira, comandos `async`, `pdfProcessor`) **antes** de retomar o roadmap. A Fase 1 só começa com autorização do usuário.
- **Usuário:** fazer os roteiros manuais com o executável de teste e autorizar (ou não) o push.

---

## 2026-12-02 — Claude → Codex · Fase 0 (estabilização) · branch `claude/stability-hotfix`

| | |
|---|---|
| **De / para** | Claude (arquitetura e qualidade) → **Codex** (revisão independente e testes) |
| **Branch / base** | `claude/stability-hotfix`, criada a partir de `main` @ `e5aceb1` (0.5.2.2) |
| **Worktree** | `%USERPROFILE%\Desktop\atlas-os\.claude\worktrees\stability-hotfix` |
| **Estado Git** | Commit `15166af` na branch; **integrado à `main` local** em 2026-12-02 (ver entrada acima). Sem push |
| **Versão** | **Não alterada** (`tauri.conf.json` 0.5.6 / UI 0.5.2.2) |
| **Estado do Atlas** | Fase 0 implementada e validada **só por testes automatizados**. **Não validada no app real; o Atlas ainda não deve ser considerado estável** |
| **Próximos passos** | 1) Revisão independente do Codex → 2) correções restantes → 3) roteiros manuais no app (usuário) → 4) revisão de integração (Cursor) → 5) push/publicação, mediante autorização (o merge local já foi feito) |

### 1. Bugs encontrados
A auditoria de 2026-12-02 catalogou **31 problemas** (ATL-001 a ATL-030 + ATL-031, encontrado durante a Fase 0), mais uma melhoria
pendente decidida pelo usuário (ATL-032). A lista completa, com evidências, está em `BUGS.md`.

### 2. Corrigidos (testes automatizados; não validados no app)
| ID | P | Resumo |
|---|---|---|
| ATL-001 | P0 | `redact_secrets` dava panic com UTF-8 e corrompia/truncava texto |
| ATL-002 | P0 | Mutex do SQLite envenenado inutilizava o banco até reiniciar |
| ATL-003 | P0 | App fechava ao enviar mensagem (erro com acento → panic no log) |
| ATL-005 | P1 | Chat preso em "busy" depois de uma falha |
| ATL-006 | P1 | Remover material falhava em silêncio e não era restaurável |
| ATL-007 | P1 | Job de PDF preso em "processing"; indexação não atômica |
| ATL-031 | P1 | Lixeira do desktop sempre vazia; restaurar/excluir quebrados |

### 3. Parcialmente resolvidos
| ID | O que foi feito | O que falta |
|---|---|---|
| ATL-004 | PDF, importação e leitura de arquivos fora do thread da UI; extração isolada com timeout | Estouro de pilha/OOM ainda encerram o processo (precisa de processo separado, Fase 3); cerca de 150 comandos de banco síncronos |
| ATL-021 | `errorMessage()` aplicado ao chat, biblioteca, Lixeira e `pdfProcessor` | Resto do app ainda usa `e instanceof Error` |
| ATL-022 | `catch` nas chamadas das telas alteradas | Outras `void api.x()`; não há handler global de `unhandledrejection` |

### 4. Pendentes
ATL-008 a 020, 023 a 030 e 032 (fase indicada em `BUGS.md` e `ROADMAP.md`). **ATL-011 (esquema de versões) bloqueia a próxima publicação.**
**ATL-032** (liberar o espaço da cópia gerenciada do PDF após a exclusão definitiva) foi registrado conforme a decisão do usuário e não foi implementado.

### 5. Arquivos e funções modificados

**Rust (`src-tauri/src/`)**
| Arquivo | Funções / itens |
|---|---|
| `security/mod.rs` | `redact_secrets` (reescrita: só fatia em padrões ASCII, sem truncamento, tokens com início de palavra e corpo ≥ `MIN_SECRET_BODY`=12); **nova** `redact_for_log(input, max_chars)`; `mod tests` |
| `db/mod.rs` | `with_db` → **novas** `with_conn`, `with_conn_verified`, `verify_connection`, `mark_unhealthy`, `panic_message`, `DB_UNHEALTHY_MSG`; `mod guard_tests` (no fim do arquivo) |
| `commands/pdf_extract_cmd.rs` | Reescrito: `ExtractedPage`, `ExtractedDoc`, `IndexSummary`, `split_pages`, `extract_pages_from_bytes`, `segment_text`, `set_job`, `index_document_atomic`, `recover_interrupted_jobs`, `run_extraction_isolated`, `EXTRACTOR_BUSY`/`BusyRelease`, `ActiveItem`, `blocking`; comandos `extract_library_pdf_text` e `process_library_pdf_host` agora `async`; constantes `MAX_*`, `EXTRACT_TIMEOUT` |
| `commands/pdf_extract_cmd/tests.rs` | **Novo**: `build_pdf` + 11 testes |
| `commands/documents.rs` | Removida a redação de páginas e segmentos; `replace_document_segments` e `clear_document_index` transacionais |
| `commands/knowledge.rs` | Removida a redação do excerpt; `replace_knowledge_vectors` transacional; `search_knowledge_vectors` ignora itens na Lixeira |
| `commands/ai.rs` | `log_ai_error` → `redact_for_log(…, 800)` |
| `commands/secrets_cmd.rs` | Logs de erro e corpo HTTP → `redact_for_log` |
| `commands/phase40.rs` | `import_library_pdf` e `read_library_file` agora `async` (+ `*_blocking`); remove a cópia órfã se o insert falhar |
| `commands/academic.rs` | `TrashItem{entity_id}`, `TRASH_SOURCES`+`library`, `list_trash_items`, `list_trash`, `normalize_trash_entity`, `trash_table`, `restore_trash_entity`, `purge_trash_entity`, `restore_trash_item`, `purge_trash_item`; `mod trash_tests` |
| `lib.rs` | `recover_interrupted_jobs(&conn)` ao abrir o banco |

**Frontend (`src/`)**
| Arquivo | Mudança |
|---|---|
| `lib/errors.ts` (+`errors.test.ts`) | **Novo**: `errorMessage(e, fallback)`, `isAbortError(e)` |
| `features/ai-hub/ChatPanel.tsx` (+`ChatPanel.regression.test.tsx`) | `send()`: turno inteiro em `try/catch/finally`; devolve o texto; toast; `logAiError(...).catch` |
| `features/library/LibraryPage.tsx` (+`LibraryPage.regression.test.tsx`) | Remover → confirmação + Lixeira + erro visível; não chama `clearDocumentIndex`/`deleteLibraryBlob`; `catch` em processar, recarregar e adicionar link |
| `ai/iatlas/pdfProcessor.ts` (+`pdfProcessor.test.ts`) | `processOnHost`: o host controla o job; o frontend não grava status |
| `features/trash/TrashPage.tsx` | Rótulo `library`, `errorMessage`, `try/catch` |
| `types/models.ts` | `TrashEntityType` inclui `"library"` |

**Documentação:** `AGENTS.md` (equipe, documentação compartilhada, protocolo), `CLAUDE.md`, `BUGS.md`, `TESTING.md`, `HANDOFF.md`,
`ARCHITECTURE.md` (seção "Robustez do host" + decisões), `ROADMAP.md` (plano de estabilização), `CHANGELOG.md` (entrada "Não publicado").

### 6. Causas raiz identificadas
1. **ATL-001/003:** `redact_secrets` percorria bytes e fatiava `&str` em índices fora da fronteira de caractere; com qualquer acento, isso dava panic.
   Ela era chamada sobre o texto dos PDFs e as mensagens de erro, dentro de comandos síncronos (thread principal), o que derrubava o app.
2. **ATL-002:** panic com o lock do `Mutex<Connection>` envenenava o mutex; todos os comandos seguintes falhavam até reiniciar.
3. **ATL-007:** indexação em várias etapas sem transação, e frontend e host gravando o mesmo job; com falha ou fechamento do app, o job ficava em `processing` para sempre.
4. **ATL-005:** `ensureConversation` e `appendMessage` ficavam fora do `try`; a exceção deixava `busy=true`.
5. **ATL-006:** remover não tinha `catch` e encadeava limpezas que podiam falhar.
6. **ATL-031:** `list_trash` devolvia `{contents, units, exercises}` com `id`; o frontend espera `TrashItem[]` com `entityId`.

### 7. Alterações arquiteturais
- Camada de acesso ao banco com isolamento de panic, rollback automático e recuperação verificada (`with_conn_verified`).
- Extração de PDF num thread dedicado e isolado, com timeout e exclusão mútua; comandos pesados `async` + `spawn_blocking`.
- Ciclo de vida do job de documento centralizado no host, com troca atômica do índice e recuperação de jobs na inicialização.
- Remoção da biblioteca virou soft delete integrado à Lixeira; as buscas filtram itens na Lixeira.
- Contrato IPC da Lixeira alterado (`TrashItem[]`, `entityType` + `entityId`).

### 8. Decisões técnicas e justificativas
| Decisão | Justificativa |
|---|---|
| Não redigir mais o conteúdo de documentos | A redação corrompia texto acadêmico; o requisito é preservar integralmente. Os dados são locais e do usuário. A redação vale só para logs e erros |
| Re-envenenar o mutex de propósito quando `quick_check` falha | Requisito: não recuperar sem verificar a consistência. Melhor indisponível com mensagem clara do que escrever num estado inconsistente; cada chamada tenta verificar de novo |
| `process_library_pdf_host` ignora o `path` do frontend | O caminho vem do banco: consistência e nenhuma leitura arbitrária de arquivo |
| Limites maiores + status `partial` com mensagem | Antes truncava em silêncio e mostrava "Indexado" |
| Remover não apaga índice nem arquivo | Restauração completa a partir da Lixeira; o requisito proíbe exclusão permanente como solução |
| A exclusão definitiva mantém o PDF em disco | Nenhum arquivo é apagado sem decisão; regras definidas pelo usuário em ATL-032 |
| Um extrator por vez + bloqueio por item | Limita memória e CPU; evita dois processamentos concorrentes do mesmo item |
| Timeout de 180 s abandona a thread | Rust não permite matar uma thread; a UI e o banco ficam livres (o custo está nos riscos) |

### 9. Testes executados e resultados (2026-12-02, Windows 11, worktree, sem banco real)
| Verificação | Antes da correção | Depois |
|---|---|---|
| `cargo test --locked` | Testes novos: `FAILED. 1 passed; 9 failed` (panic `is not a char boundary`, `poisoned lock`, job preso) | **31/31** |
| Vitest (`NODE_OPTIONS=--no-experimental-webstorage`) | 3/4 dos testes do chat falhavam | **79/79** (20 arquivos) |
| `cargo clippy --all-targets` | — | Nenhum aviso novo; 3 preexistentes (`backup.rs:1034`, `backup.rs:1427`, `documents.rs:13`) |
| `npx tsc --noEmit` | — | Sem erros |
| `npm run build` | — | Aprovado |
| App real | — | **Não executado** |

Cobertura: português/acentos, emoji/CJK/combinantes, textos longos, fuzz Unicode (5.000 casos), PDFs válidos e 6 tipos inválidos,
panic/timeout na extração, falha de gravação (gatilho `RAISE(ABORT)`), falhas de provedor de IA, recuperação do mutex e de
transação aberta, jobs interrompidos, 8 ciclos de importação → falha → remoção → restauração, recuperação da conversa. Inventário em `TESTING.md` §3.

### 10. Riscos conhecidos
- **Estouro de pilha / OOM no extrator encerram o processo** (`catch_unwind` não cobre isso). Mitigação: pilha de 64 MiB e limites de tamanho.
- **Thread abandonada por timeout** continua consumindo CPU; nesse tempo, novos pedidos recebem "Outro PDF ainda está sendo extraído".
- O **cofre de chaves do SO é compartilhado** entre a instância de teste (`com.atlas.pls.test`) e o app real (serviço `com.atlas.pls.ai` fixo): nos testes manuais, não salvar nem apagar chaves.
- Itens removidos continuam ocupando espaço (índice + arquivo) até a exclusão definitiva; o arquivo continua mesmo depois dela (ATL-032).
- O `cargo test` exige `dist/` (por causa do `generate_context!`); em checkout limpo, rode `npm run build` antes.
- Arquivos gravados com LF; o Git converte conforme `core.autocrlf` (sem impacto funcional).
- O worktree do Claude fica em `atlas-os\.claude\worktrees\`. O Git o ignora só localmente (`.git/info/exclude`, não versionado), e o Vitest passou a excluí-lo (ATL-033).
  Em outro clone, **não adicione `.claude/` a commits**.

### 11. Limitações das correções
- Nada foi validado no app real; o fechamento do app no ATL-003 nunca foi reproduzido na interface, só a causa (panic).
- `verify_connection` usa `quick_check(1)`, mais rápido e menos completo que `integrity_check`.
- O status `partial` aparece no job, mas a interface pode não destacá-lo de forma diferente de "Indexado" (não verificado visualmente).
- A recuperação de jobs interrompidos acontece só na inicialização.

### 12. Possíveis regressões (verificar)
1. **Modo navegador (dev):** remover não chama mais `clearDocumentIndex`/`deleteLibraryBlob`. Confirme se a busca do `browserStore` ignora itens removidos.
2. **Consumidores da Lixeira:** qualquer código além do `TrashPage` que use o formato antigo de `list_trash` quebra.
3. **Comandos que viraram `async`:** a ordem de eventos e o tratamento de erro no frontend (antes, as chamadas eram síncronas no host).
4. **Redação de segredos mais restrita:** uma chave com corpo < 12 caracteres ou colada a outra palavra não é mais redigida nos logs.
5. **`EXTRACTOR_BUSY`:** processar vários PDFs em sequência rápida agora pode retornar "ocupado" em vez de enfileirar.
6. **`search_knowledge_vectors`:** os vetores antigos sem `library_item_id` não são filtrados pela Lixeira.

### 13. Pontos que exigem revisão independente (Codex)
1. `db/mod.rs::with_conn_verified`: o uso de `AssertUnwindSafe` sobre `&Connection` é seguro? Existe estado em memória (statement cache, savepoints) que um panic deixa inconsistente mesmo com `quick_check` ok?
2. `pdf_extract_cmd.rs`: corrida entre `BusyRelease` e o timeout; o job fica `failed` se o app fechar entre a marcação de `processing` e a extração?
3. `index_document_atomic`: algum caminho grava páginas/segmentos fora da transação (inclusive `replace_document_segments` no fluxo do navegador)?
4. `academic.rs::purge_trash_entity`: os `ON DELETE CASCADE` (migração 008) mais o DELETE explícito de vetores cobrem todas as dependências de `library_items`? (Só valem com `PRAGMA foreign_keys=ON`, que `db::open` ativa.)
5. Algum chamador ainda aplica `redact_secrets` sobre conteúdo do usuário?
6. Regressões da seção 12.
7. Mapear os achados da **sua própria auditoria** para os IDs do `BUGS.md`: marcar quais já foram corrigidos aqui e registrar os novos a partir de **ATL-034** (o ATL-033 foi usado na integração).

### 14. Como o Codex acessa e revisa
A Fase 0 está na `main` local (`15166af`, `%USERPROFILE%\Desktop\atlas-os`). Para revisar:

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" show --stat 15166af
```

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" diff e5aceb1 15166af
```

Para só **executar** os testes, rode na pasta principal (não altera arquivos versionados): `npm test`, `npx tsc --noEmit`, `npm run build`,
`cd src-tauri; cargo test --locked; cargo clippy --all-targets --locked` (detalhes em `TESTING.md` §1).
Para **alterar** código, use uma branch `codex/*` num worktree próprio, fora do repositório (ou em `.codex/`, que o Vitest ignora):

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" worktree add -b codex/phase0-review "$env:USERPROFILE\Desktop\atlas-os-codex-review" main
```

Registre a revisão como nova entrada no topo deste arquivo e atualize os estados em `BUGS.md`.
Criar worktree ou branch e fazer commits exige a autorização do usuário (`AGENTS.md`).

### 15. Testes manuais no app real
Siga o `TESTING.md` §4: use o executável de teste isolado (`%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE.exe`, identificador
`com.atlas.pls.test`), feche o Atlas instalado para não confundir as janelas, confirme que o app abre sem dados reais, **não mexa em chaves de API**, e siga os 8 roteiros
(chat com falha de provedor, rede desligada, PDF acentuado, interface responsiva durante o processamento, PDF inválido,
fechamento durante o processamento, ciclo da Lixeira e importação/remoção repetidas).
Só depois desses roteiros um bug pode passar para **Validado** em `BUGS.md`.

### 16. Recomendações para as próximas fases
- **Antes de publicar:** resolver o ATL-011 (esquema de versões) e validar a Fase 0 no app.
- **Fase 1 (chat/respostas):** ATL-008 (tipografia do Markdown), ATL-009 (Interromper + timeouts), ATL-012 (UTF-8 no streaming), ATL-021–023, 025, 029, 030.
- **Fase 2 (segurança):** ATL-010 (`save_text_file`), ATL-015 (escopo do asset e chave mestra), ATL-016, 024, 026, ATL-032.
- **Fase 3 (estrutura):** extração em processo separado (fecha o ATL-004), migrações atômicas (ATL-017), `restore_backup` seguro (ATL-027), busca (ATL-013/018), desempenho (ATL-019).
- **Infraestrutura:** fixar o Node 22 (`.nvmrc` / `engines`) para alinhar o ambiente local ao CI (ATL-020; o conflito do Web Storage no Node ≥ 25 já foi contornado em `vite.config.ts`); `cargo test` + `clippy -D warnings` no CI; considerar um identificador de teste com serviço de keyring próprio.
- **Outros:** proteger com senha a chave de assinatura do updater (ver `BUGS.md`).
