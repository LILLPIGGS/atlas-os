# Contas do Atlas — segurança (0.6.0)

Complementa [`ACCOUNTS.md`](ACCOUNTS.md). Lista o que é protegido, como, e o que **não** é protegido.

## 1. O que é guardado e onde

| Dado | Onde | Observação |
| --- | --- | --- |
| Senha | Em lugar nenhum | Só passa pelo comando de login/cadastro/troca e vai direto ao Supabase por HTTPS. |
| Refresh token | Gerenciador de Credenciais do Windows, serviço `<identificador>.auth`, conta `session` | Um por canal (`com.atlas.pls.auth`, `com.atlas.pls.test.auth`). Gira a cada renovação. |
| Access token (JWT) | Memória do processo Rust | Nunca vai ao WebView, a logs nem ao disco. |
| Sessão de recuperação de senha | Memória do processo Rust | Descartada ao concluir, ao sair ou ao fechar o Atlas. |
| E-mail, nome, ID, datas | `profiles\registry.json` (texto) | Necessário para mostrar a conta sem internet. Não contém segredo. |
| URL e chave pública do projeto | Embutidas na compilação **ou**, só no Atlas Test, `auth\supabase.json` | A chave anon/publishable é pública por definição; a proteção dos dados é o RLS. |
| Dados de estudo da conta | `profiles\<uuid>\` | Banco SQLite, biblioteca e backups, sem criptografia (como o modo local). |

`Debug` de `Session`, `StoredSession` e `SupabaseConfig` oculta tokens e chaves; erros do servidor são reduzidos
a um código e a uma mensagem em português, sem repetir o corpo da resposta.

## 2. Controles

- **Sem chave administrativa no cliente.** `config::validate_public_key` recusa JWT com `role` diferente de
  `anon` (ex.: `service_role`) e chaves `sb_secret_…`; só aceita `sb_publishable_…` ou um JWT anon. URL só
  `https://`, exceto `http://` para `localhost`/`127.0.0.1` (Supabase local).
- **RLS por usuário** (`supabase/migrations/20261209120000_atlas_accounts.sql`): `profiles` com RLS ligado,
  `select`/`update` só da própria linha (`(select auth.uid()) = id`), `update` só da coluna `display_name`,
  nenhum privilégio para `anon`, sem `insert`/`delete` pelo cliente. Testado num Postgres real
  (`supabase/tests/atlas_accounts.pglite.test.ts`).
- **Exclusão autorizada no servidor.** `delete_my_account('EXCLUIR')` é `SECURITY DEFINER` com `search_path`
  vazio, executável só por `authenticated`, apaga só `auth.uid()` e exige login **com senha** nos últimos
  10 minutos (claim `amr` do JWT). Um token apenas renovado não basta; o Atlas pede a senha e reautentica antes.
- **Links colados.** Um link `…/auth/v1/verify?token=…` só é aceito do host do projeto configurado (link
  forjado para outro servidor é recusado). Tokens de um endereço de redirecionamento só valem depois que o
  servidor os confirma (`GET /auth/v1/user`).
- **Isolamento entre contas no mesmo PC.** Pasta, banco, biblioteca, chaves de IA e rascunhos por conta; a
  pasta ativa é decidida no Rust na partida, nunca pelo JavaScript. Pastas de outros perfis proibidas em
  `asset://` e no plugin `fs`. O ID da conta é validado como UUID canônico antes de virar caminho
  (sem `..`, sem separadores). Se o token salvo pertencer a outra conta que não a ativa, a sessão é recusada.
- **Operações duplicadas.** Uma trava por operação no Rust e botões desabilitados durante o envio.
- **Rede.** `reqwest` com rustls, tempo limite de 8 s para conectar e 20 s no total. Falha de rede nunca apaga
  token nem dados.

## 3. Problemas encontrados e corrigidos durante o desenvolvimento

- Link de recuperação forjado apontando para outro host seria aceito → validação do host (`client.rs`,
  testes `pasted_links_are_parsed_and_foreign_hosts_refused` e `recovery_link_after_browser_redirect_is_accepted`,
  que também recusa um token forjado).
- Chave `service_role` colada na tela do Atlas Test seria aceita → recusada (`config.rs`, testes
  `refuses_administrative_keys` e `test_channel_config_refuses_admin_keys_and_switching_while_signed_in`).
- Token salvo de outra conta abriria a pasta ativa → recusado como sessão expirada (teste
  `switching_users_isolates_profiles`).
- Travas `std::sync::Mutex` mantidas durante `await` → valores copiados antes de aguardar a rede.
- Arquivo `registry.json` corrompido impediria a abertura → preservado ao lado e o Atlas abre no modo local.

## 4. Limitações conhecidas (registradas no `BUGS.md`)

- **ATL-063 — o isolamento é lógico, não criptográfico.** Qualquer programa ou pessoa com a mesma conta do Windows
  lê os arquivos de qualquer perfil (como já acontecia com o modo local). A conta Atlas separa dados entre
  pessoas que usam o Atlas, não protege contra quem tem acesso à sessão do Windows. Não há criptografia em
  repouso (decisão: nada de criptografia improvisada; quem precisa disso usa BitLocker na conta do Windows).
  **Reduzido na 0.6.0 RC (2026-12-12):** a WebView não tem mais permissão `fs` nenhuma e o escopo `asset://` está
  vazio — a interface só chega aos arquivos pelos comandos Rust, que validam o perfil aberto; a exportação de texto
  usa um diálogo de salvar nativo e recusa a pasta de dados do Atlas e extensões desconhecidas (ATL-010). Testes
  `atl063_*` e `atl010_*`.
- **ATL-064 — corrigido na 0.6.0 RC.** Sair sem internet apaga a sessão do cofre e guarda só o refresh token numa
  fila de revogação (no cofre do Windows, até 8 itens). Quando a conexão volta, o Atlas renova e encerra essa
  sessão no servidor (`logout`); sessão já expirada sai da fila; falha de rede mantém o item. Minha conta mostra
  quantas revogações estão pendentes. Testes `atl064_*`.
- **ATL-065 — corrigido na 0.6.0 RC.** Excluir a conta tem a opção (marcada por padrão) "apagar os dados desta
  conta neste computador"; contas já excluídas ganham "Apagar dados deste computador…". A remoção acontece no
  próximo início, antes de qualquer perfil abrir: só pasta `profiles/<uuid canônico>` dentro da raiz, sem seguir
  links, mais as chaves de IA do perfil no cofre. **Não é apagamento seguro** (o SSD pode manter blocos; use
  BitLocker). Teste `atl065_*`.
- **ATL-066 — corrigido com ATL-056 (instância única por canal).** Uma segunda janela do mesmo canal é recusada.
- **CDX-013 — corrigido.** Depois de trocar de conta, nenhuma chamada online sai até reiniciar (`restart_required`),
  e a sessão em uso tem de ser da conta do perfil aberto.
- **ATL-067 — a exclusão depende do papel `postgres` poder apagar em `auth.users`** no projeto hospedado.
  Provado só no Postgres local; precisa da validação no projeto real (roteiro em `TESTING.md` §4e).
- Uma conta conectada abre os dados dela **sem internet** (local-first): quem tem acesso ao Windows da pessoa
  tem acesso aos dados, com ou sem conta.

## 5. Revisão recomendada

Pontos para o revisor: `account/config.rs` (validação de chave), `account/client.rs::parse_pasted_link`,
`account/mod.rs::ensure_fresh` (quando marca expirado), `account/profiles.rs::canonical_account_id` e
`other_profile_dirs`, `account/migration.rs::migrate` (reversão), e a função SQL `delete_my_account`.
