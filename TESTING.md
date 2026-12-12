# TESTING.md — Como testar o Atlas

Regra geral (ver [`AGENTS.md`](AGENTS.md) e [`CLAUDE.md`](CLAUDE.md)): **toda correção de bug vem com teste
de regressão que falha antes da correção e passa depois.** Os testes nunca usam o banco real do usuário
(`%APPDATA%/com.atlas.pls`) nem documentos pessoais.

## 1. Comandos

Pré-requisitos: Rust estável e **Node 22** (a versão do CI). As dependências são instaladas com versões travadas:

```powershell
npm ci
```

```powershell
cd src-tauri; cargo fetch --locked
```

| O quê | Comando (na raiz, salvo indicação) |
|---|---|
| Testes Rust | `cd src-tauri; cargo test --locked` |
| Lint Rust | `cd src-tauri; cargo clippy --all-targets --locked` |
| Testes frontend | `npm test` (= `vitest run`) |
| Tipos | `npx tsc --noEmit` |
| Build web | `npm run build` |
| Build Stable sem Developer Center (0.5.3) | `npm run build`, depois `npm run check:stable-bundle` |
| Testes Rust do Atlas Test (0.5.3) | `cd src-tauri; cargo test --locked --features devcenter` |
| Lint Rust do Atlas Test | `cd src-tauri; cargo clippy --all-targets --locked --features devcenter` |
| Interface do Atlas Test | `npm run build:test` |
| Build desktop do Atlas Test | `powershell -ExecutionPolicy Bypass -File scripts\build-test-channel.ps1` ([`docs/DEVELOPER_EDITION.md`](docs/DEVELOPER_EDITION.md) §2) |

**Node ≥ 25:** o `localStorage` nativo do Node conflita com o do jsdom. O `vite.config.ts` já desliga esse recurso nos
workers de teste quando o Node é ≥ 25, então nenhuma variável de ambiente é necessária. O CI continua no Node 22.

**Escopo do Vitest:** só os testes do projeto são coletados (`src/` e, desde a 0.6.0, `supabase/tests/`). As pastas de worktrees de agentes
(`.claude/`, `.cursor/`, `.codex/`, `.worktrees/`) são excluídas em `vite.config.ts`, porque contêm outra cópia do código
(ATL-033). Para conferir o que será executado: `npx vitest list --filesOnly`. Ao criar testes fora de `src/`, confira se não
caem nessas pastas.

Os testes Rust usam SQLite em memória (`Connection::open_in_memory()` + `db::migrate`) e PDFs gerados em código.
O `cargo test` precisa da pasta `dist/` para compilar o crate Tauri: se ela não existir, rode `npm run build` antes.

## 2. Política de fixtures

- **Proibido** versionar PDFs, textos ou bancos do usuário. PDFs de teste são gerados em código:
  `build_pdf(&[&str])` em `src-tauri/src/commands/pdf_extract_cmd/tests.rs` cria PDFs mínimos válidos
  (Helvetica/WinAnsi), um texto por página.
- Casos inválidos são gerados como bytes (vazio, aleatório, só cabeçalho, HTML renomeado, truncado, xref corrompido).
- Para simular falha de gravação, use um gatilho SQLite com `RAISE(ABORT, ...)` no banco de teste, como em
  `failure_during_indexing_preserves_previous_index_and_job`.
- Texto acadêmico de teste: português com acentos, `ç`, `ã`, travessão, aspas tipográficas, fórmulas, emoji,
  caracteres CJK e combinantes. Textos longos são gerados por repetição.

## 3. Inventário de testes de regressão — Fase 0

Rust (`cargo test --locked`: 31 testes, todos passando em 2026-12-02):

| Módulo | Testes | Bugs |
|---|---|---|
| `security::tests` | `atl001_portuguese_text_is_preserved_without_panic`, `atl001_emoji_and_unicode_are_preserved`, `atl001_long_academic_text_is_not_truncated`, `atl001_every_char_boundary_prefix_is_safe`, `atl001_ordinary_words_are_not_mangled`, `atl001_bearer_header_is_redacted`, `atl001_random_unicode_never_panics`, `atl003_error_message_with_accents_is_redacted_safely`, `atl003_log_truncation_counts_chars_not_bytes` | ATL-001, 003 |
| `db::guard_tests` | `atl002_panic_in_closure_does_not_disable_database`, `atl002_panic_inside_open_transaction_rolls_back`, `atl002_externally_poisoned_mutex_is_recovered_after_verification`, `atl002_panic_becomes_error_message_not_crash`, `atl002_failed_verification_keeps_database_blocked_until_healthy`, `atl002_success_with_open_transaction_is_rolled_back_and_reported`, `atl002_error_inside_transaction_rolls_back` | ATL-002 |
| `commands::pdf_extract_cmd::tests` | `valid_pdf_with_portuguese_text_is_extracted`, `invalid_pdfs_return_errors_without_panic`, `segments_respect_char_boundaries_and_cover_all_text`, `split_pages_large_single_block_is_char_safe`, `academic_text_is_stored_byte_for_byte`, `reindex_replaces_previous_index`, `failure_during_indexing_preserves_previous_index_and_job`, `truncation_is_reported_as_partial`, `interrupted_jobs_are_recovered_on_startup`, `consecutive_import_failure_remove_restore_cycles`, `isolated_extraction_contains_panics_timeouts_and_releases_extractor` | ATL-001, 004, 006, 007 |
| `commands::academic::trash_tests` | `atl031_library_item_goes_to_trash_and_restores_with_index`, `atl031_purge_only_affects_items_already_in_trash`, `atl031_unknown_types_are_rejected` | ATL-031, 006 |

Frontend (Vitest: 79 testes em 20 arquivos, todos passando em 2026-12-02):

| Arquivo | Cobre |
|---|---|
| `src/lib/errors.test.ts` | Erro do Rust em string, `Error`, objeto e fallback; `isAbortError` |
| `src/features/ai-hub/ChatPanel.regression.test.tsx` | Falha ao gravar a mensagem e ao criar a conversa não travam o chat; erro do provedor com acentos + `logAiError` rejeitado não geram rejeição não tratada; após um erro a próxima mensagem funciona e o histórico é recarregado |
| `src/features/library/LibraryPage.regression.test.tsx` | Falha ao remover mostra erro e permite tentar de novo; remover vai para a Lixeira sem apagar o índice; falha no processamento libera o botão |
| `src/ai/iatlas/pdfProcessor.test.ts` | Desktop: frontend não grava job; falha do host vira `failed` com a mensagem real; `partial` é repassado |

**Evidência do "antes":** com as correções revertidas no código de produção, os testes Rust novos davam
`FAILED. 1 passed; 9 failed` (panic UTF-8 `is not a char boundary`, `poisoned lock`, job preso). Nos testes
de frontend, 3 de 4 do chat falhavam. O registro ficou no relatório da Fase 0 em `HANDOFF.md`.

## 3a. Inventário de testes — 0.5.2.5 (IATLAS)

Vitest: 128 testes em 23 arquivos, todos passando em 2026-12-02 (`claude/iatlas-0525`). Rust: 37 testes (6 novos).

| Arquivo | Cobre | Bugs |
|---|---|---|
| `src/ai/iatlas/iatlas.functional.test.ts` (24) | Ponta a ponta via `runAssistantTurn`, com o acervo sintético `__fixtures__/academicCorpus.ts`. **Relevância:** eletronegatividade (pergunta do relato), geometria molecular, polaridade, vírgula, orações, geometria analítica × molecular (com fórmula), pergunta ambígua, assunto inexistente, assunto principal ausente, alternância entre disciplinas. **Contexto:** exemplo/relação, "explica melhor", comparação, troca de assunto, follow-up sem assunto, conversa longa. **Sistema:** saudação, capacidades, listagens, "como funciona" acadêmico. **Estabilidade:** PDF com `<script>`, falha numa disciplina, índice de PDF indisponível, anotação maliciosa, 25 perguntas seguidas | ATL-034, 035, 036, 037 |
| `src/lib/richText.test.ts` (15) | HTML do editor → Markdown: títulos, listas aninhadas, tabelas, `data-latex`, código; `script`/`style`/`iframe` descartados; links só `http(s)`; entidades; mensagens mistas | ATL-035, 025 |
| `src/components/SafeMarkdown.render.test.tsx` (7) | Renderização real: títulos, listas, tabelas, fórmulas, código com HTML de exemplo preservado, nada executável no DOM | ATL-035, 008 |
| `src/features/ai-hub/ChatPanel.regression.test.tsx` (+3) | Pergunta visível enquanto a IATLAS consulta + indicador; conversa antiga com HTML exibida formatada; fontes abaixo da resposta | ATL-023, 035 |
| `commands::document_search::tests` (Rust, 6) | Acentos, consulta sem acento, ordem por relevância (não por página), Lixeira e disciplina excluídas, consultas vazias, Unicode sem panic | ATL-018 |

**Evidência do "antes":** os 31 testes novos de frontend rodados na base `3e37d74` (sem as correções): 18 falharam
(17 da IATLAS + 1 de renderização). A pergunta do relato respondia com "**Uso da vírgula**" seguido de `<h2 …>`/`<p …>`
literais e misturava Eletronegatividade e Polaridade. O teste da pergunta visível (ATL-023) também falhou com a primeira
versão da correção, que tinha uma condição de corrida (ver `BUGS.md`).

## 3b. Inventário de testes — 0.5.2.6 (Study Flow & Stability)

Vitest: 313 testes em 39 arquivos; Rust: 67 testes. Todos passando em 2026-12-02 (`main` local).

| Arquivo | Cobre | Bugs |
|---|---|---|
| `src/lib/version.consistency.test.ts` | Mesma versão em `package.json`, `tauri.conf.json`, `Cargo.toml`, `appVersion.ts`; semver → rótulo público; comando Rust lê a versão do pacote; sem versões fixas na interface e no orquestrador; notas de versão começam pela atual | ATL-011 |
| `src/features/updates/updateStatus.test.ts` | "Mais recente" só com resposta `null` do verificador; rede/404/assinatura → "Não foi possível verificar" com motivo | ATL-041 |
| `src/components/editor/doubtMarkRemoval.test.ts` | Remover a marcação de uma dúvida não toca nas sobrepostas | ATL-040 |
| `src/features/study/DoubtMarkMenu.test.tsx`, `src/domain/doubtActions.test.ts` | Menu da dúvida: abrir, perguntar à IATLAS, remover (só marca × excluir com confirmação) | — |
| `src/features/ai-hub/AiHubPage.prefill.test.tsx` | Rascunho da IATLAS preenchido, sem envio automático, estado limpo depois de ler | — |
| `src/features/doubts/DoubtsPage.focus.test.tsx` | `?doubt=` foca a dúvida; "Voltar à anotação" só com caminho interno; dúvida excluída | — |
| `src/domain/academicOrder.test.ts` | Ordem acadêmica (posição, criação) para anterior/próximo | — |
| `src/domain/sessionRunner.test.ts`, `src/services/studySessionBackend.test.ts`, `src/features/study/StudySessionPage.test.tsx` | Sessões: uma resposta por item, progresso, pular, resultado, próximos passos sem ciclo, retomar com `&session=`, teclado nos flashcards | — |
| `commands::study::tests` (Rust) | Regras de domínio, sessões, respostas únicas, vizinhos na unidade, migração 010, releitura do resultado | — |
| `src/domain/atlasRefs.test.ts`, `commands::import_relations::tests` (Rust) | Refs locais, relações, mapas mentais, rollback total, exemplo documentado de ponta a ponta; unidade de outra disciplina recusada | ATL-038 |
| `src/features/academic/UnitDetailPage.load.test.tsx` | Unidade lista só os seus conteúdos, em ordem; erro de carregamento com "Tentar novamente" | ATL-038 |
| `db::migrate::tests` (Rust) | Migração que falha no meio não deixa nada gravado | ATL-017 |
| `src/domain/calc/engine.test.ts` | Números pt-BR, parser seguro (recusa `import`, matrizes, nomes desconhecidos), integrais verificadas por derivação, definidas, derivadas, somatórios, exato × aproximado | — |
| `src/domain/calc/catalog.test.ts` | Ida e volta de **todas** as incógnitas das 34 fórmulas; unidades; entradas inválidas; busca; calculadoras próprias (integrais, pH, massa molar, código de cores, conversões…) | — |
| `src/features/tools/CalculationsPage.test.tsx` | Busca por fórmula, filtro, incógnita, unidades, resultado exato/aproximado, erro acessível, rótulos dinâmicos | — |

## 3c. Inventário — correções pós-auditoria da 0.5.2.6

Vitest: 413 testes em 46 arquivos; Rust: 80 testes. Todos passando em 2026-12-03 (`main` local, `6033cef`).

| Arquivo | Cobre | Bugs |
|---|---|---|
| `src/domain/noteSaveQueue.test.ts` | Uma gravação por vez com o texto mais recente, revisões, rascunho apagado só após confirmação, falha sem "salvo", `flush` rejeita | ATL-050 |
| `src/features/study/ContentPage.autosave.test.tsx` | Domínio/prioridade não desfazem o texto, sair da página grava, falha → alerta e "Tentar novamente", recuperação de rascunho, sem rejeição não tratada | ATL-050 |
| `src/lib/closeGuard.test.ts` | Fechar a janela espera gravações; falha pergunta antes de fechar; cancelar mantém a janela | ATL-050 |
| `commands::academic` (Rust) `atl050_*` | Gravar notas num conteúdo inexistente ou na Lixeira é erro | ATL-050 |
| `commands::study` (Rust) `atl051_*`, `migration_011_*` | Erro da sessão A não bloqueia o Dominado da sessão B com material compartilhado; histórico avulso continua valendo; migração preserva registros | ATL-051 |
| `src/domain/calc/atl052.test.ts` | Arredondado nunca "Exato"; fração com decimal; limites de integral, somatório e simplificação em tempo limitado | ATL-052 |
| `src/ai/iatlas/atl053.pdfQuery.test.ts` | Pedido em linguagem natural encontra e cita o PDF; sem assunto não responde; "frase" como assunto real | ATL-053 |
| `commands::integrity` (Rust), `src/features/settings/AcademicIntegritySection.test.tsx` | Diagnóstico aponta os casos, não escreve nada, escrita normal depois | ATL-038 |
| `src/features/updates/updateStatus.test.ts` | Mensagens reais do plugin (decodificação, chave diferente, assinatura inválida, manifesto inacessível) | ATL-054 |

## 3d. Inventário — 0.5.3 Developer Edition

Vitest: 432 testes em 47 arquivos (13 novos). Rust Stable: 87 testes. Rust com `--features devcenter`: inclui os
anteriores e os testes dos módulos `channel` e `devcenter`.

| Arquivo / módulo | Cobre |
|---|---|
| `src/features/devcenter/devcenter.test.ts` | Vitest é canal Stable; nenhuma flag ativa fora do Test (nem as ligadas por padrão, nem com overrides); sanitização (chaves `sk-`, `ghp_`, Bearer, `api_key=`, e-mail, caminho do usuário com espaço, PEM, limite de tamanho); exportação Markdown do bug; telemetria IPC sem argumentos/resultado, sem custo sem ouvintes, ouvinte com erro não quebra a chamada; agregação p95; **nenhum import estático do Developer Center fora da pasta** |
| `channel` (Rust) | Serviço do keyring por identificador (Stable inalterado); build com Developer Center recusa o identificador Stable e vice-versa |
| `db::migrate` (Rust) `latest_migration_matches_runner` | `LATEST_MIGRATION` acompanha as migrações (usado na validação de backups) |
| `devcenter::sanitize`, `logs`, `bugs`, `flags` | Regras de sanitização; normalização e filtros do console (nível, categoria, busca, incremental); valores inválidos de bug recusados; nomes de anexo sanitizados; histórico de flags |
| `devcenter::dbinspect` | Leitura somente leitura; backup validado (quick_check, migrações, versão ≤ atual); restauração com rollback e cópia de segurança do banco atual |
| `devcenter::testdata` | Gerar e remover apaga só o gerado; recusa quando um registro manual depende de um gerado; atividade sobre dados fictícios sai junto; volume desconhecido recusado |
| `devcenter::runner`, `readiness`, `perf`, `mod` | Só suítes predefinidas; resumo e limpeza da saída; execuções interrompidas marcadas; itens automáticos não podem ser marcados à mão e exigem execuções reais no mesmo commit; publicação sempre desabilitada; sondas de latência no esquema real; `devcenter.db` só dentro da pasta do Test |
| `devcenter::updater` | Assinatura minisign igual à do plugin (fixture assinada com chave descartável); manifesto de outro canal/identificador/arquitetura, nome com caminho, SHA-256 ou tamanho errados, assinatura de outra chave, manifesto corrompido, instalador ausente → recusa; build anterior só com confirmação |
| `scripts/check-stable-bundle.mjs` | Aprova `dist/` do Stable e **reprova** uma build `atlas-test` (verificado manualmente) |

## 3e. Inventário — renderização matemática (ATL-059, 0.5.3)

Vitest: 512 testes em 56 arquivos (78 novos, incluindo os achados da validação da b4, b5 e b6). Rust Stable: 88; Rust com `--features devcenter`: 122. Conteúdos de
validação (Pré-Cálculo, Cálculo I, Álgebra Linear, Circuitos) em `src/test/mathFixtures.ts`, escritos para os testes.
Prova de regressão: com `SafeMarkdown`, `Markdown`, `mdBridge`, `atlasFormat` e `AiImportPanel` da `HEAD`, **23**
dos testes abaixo falham; com a correção, todos passam.

| Arquivo | Cobre |
|---|---|
| `src/lib/mathMarkdown.test.ts` | `$…$`, `$$…$$`, `\(…\)`, `\[…\]`; `\[nota\]` em frase não é fórmula; dinheiro (`R$`, `US$`, `$5 e $10`, `$ 5`); `\$` do autor; código cercado/em linha/`~~~`; bloco em lista mantém indentação; JSON com barra única (`\frac`, `\theta`, `\beta`, `\rightarrow`, `\neq`, `\to` reparados; `\lim`, `\sqrt`, `\alpha`, `\underline` aceitos); texto limpo sai idêntico; escape duplo uniforme desfeito e `\\` de matriz preservado |
| `src/components/SafeMarkdown.math.test.tsx` | As quatro matérias sem LaTeX cru; limites, integrais, somatórios, produtórios, matrizes, determinante, sistema, vetores, letras gregas, trigonometria, `aligned`, unidades; fórmula inválida e `\begin` sem `\end` não derrubam; código com cifrões; dinheiro; fórmula longa em bloco; escape duplo; cores herdadas do tema; respostas no estilo ChatGPT (`\(` `\[`) e Claude (`$` `$$`); `\href`/`\url`/`\htmlId`/HTML/script bloqueados; macro recursiva; `MathText` em linha; desempenho com 300+ fórmulas |
| `src/lib/mdBridge.math.test.ts` | Editor TipTap real: Markdown importado → nós de fórmula com LaTeX intacto (`\,`, `x_1`); dinheiro e código como texto; banco guarda só `data-latex` (sem HTML do KaTeX); reabrir dá o mesmo documento; IATLAS/comparação leem `$…$`; anotações antigas em HTML migradas ao abrir sem perder negrito nem marcas de dúvida; Markdown acrescentado ao HTML; HTML sem fórmula intocado; sem duplicar nós; LaTeX inválido |
| `src/features/ai-hub/AiImportPanel.math.test.tsx` | Fluxo atlas-ai-v1: barras chegam intactas ao host; JSON com barra única aceito e reparado (com aviso); amostra renderizada na prévia; `parseAtlasPayload` não altera texto limpo |
| `src/components/FormulaModal.test.tsx` | Fórmula existente: LaTeX original visível, copiar, salvar sem mexer devolve o original exato, somente leitura, inserir em destaque |
| `src/components/VisualEditor.math.test.tsx` | Editor real: fórmula em bloco em modo de destaque, fórmula em linha no estilo de texto (achado da b4; falha sem a correção) |
| `src/domain/exerciseOptions.test.ts` | ATL-060: alternativas sem id recebem A, B, C…; correção pela alternativa escolhida; ids repetidos/vazios trocados; JSON inválido (falha sem a correção) |
| `src/components/layout/TopBar.math.test.tsx` | Busca global (Ctrl+K): título de exercício com fórmula renderizado, `R$` como texto (achado da b5; falha sem a correção) |
| `src/components/layout/TopBar.layer.test.tsx` | ATL-061: cabeçalho acima dos cartões do Painel e abaixo de modais (achado da b6; falha sem a correção) |
| `import_relations::tests::latex_survives_import_storage_and_reload_byte_for_byte` (Rust) | Importação → SQLite → leitura byte a byte: anotação e cópia da IA, enunciado, alternativas (`options_json`), flashcards; sem escape duplo |

## 3f. Inventário — importação com blocos de código (ATL-062, 0.5.4.1)

| Arquivo | Cobre |
|---|---|
| `src/domain/atlasPaste.test.ts` | JSON puro com ` ```python ` nas strings; o mesmo cercado por ` ```json `, por ` ``` ` sem linguagem e com texto da IA antes e depois; LaTeX com barra única continua reparado; texto que não é JSON recusado. Com a lógica antiga, 4 dos 6 falham |

## 3g. Inventário — contas (0.6.0 Account & Authentication)

**O que é simulado e o que é real.** Nenhum teste automatizado fala com um projeto Supabase hospedado.

| Camada | Arquivo | Tipo | O que prova |
|---|---|---|---|
| Fluxos de conta (Rust) | `src-tauri/src/account/flow_tests.rs` (19 testes) | **Simulado**: servidor HTTP local que imita o Supabase Auth e o PostgREST (fora do ar, 503, conexão derrubada, atraso, RLS) | cadastro com e sem confirmação, e-mail existente, login certo/errado, senha nunca guardada, persistência e rotação da sessão, expiração, offline/servidor fora do ar sem desconectar, configuração ausente, recuperação por link e por endereço de redirecionamento, token forjado, saída, troca de usuário e cofre adulterado, cliques duplicados, nome/senha, exclusão, falha do cofre, boas-vindas, chaves administrativas recusadas |
| Configuração, erros, cliente, sessão, perfis, validação (Rust) | `account/{config,error,client,session,profiles,validate}.rs` | Unitário | chaves administrativas recusadas, mapeamento de erros do servidor, links colados, UUID canônico, chaves de IA por perfil, registro corrompido |
| Migração local → conta (Rust) | `account/migration.rs` | **Real** (SQLite em arquivos temporários) | cópia com reescrita de caminhos, origem intacta, recusa de duplicação, falha em cada etapa sem estrago, backup restaurável, origem corrompida recusada |
| SQL do Supabase | `supabase/tests/atlas_accounts.pglite.test.ts` (7 testes) | **Postgres real (PGlite 0.6.3) com esquema `auth` simulado** | migração idempotente, perfil criado no cadastro e para contas antigas, RLS de leitura e escrita, privilégio por coluna, limite do nome, `anon` sem acesso, `delete_my_account` (anon, confirmação errada, sem login recente, exclusão só da própria conta, cascata) |
| Telas (frontend) | `src/features/account/account.ui.test.tsx`, `accountErrors.test.ts`, `src/domain/accountValidation.test.ts`, `src/lib/profileStorage.test.ts` | jsdom com `accountApi` simulado | boas-vindas, não configurado, validação, erros, clique duplo, reinício, falha ao salvar antes de trocar, offline, cadastro, redefinição, Minha conta, agendamento da renovação, rascunhos por conta |

Executar só esta área: `npx vitest run src/features/account src/domain/accountValidation src/lib/profileStorage supabase` e
`cd src-tauri; cargo test --lib account`.

**Exercícios a partir de vários conteúdos (0.6.0)** — todos com dados sintéticos; nenhum chama uma IA real.

| Exigência | Teste |
|---|---|
| Seleção de um, de vários e de todos os conteúdos; selecionar/desmarcar todos | `src/domain/exerciseSelection.test.ts` (seleção) · `src/features/ai-hub/AiImportPanel.multiContent.test.tsx` (tela) |
| Disciplina com várias unidades; ordem por unidade e posição; filtro por unidade | `exerciseSelection.test.ts` (escopo) · `AiImportPanel.multiContent.test.tsx` ("todos… ou só da unidade") |
| Disciplina sem conteúdos | `exerciseSelection.test.ts` · `AiImportPanel.multiContent.test.tsx` (aviso e associação à disciplina) |
| Distribuição (total da sessão × por conteúdo, equilíbrio, limites) | `exerciseSelection.test.ts` ("distribuição dos exercícios") · prompt em "prompt com vários conteúdos" |
| Persistência das associações (principal + vínculos, sem duplicar exercício) | `commands::import_relations::tests::several_selected_contents_get_their_exercises_without_new_contents` |
| Seleção inválida recusada antes de gravar (outra disciplina, inexistente, lixeira, repetida, ref fora da seleção); `contentId` ecoado não fixa o destino | `import_relations::tests::invalid_selections_are_refused_before_writing`, `selection_from_the_screen_wins_over_an_echoed_content_id` |
| Compatibilidade com exercícios e pacotes antigos | `import_relations::tests::old_packages_without_selection_import_exactly_as_before`, `a_pinned_single_content_still_receives_everything_like_before`, `selection_in_the_package_works_without_the_screen_destination` · `study::tests::old_single_content_exercises_keep_the_same_performance` |
| Desempenho sem contagem dupla; lixeira fora | `study::tests::multi_content_exercise_counts_once_for_each_of_its_contents`, `deleted_exercises_and_contents_are_left_out_of_performance` |
| Regras de domínio (ATL-051) preservadas | `study::tests::multi_content_exercise_error_in_a_content_session_changes_only_that_content` |
| Isolamento dos exercícios entre contas Atlas | `account::flow_tests::multi_content_exercises_are_isolated_between_accounts` |

## 3h. Inventário — 0.6.0 Release Candidate final e Mini Atlas (2026-12-12)

Todos com dados sintéticos; nenhum fala com o Supabase hospedado nem com uma IA real.

| Área | Teste | O que prova |
|---|---|---|
| Revogação após saída offline (ATL-064) | `account::flow_tests::atl064_*` (2) | fila no cofre, `logout` quando a conexão volta, sem repetir; sessão expirada sai da fila |
| Apagar dados da conta excluída (ATL-065) | `account::flow_tests::atl065_*`, `account.ui.test.tsx` | só quando pedido; pasta e chaves de IA do perfil; caixa marcada por padrão e desmarcável |
| Troca de conta sem chamadas tardias (CDX-013) | `account::flow_tests::cdx013_*`, `account.ui.test.tsx` | `restart_required` até reiniciar; aviso na tela |
| Link colado (CDX-001) | `account::flow_tests::cdx001_*` | tipo do link obrigatório e coerente |
| WebView sem `fs` / `asset://` vazio (ATL-063) | `atl063_*` | capacidades e configuração do Tauri; arquivos sensíveis de todos os perfis |
| Exportação (ATL-010) | `atl010_export_refuses_app_data_and_unknown_extensions` | recusa a pasta de dados e extensões desconhecidas |
| Instância única (ATL-056) | `instance::tests::atl056_*` | segunda instância do mesmo canal recusada |
| Migração para a conta (CDX-005/006/007, CUR-010) | `account::migration::tests` (inclui `interrupted_swap_is_recovered_on_the_next_start`, `cur010_*`) | diário, recuperação, trava, todas as tabelas do usuário |
| Developer Center (CDX-008/009) | `devcenter::dbinspect::tests::cdx008_*`, `devcenter::tests::cdx009_*` | restauração e abertura só no perfil de teste certo |
| Importador (ATL-077) | `import_relations_tests::rc060_*` (3) | IDs inventados recusados antes de gravar; sem importação parcial |
| Telemetria (CDX-003) | `devcenter.test.ts` | rota sem query/hash |
| Boas-vindas e aviso de dados locais (CUR-001/003/011) | `account.ui.test.tsx`, `LocalDataBanner.test.tsx` | ordem dos botões, rascunhos salvos antes do cadastro, aviso de registro |
| Mini Atlas — estado e geometria | `src/features/mini-atlas/miniAtlasState.test.ts` (13) | limites, 8 bordas, tamanho mínimo, resolução menor, abas, fixação, serialização, **chave por perfil** |
| Mini Atlas — janela e navegação | `src/features/mini-atlas/MiniAtlas.ui.test.tsx` (13) | botão e Ctrl+Shift+M (inclusive com foco num campo), não modal, fechar com falha de gravação, arrastar/redimensionar, minimizar/maximizar/fixar, abas preservam estado, navegação independente, criar anotação noutro curso, reabrir após reinício, outra conta não vê o estado, ações de seleção |
| Mini Atlas — fórmulas | `formulaIndex.test.ts` (3) | LaTeX dos nós do editor, busca sem acento, filtro |
| Barramento de mudanças | `src/lib/dataEvents.test.ts` (4) | só depois da confirmação, nunca em falha; coalescência; ouvintes removidos |
| Fila compartilhada | `src/domain/noteSaveQueue.sync.test.ts` (8) | mesma fila nas duas telas, ordem, gravação periódica, flush ao fechar, erro e nova tentativa, `rebase` (eco, atualização, conflito sem perda) |
| Duas telas da mesma anotação | `src/features/study/ContentPage.miniSync.test.tsx` (3) | edição ao vivo nos dois sentidos, título sem recarregar, conflito avisado nas duas e resolvido nas duas |
| Enviar para anotação | `src/lib/contentNotes.test.ts` (4) | acrescenta no fim, depois do texto não salvo, destino inexistente, HTML escapado |
| IA preenchida com a Central aberta (ATL-078) | `AiHubPage.prefill.test.tsx` (+1) | rascunho novo substitui o campo; nada enviado |

## 4. Validação manual no aplicativo (obrigatória para marcar "Validado")

Rode o app com **identificador isolado**. Assim o banco, as cópias de PDF, os backups e o armazenamento do WebView
ficam em `%APPDATA%\com.atlas.pls.test` (e `%LOCALAPPDATA%\com.atlas.pls.test`), e os dados reais em `com.atlas.pls`
não são tocados.

**Opção A: executável de teste pronto (recomendado para o usuário, sem precisar de IA nem terminal).**
Abra `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE.exe` com dois cliques. Ele é compilado a partir da `main` local, com o
identificador `com.atlas.pls.test` embutido. Feche o Atlas instalado antes, para não confundir as janelas (as duas têm o mesmo título).

Para gerar esse executável de novo (por exemplo, depois de novas correções), na pasta do código a testar:

```powershell
Set-Content -Path "$env:TEMP\atlas-test.conf.json" -Value '{"identifier":"com.atlas.pls.test","bundle":{"createUpdaterArtifacts":false}}' -Encoding ascii
```

```powershell
npm run tauri build -- --no-bundle --config "$env:TEMP\atlas-test.conf.json"
```

O resultado fica em `src-tauri\target\release\atlas.exe`. Copie-o para `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE.exe` com o app de teste fechado.
O `--no-bundle` não gera instalador, então nada é instalado nem substituído.

**Opção B: modo de desenvolvimento** (`tauri dev`). A porta 3847 é fixa (`strictPort`): se outro servidor do Atlas estiver
aberto (por exemplo, o do Cursor), ele falha, ou pior, carrega o frontend de outra pasta. Feche os outros servidores antes:

```powershell
npm run tauri dev -- --config "$env:TEMP\atlas-test.conf.json"
```

Confirme o isolamento antes de testar: a pasta `%APPDATA%\com.atlas.pls.test\` deve aparecer com um `atlas.db` novo,
   e o app deve abrir **sem** seus materiais e disciplinas reais. Se aparecerem dados reais, feche o app imediatamente
   e não teste nada.

**⚠️ Chaves de API são compartilhadas.** O cofre do Windows (Credential Manager, serviço `com.atlas.pls.ai`) **não**
depende do identificador. Por isso, na instância de teste **não salve, troque nem apague** chaves de API: isso mudaria a chave do
Atlas real. Para testar falhas de provedor, use a rede desligada (roteiro 2), em vez de remover a chave.

Use PDFs criados para o teste (por exemplo, exporte para PDF um texto escrito só para o teste), nunca documentos pessoais.
Para limpar depois dos testes, basta apagar as pastas `com.atlas.pls.test` (nunca as `com.atlas.pls`).

| # | Roteiro | Esperado | Bugs |
|---|---|---|---|
| 1 | Selecionar GPT ou Claude **sem alterar chaves**. Se não houver chave configurada, enviar "Explique a função exponencial". Se houver, faça o roteiro 2 | Erro legível no chat; app **não fecha**; dá para enviar de novo | ATL-003, 005 |
| 2 | Com GPT ou Claude selecionado, desligar a rede (Wi-Fi/cabo) e enviar uma mensagem com acentos | Erro mostrado; app não fecha; botão Enviar volta a funcionar; depois de religar a rede, a conversa continua | ATL-003, 005 |
| 3 | Importar PDF com acentos (ex.: "Introdução à Programação — ação, função") e processar | Status "Indexado"; busca por "função" encontra o trecho com acento intacto | ATL-001, 007 |
| 4 | Durante o processamento de um PDF grande, mover e redimensionar a janela e navegar entre telas | Interface responde | ATL-004 |
| 5 | Importar arquivo `.pdf` inválido (renomeie um `.txt`) e processar | Status "Falhou" com motivo; o item pode ser removido e reimportado | ATL-006, 007 |
| 6 | Fechar o app durante o processamento e reabrir | Job aparece como "Falhou (interrompido)", não "processando" para sempre; reprocessar funciona | ATL-007 |
| 7 | Remover material → abrir a Lixeira → restaurar → remover de novo → excluir definitivamente | Item aparece na Lixeira; restaura com índice; a exclusão definitiva some da lista | ATL-006, 031 |
| 8 | Repetir 5 vezes: importar → falhar → remover → importar outro | Sem travar, sem "banco indisponível" | ATL-002, 006 |

Registre o resultado de cada roteiro (versão, sistema operacional, data, passou/falhou e print, se houver) em `HANDOFF.md`
e atualize o estado em `BUGS.md`.

## 4b. Roteiro manual da IATLAS — 0.5.2.5

Use o executável `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.5.exe` (identificador isolado `com.atlas.pls.test`,
veja o §4). Ele começa **vazio**. Para testar com os seus materiais sem arriscar os dados reais:

1. No Atlas instalado (real): Configurações → Backup → **Criar backup agora**. O aviso mostra o caminho do arquivo
   `atlas-backup-AAAAMMDD-HHMMSS.db` (dentro de `%APPDATA%\com.atlas.pls\backups\`). Esse passo só lê o banco real.
2. Abra o Atlas TESTE uma vez e feche-o (isso cria `%APPDATA%\com.atlas.pls.test\`). Com **os dois Atlas fechados**:
   - em `%APPDATA%\com.atlas.pls.test\`, apague `atlas.db`, `atlas.db-wal` e `atlas.db-shm` (só nessa pasta `.test`);
   - **copie** (não mova) o arquivo do backup para `%APPDATA%\com.atlas.pls.test\` e renomeie a cópia para `atlas.db`.
3. Abra o Atlas TESTE: seus cursos e disciplinas devem aparecer. Tudo o que fizer nele altera só a cópia.
   A interface ainda não tem botão de restauração. Os agentes não copiam o banco real: essa cópia é feita por você.
4. Os PDFs importados continuam apontando para as cópias gerenciadas do Atlas real: abrir e processar só os lê.
   Mesmo assim, **não use "Excluir definitivamente"** na instância de teste.
5. Não salve, troque nem apague chaves de API na instância de teste (o cofre do Windows é compartilhado).

Na Central de IA, com **IATLAS** selecionada, numa conversa nova:

| # | Pergunta / ação | Esperado | Bugs |
|---|---|---|---|
| 1 | "Explique um pouco sobre eletronegatividade das moléculas" | Só Química; nada de vírgula/vocativo/conectivos; sem tags HTML; fontes da disciplina certa abaixo da resposta | ATL-036, 035 |
| 2 | Em seguida: "me dá um exemplo" | Exemplo do mesmo assunto, ou "Não encontrei um exemplo de…" | ATL-037 |
| 3 | "explica melhor" | Informação nova, sem repetir a resposta anterior | ATL-037 |
| 4 | "qual a relação disso com polaridade?" (ou dois temas que você tenha) | Seções dos dois temas + "Como se relacionam" | ATL-037 |
| 5 | Agora mude: "o que é vocativo?" (ou um tema de outra disciplina sua) | Responde o novo tema sem carregar o anterior | ATL-037 |
| 6 | Pergunte sobre algo que **não** está nos seus materiais (ex.: "teoria da relatividade") | "Não encontrei nos seus materiais…", sem conteúdo aleatório | ATL-036 |
| 7 | Mesma pergunta sem acentos ("eletronegatividade das moleculas") | Mesmo assunto da pergunta 1 | ATL-018, 036 |
| 8 | Um tema que existe em duas disciplinas | Responde uma e avisa sobre a outra | ATL-036 |
| 9 | Abra uma conversa **antiga** que mostrava `<h2>`/`<p>` | Agora formatada, sem tags | ATL-035 |
| 10 | Pergunta com fórmula/tabela nas anotações | Fórmula renderizada (não `$…$` cru); tabela como tabela | ATL-008, 025 |
| 11 | Enviar e observar | Sua pergunta aparece na hora; "Consultando seus materiais…" até a resposta | ATL-023 |
| 12 | "oi", "o que você consegue fazer?", "quais disciplinas eu tenho?" | Respostas de sistema corretas, sem conteúdo acadêmico misturado | ATL-034 |
| 13 | Desligue a internet e repita a pergunta 1 | Mesma resposta (a IATLAS é offline) | — |
| 14 | 20 perguntas seguidas, alternando disciplinas | Sem travar, sem erro, tempo de resposta estável (anote se passar de ~2 s) | — |

Anote para cada linha: passou/falhou, a pergunta exata e um print quando falhar. Respostas ruins com o seu acervo real
são a informação mais valiosa desta validação: elas mostram o que o acervo sintético dos testes não cobre.

## 4c. Roteiro manual — 0.5.2.6

Use o executável `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.6 pos-auditoria.exe` (identificador isolado `com.atlas.pls.val0526r2`, `6033cef`)
com uma **cópia** dos dados, como no §4b (passos 1–5). Marque passou/falhou e tire um print quando falhar.

| # | Ação | Esperado | Bugs |
|---|---|---|---|
| 1 | Configurações › Atualizações (no executável **instalado** 0.5.2.6, não no de teste) | Mostra 0.5.2.6; sem internet: "Não foi possível verificar atualizações" com o motivo, nunca instruções de chave | ATL-011, 041 |
| 2 | Abrir cada unidade das suas disciplinas | Os conteúdos aparecem, na ordem da unidade | ATL-038 |
| 3 | Se alguma unidade continuar vazia: anotar disciplina/unidade e rodar no banco **de teste** a consulta do `BUGS.md` (ATL-038) | Informar o resultado ao Claude | ATL-038 |
| 4 | Num conteúdo, selecionar um trecho e marcar como dúvida; marcar outra dúvida sobreposta | As duas marcas aparecem | — |
| 5 | Clicar na marcação › **Abrir dúvida** | Caderno de dúvidas focado na dúvida, com "Voltar à anotação" | — |
| 6 | Marcação › **Perguntar ao IATLAS** | Central de IA com a pergunta preenchida e **não enviada** | — |
| 7 | Marcação › **Remover marcação** › "só a marcação" | Só aquela marca some; a sobreposta continua; a dúvida segue no Caderno | ATL-040 |
| 8 | Remover › "excluir a dúvida" | Pede confirmação avisando que não vai para a Lixeira | — |
| 9 | Anterior / Próximo / Voltar à unidade | Seguem a ordem dos conteúdos na unidade | — |
| 10 | "Praticar este conteúdo" › exercícios; responder errado um item | Ao terminar: resultado, item em "Para rever", domínio vai para Compreendido | — |
| 11 | Repetir só com acertos, até o fim | Domínio vai para Dominado | — |
| 12 | Iniciar uma sessão e recarregar (Ctrl+R) no meio | Retoma do mesmo ponto | — |
| 13 | Flashcards: espaço revela, 1–4 avaliam | Funciona só pelo teclado; resultado no fim | — |
| 14 | Botões de próximo passo no resultado (exercícios → flashcards → …) | Não volta em ciclo para o mesmo modo | — |
| 15 | Ferramentas › Cálculos: buscar "V = R I"; calcular corrente com 12 V e 2 kΩ em mA | 6 mA, "Exato", passos com conversão para o SI | — |
| 16 | Integral definida de `exp(-x^2)` de 0 a 1; depois `x^2` de 0 a 3 | ≈ 0,746824 "Aproximado"; 9 "Exato" | — |
| 17 | Digitar texto inválido (ex.: "doze") num campo | Mensagem clara, sem travar | — |
| 18 | Massa molar de `CuSO4·5H2O`; pH de [H⁺] = 1e-3 | ≈ 249,68 g/mol; pH 3, ácida | — |
| 19 | Importar `docs/examples/atlas-ai-v1-relacoes.json` (Central de IA › Importar) numa unidade de teste | Conteúdos, exercícios, flashcards e mapa criados e relacionados entre si | — |
| 20 | Processar dois PDFs seguidos na Biblioteca | O segundo não recebe "Outro PDF ainda está sendo extraído" quando o primeiro já terminou | ATL-039 |
| 21 | Num conteúdo, digitar e fechar a janela no X em seguida; reabrir | O texto digitado está lá | ATL-050 |
| 22 | Digitar e mudar o estado de aprendizado ou a prioridade | O texto continua; "Salvo às…" só depois de gravar | ATL-050 |
| 23 | Com um conteúdo aberto, mandá-lo para a Lixeira por outra tela e digitar | "Não foi possível salvar." + "Tentar novamente"; nunca "Salvo". Restaurar da Lixeira e tentar de novo grava | ATL-050 |
| 24 | Digitar e encerrar o Atlas pelo Gerenciador de Tarefas; reabrir o conteúdo | Aviso de rascunho com "Restaurar"/"Descartar"; Restaurar grava | ATL-050 |
| 25 | IATLAS: "Busque no meu PDF a frase sobre <tema do PDF>"; depois um tema que não está no PDF | Responde com o trecho e a página; para o tema ausente diz que não encontrou | ATL-053 |
| 26 | Cálculos: somatório com 1 000 000 termos de uma expressão longa | Recusa na hora, com o máximo de termos sugerido; a interface não trava | ATL-052 |
| 27 | Configurações › Diagnóstico › "Verificar integridade" | Relatório sem alterar nada; casos ambíguos pedem decisão | ATL-038 |

## 4d. Roteiro manual — fórmulas (ATL-059, Atlas Test)

Use o **Atlas Test** (dados próprios), nunca o banco do Stable. Gere o JSON com o prompt da Central de IA ou cole
um com conteúdos de Pré-Cálculo, Cálculo I, Álgebra Linear e Circuitos (os textos de `src/test/mathFixtures.ts`
servem de modelo).

1. **Importação:** Central de IA → colar o JSON → *Validar e pré-visualizar*. Abrir "Amostra do material": as
   fórmulas aparecem renderizadas. Repetir com um JSON escrito com barra única (`"\lim"`, `"\frac"`): a prévia abre
   com o aviso de correção.
2. **Anotações/Resumo/Fórmulas/Exemplos:** abrir o conteúdo importado. Nenhum `$`, `\frac` ou `\lim` visível;
   blocos `$$` centralizados; `R$ 25,00` como texto. Clicar numa fórmula: o diálogo mostra o LaTeX original,
   *Copiar LaTeX* funciona, editar e salvar atualiza a fórmula. Botão Σ: inserir fórmula em linha e em destaque.
3. **Persistência:** editar uma anotação com fórmulas, fechar o Atlas Test, reabrir: fórmulas iguais. Anotações
   criadas antes da 0.5.3 com `$…$` digitado também aparecem renderizadas.
4. **Exercícios/Simulados:** enunciado, **alternativas**, gabarito e resolução renderizados; título do exercício
   também. Iniciar um simulado e responder.
5. **Flashcards:** lista (frente e verso resumidos) e sessão de estudo renderizadas.
6. **Mapas mentais, Central de dúvidas, Registro de erros:** rótulos/dúvidas/respostas com fórmula renderizados.
7. **Assistentes:** perguntar ao IATLAS e a um provedor externo algo com fórmulas (`\(…\)`, `\[…\]`, `$…$`).
8. **Tema:** alternar claro/escuro com uma anotação aberta; as fórmulas acompanham a cor do texto.
9. **Fórmula longa:** um `$$…$$` muito largo rola na horizontal sem alargar a página.
10. **Fórmula inválida:** `$\frac{1}{$` aparece em vermelho e o resto da tela funciona.
11. **Código:** um bloco ``` com `R$ ${valor}` continua código.

## 4e. Roteiro manual — contas (0.6.0, Atlas Test com projeto Supabase real)

Pré-requisitos: projeto central configurado (`docs/SUPABASE_SETUP.md` §2–§6); dois e-mails de teste que
sejam membros da equipe do projeto (ou SMTP próprio). Nunca use o Atlas Stable nem a pasta `com.atlas.pls`.

1. **Atualização sem perda:** atualizar o Atlas Test da b8 para a build 0.6.0 (Configurações → Preferências →
   Instalar build). Disciplinas, anotações, biblioteca e chaves de IA continuam lá, no modo local.
2. **Sem configuração:** antes de configurar o projeto, Minha conta diz que a conta não está disponível e o resto
   do Atlas funciona.
3. **Configurar:** colar URL e chave publishable. Testar também uma chave `service_role`/`sb_secret_`: recusada.
4. **Boas-vindas:** aparece uma vez; "Continuar localmente" leva ao Painel e não volta a aparecer.
5. **Cadastro:** criar conta com o e-mail A. Senha fraca e e-mail inválido são barrados na tela. Chega o e-mail;
   clicar no link; voltar ao Atlas e entrar. O Atlas reinicia na conta A **vazia**.
6. **E-mail repetido:** tentar criar conta de novo com o e-mail A → "já existe uma conta".
7. **Login errado:** senha errada → mensagem clara; o botão não envia duas vezes.
8. **Isolamento:** na conta A, criar uma disciplina e salvar uma chave de IA. Sair → modo local sem essa
   disciplina e com a chave antiga. Criar a conta B: nada da conta A aparece. Entrar de novo na A: tudo dela volta.
9. **Offline:** com a conta A, desligar a rede: selo "sem conexão", estudar e anotar funcionam; a IATLAS local
   responde. Religar: volta a "conectada" sozinho. Fechar e abrir o Atlas offline: abre direto na conta A.
10. **Recuperação:** sair; "Esqueci a senha"; colar o link do e-mail **sem** clicar (ou o endereço da página aberta
    depois do clique); definir senha nova; entrar com ela. A senha antiga não funciona mais.
11. **Minha conta:** trocar o nome (aparece no selo), trocar a senha (pede a atual), copiar o ID.
12. **Migração:** na conta B (vazia), Dados deste computador → copiar com a caixa marcada. Confere os totais; o
    modo local continua com os mesmos dados; `backups\pre-migracao-*.db` existe. Tentar de novo: recusado.
13. **Exclusão (ATL-067):** na conta B, excluir com a senha e `EXCLUIR`. O Atlas volta ao modo local; entrar com
    B falha; no painel do Supabase o usuário B e a linha em `profiles` sumiram; a conta A continua.
14. **Sessão encerrada fora:** com a conta A aberta, trocar a senha dela por outro caminho (recuperação em outra
    instalação, ou "Send password recovery"/revogar sessões no painel). Na próxima verificação o Atlas mostra
    "sessão expirada", os dados continuam abertos e "Entrar de novo" resolve.
15. **Stable intacto:** o Atlas Stable instalado abre com os dados de sempre e sem tela de boas-vindas.

**Exercícios de vários conteúdos** (não precisa de conta; use uma disciplina de teste com 2 unidades e 4+ conteúdos):

16. Central de IA › Importar materiais › Somente exercícios. Com um curso que tem semestres, o campo Semestre
    aparece e filtra as disciplinas.
17. **Conteúdo específico:** gerar e importar como antes; os exercícios aparecem no conteúdo.
18. **Selecionar múltiplos:** marcar 3 conteúdos, testar "Selecionar todos" e "Desmarcar todos"; quantidade 10 →
    a prévia mostra 4/3/3. Copiar o prompt, gerar numa IA externa, colar e importar. Cada exercício aparece nas
    páginas dos conteúdos que aborda; o detalhe do exercício lista esses conteúdos.
19. **Todos os conteúdos:** da disciplina e depois só de uma unidade; conferir a lista e a distribuição. Trocar a
    unidade depois de copiar o prompt e colar a resposta antiga → recusada com aviso.
20. Responder exercícios (um certo, um errado, um que relaciona dois conteúdos) e abrir Estatísticas ›
    Desempenho por conteúdo: o exercício misto conta em cada um dos seus conteúdos, uma vez; o total de
    tentativas não aumenta.
21. Disciplina sem conteúdos: aviso "Ainda não há conteúdos aqui" e importação associada à disciplina.
22. Com duas contas (passo 8), os exercícios gerados na conta A não aparecem na conta B nem no modo local.

Registre data, build, passou/falhou e prints em `HANDOFF.md`; atualize `BUGS.md` (ATL-063 a ATL-068).

## 4f. Cenário obrigatório de aceitação — Mini Atlas (0.6.0)

Executado em **2026-12-12 pelo Claude no modo navegador** (`npm run dev`, `http://localhost:3847`, backend
`browserStore`, perfil local, janela emulada em 1400×900), não no aplicativo desktop. Dados sintéticos criados no
próprio teste. Resultado por passo:

| # | Passo | Resultado |
|---|---|---|
| 1–2 | Criar Pré-Engenharia e Pré-Engenharia Pessoal, disciplinas e conteúdos | **Passou** |
| 3 | Abrir "Conceito de função, domínio e imagem" no principal | **Passou** |
| 4 | Abrir o Mini Atlas (Ctrl+Shift+M) | **Passou** |
| 5–6 | Navegar até Pré-Engenharia Pessoal e criar "Minhas anotações pessoais" pelo Mini | **Passou** (URL do principal inalterada) |
| 7–9 | Escrever e continuar digitando; autosave | **Passou** ("Salvo às …"; texto conferido no armazenamento) |
| 10–13 | Central de IA, voltar, Ferramentas › Gráficos, voltar | **Passou** (texto preservado) |
| 14–16 | Fechar o Mini, abrir a anotação pelo principal | **Passou** (texto completo) |
| 17–19 | Editar pelo principal, reabrir o Mini | **Passou** |
| 20 | Mesma anotação nas duas interfaces, edições alternadas | **Passou** (sincronização ao vivo nos dois sentidos; armazenamento = os dois editores). Conflito com alteração externa coberto por `ContentPage.miniSync.test.tsx` |
| 21–22 | Recarregar a página | **Passou** (dados e Mini restaurados: abas, caminho, tamanho) |
| 23 | Repetir offline | **Não executado** no desktop. No modo navegador não há rede envolvida (o Mini não usa rede); o caso que importa, conta conectada sem internet, fica para a b12 |
| 24 | Repetir com duas contas | **Não executado** (exige o Supabase e o desktop). Coberto só por testes automatizados (chave por perfil e banco por perfil) |

Também conferidos no navegador: redimensionar pelo canto SO, fixar à direita (o principal encolhe),
minimizar/restaurar/maximizar sem perder texto, aba Fórmulas com KaTeX, título renomeado aparecendo no Mini sem
recarregar, "Anotar" (citação com a origem acrescentada no fim) e "Explicar com a IA" (pergunta preenchida e nada
enviado, depois da correção ATL-078). Nenhum erro no console.

**Repetido no aplicativo desktop — Atlas Test b12 instalado (Claude, 2026-12-12, 10:15–10:22).** Instalação real
(fora da virtualização do app Claude, pelo terminal) por cima da **b11 (0.5.12)**, instalador com o SHA-256
`bd2696eb…94ca8` conferido; cópia dos dados de teste em `%USERPROFILE%\AtlasBuilds\backups\com.atlas.pls.test-real-antes-b12-20261212-101455`.
Perfil da conta de teste já existente (sessão **expirada**, ver abaixo), janela 1456×819 maximizada e depois
restaurada. Dados sintéticos criados no teste. Conferência do salvamento lendo o banco do perfil em modo só leitura.

| # | Passo | Resultado no desktop (b12) |
|---|---|---|
| — | Atualização b11 → b12 | **Passou**: abre na 0.6.0 build 12; os 3 cursos anteriores continuam lá |
| 1–2 | Criar Pré-Engenharia e Pré-Engenharia Pessoal, disciplinas e conteúdos | **Passou** |
| 3 | Abrir "Conceito de função, domínio e imagem" no principal | **Passou** |
| 4 | Abrir o Mini Atlas (Ctrl+Shift+M) | **Passou** |
| 5–6 | Navegar até Pré-Engenharia Pessoal e criar "Minhas anotações pessoais" pelo Mini | **Passou** (o principal continuou no outro conteúdo) |
| 7–9 | Escrever e continuar digitando; autosave | **Passou** ("Salvo às 10:18:22"; o banco tem o texto) |
| 10–13 | Central de IA, voltar, Ferramentas › Gráficos, voltar | **Passou** (texto preservado; abas novas no Mini) |
| 14–16 | Digitar e fechar o Mini **logo em seguida**; abrir a anotação pela busca do principal | **Passou** (a última frase foi gravada ao fechar e aparece no principal) |
| 17–19 | Editar pelo principal, reabrir o Mini pelo atalho | **Passou** (abas restauradas; texto novo no Mini) |
| 20 | Mesma anotação nas duas interfaces, edições alternadas (Mini → principal → Mini) | **Passou** (ao vivo nos dois sentidos; banco igual aos dois editores) |
| 21–22 | Fechar e abrir o aplicativo | **Passou** (Mini restaurado com 3 abas, caminho e texto) |
| 23 | Repetir sem rede | **Parcial**: o app foi aberto **sem acesso à rede só para ele** (proxy inexistente em `HTTPS_PROXY`/`HTTP_PROXY` e no WebView2), sem mexer na rede do computador. Abriu, restaurou o Mini e salvou a edição feita sem rede. Como a sessão estava expirada, **não** foi o caso "conta conectada que perde a rede" |
| 23 (conta conectada, 11:40–11:42) | Repetir sem rede com a conta **conectada** | **Passou**: o usuário entrou de novo (a sessão agora está no cofre, `com.atlas.pls.test.auth`). Reaberto sem rede só para o processo: abriu direto na conta, selo "Offline" (não "expirada"), Mini restaurado, edição salva no banco. Reaberto com rede: voltou a "Conectado" sozinho |
| 24 | Repetir com duas contas | **Não executado: pulado por decisão do usuário** (2026-12-12). Coberto só por testes automatizados (chave do Mini e banco por perfil) |

**Serviço de contas fora do ar (2026-12-12, ~10:30–11:36):** o primeiro login falhou com "servidor de contas
indisponível". O `/auth/v1/*` do projeto Supabase respondia **HTTP 526** (Cloudflare), até para um e-mail
fictício, enquanto o `/rest/v1/` respondia. A página de status do Supabase não mostrava incidente. Às 11:36 o
`/auth/v1/health` voltou a responder 200 (GoTrue v2.197.0) e o login funcionou. O Atlas mapeou o erro corretamente
(5xx → `server_unavailable`) e manteve os dados abertos.

Também no desktop: arrastar o Mini pela barra e redimensionar pelo canto com o mouse real (**passou**). A posição e o
tamanho voltaram iguais depois de reabrir o app. Nenhum erro visível.

**Sessão expirada depois da atualização (esperado, não é bug novo):** o registro do perfil dizia "conectada", mas
não havia sessão no Gerenciador de Credenciais (`cmdkey` só lista a chave de IA). A b10 gravava a sessão no
armazenamento *mock* do `keyring` (ATL-071, corrigido na b11), que some ao fechar o app. Quem entrou na conta pela b10
precisa entrar de novo uma vez; o Atlas mostra "Sessão expirada" e mantém os dados abertos, como projetado.

**Para o Claude, Codex e Cursor:** um instalador executado de dentro do app Claude (sandbox MSIX) grava em
`%LOCALAPPDATA%\Packages\Claude_*\LocalCache\…`, não na instalação real. Instale e abra o Atlas Test por um
terminal comum.

**Pendente para marcar o Mini Atlas como Validado:** passo 24 (duas contas) e o desempenho com abas abertas por
muito tempo.

## 5. Resultados registrados

| Data | Branch / base | Agente | Automatizado | App real |
|---|---|---|---|---|
| 2026-12-02 | `claude/stability-hotfix` sobre `e5aceb1` | Claude | Rust 31/31 · Vitest 79/79 (20 arquivos) · `tsc` sem erros · build OK · Clippy sem avisos novos (3 preexistentes) | **Não executado** (roteiros §4 pendentes) |
| 2026-12-02 | `main` local (`15166af` + configuração), Node 26.13.1, depois do `npm ci` | Claude | Rust 31/31 · `npm test` 79/79 (20 arquivos, sem `NODE_OPTIONS`) · `tsc` sem erros · build OK · Clippy sem avisos novos (3 preexistentes) | **Não executado**; executável de teste disponível (§4, opção A) |
| 2026-12-02 | `claude/iatlas-0525` sobre `3e37d74` (0.5.2.5) | Claude | Vitest 128/128 (23 arquivos) · Rust 37/37 · `tsc` sem erros · Clippy sem avisos novos | **Não executado** (roteiro §6 pendente) |
| 2026-12-02 | `main` local (0.5.2.6) | Claude | Vitest 313/313 (39 arquivos) · Rust 67/67 · `tsc` sem erros · Clippy sem avisos novos (3 preexistentes) | **Não executado** (roteiro §4c pendente) |
| 2026-12-03 | `main` local a partir de `154d2ab` | Codex | Vitest 365/365 (40 arquivos) · Rust 71/71 · TypeScript, build frontend e Cargo check OK · Clippy 3 avisos preexistentes | **Parcial**, perfil descartável e PDF sintético. Indexação e histórico persistiram após reinício. Consulta curta com citação passou e pergunta longa reproduziu ATL-053. |
| 2026-12-03 | `main` local, `6033cef` (correções pós-auditoria) | Claude | Vitest 413/413 (46 arquivos) · Rust 80/80 · `tsc` sem erros · build frontend e `cargo check` OK · Clippy 3 avisos preexistentes · build desktop de release OK | **Parcial**: 11 passos do §4c aprovados (16 não executados) em app de teste, nenhum reprovado; atualização assinada 0.5.8 → 0.5.9 aprovada com chaves de teste (detalhes abaixo) |
| 2026-12-03 | `main` local a partir de `0ee2c58` | Codex | Vitest 419/419 (46 arquivos) · Rust 81/81 · TypeScript, builds frontend e desktop debug e Cargo check aprovados · Clippy 4 avisos | 25 passos aprovados com os dados de teste e variantes abaixo, 1 bloqueado e 1 não executado |
| 2026-12-04 | `main` local sobre `60109db` + alterações não commitadas (0.5.3) | Claude | Vitest 434/434 (47 arquivos) · Rust Stable 87/87 · Rust `--features devcenter` 121/121 · `tsc` sem erros · Clippy só os 4 avisos preexistentes nos dois canais · `check:stable-bundle` aprova o Stable e reprova uma build Test · builds desktop Atlas Test b1, b2 e b3 | **Aprovado com ressalvas** (detalhes abaixo): instalado ao lado do Stable aberto; atualização local b1 → b3, volta para b2 e retorno a b3 pelo app com dados preservados; 6 pacotes inválidos recusados na interface; Stable intacto |
| 2026-12-06 | `main` local sobre `60109db` + alterações não commitadas (ATL-059/060) | Claude | Vitest 512/512 (56 arquivos) · Rust Stable 88/88 · Rust `--features devcenter` 122/122 · `tsc` sem erros · `check:stable-bundle` OK · Atlas Test b4 a b7 | **Parcial, aprovado**: §4d passos 1, 2, 4 e 5 na b5 (atualização local b3 → b4 → b5, dados preservados, Stable intacto); a b4 reprovou fórmula em bloco e alternativas (corrigidas na b5). Passos 3 e 6–11 não executados. Busca global com LaTeX cru nos títulos (b5) corrigida na b6; lista da busca coberta pelos cartões do Painel (ATL-061, b6) corrigida e conferida na b7 (busca no Painel: título renderizado, lista visível, clique abre o exercício) |
| 2026-12-09 | `main` local sobre `224e6bf` + alterações não commitadas (0.6.0: contas + exercícios de vários conteúdos) | Claude | Vitest 579/579 (64 arquivos) · Rust Stable 149/149 · Rust `--features devcenter` 183/183 · `tsc` sem erros · build e `check:stable-bundle` OK · Clippy só os 4 avisos preexistentes · SQL do Supabase em PGlite 7/7 · Atlas Test b9 e b10 compiladas | **Não executado** (sem projeto Supabase real e sem abrir o app): roteiro §4e pendente |
| 2026-12-10 | `main` local sobre `224e6bf` + 0.6.0 (migração com `grant usage` explícito, workflow com Supabase embutido) | Claude | Vitest 579/579 (64 arquivos) · Rust Stable 149/149 · Rust `--features devcenter` 183/183 · build e `check:stable-bundle` OK · SQL em PGlite 7/7, também simulando concessão automática desligada + RLS automático | **Parcial** no projeto Supabase real com o Atlas Test b10: migração aplicada e conferida (RLS, 2 políticas, privilégios de anon/authenticated); configuração salva e aceita; boas-vindas exibida; cadastro e entrada com o e-mail do dono (confirmação: ATL-070). Passos 8–14 do §4e não executados (o usuário vai conferir no Stable 0.6.0). ATL-069 achado na configuração |
| 2026-12-10 | `main` local sobre `224e6bf` + 0.5.5 (Stable sem contas; correções ATL-027, 071–076) | Claude | Vitest 587/587 (66 arquivos) · `tsc` sem erros · Rust Stable 156/156 · Rust `--features devcenter` 190/190 · build e `check:stable-bundle` OK | **Não executado** no Stable; Atlas Test b11 gerado para conferência |
| 2026-12-12 | `main` local sobre `224e6bf` + 0.6.0 RC final (contas, importador, Mini Atlas) | Claude | Vitest 644/644 (74 arquivos) · `tsc` sem erros · Rust Stable 173/173 · Rust `--features devcenter` 209/209 · Clippy só os 4 avisos preexistentes nos dois canais (`backup.rs` ×2, `documents.rs`, `integrity.rs`) · build e `check:stable-bundle` OK · varredura de credenciais sem achados | **Parcial**: cenário §4f, passos 1–22 no modo navegador (perfil local); 23 e 24 não executados; Supabase hospedado não testado (§4e pendente); Atlas Test b12 gerado |
| 2026-12-12 | Atlas Test **b12 instalado** (atualização b11 → b12) | Claude | — | **Parcial, aprovado**: §4f passos 1–22 no desktop, mais arrastar e redimensionar com o mouse real; passo 23 sem rede com sessão expirada e depois com a conta conectada (aprovado: "Offline", salva, volta a "Conectado" sozinho); passo 24 não executado. Stable intacto (hash do executável e arquivos de dados iguais antes e depois) |
| 2026-12-07 | `main` local sobre `dedd67b` (0.5.4.1, ATL-062) | Claude | Vitest 518/518 (57 arquivos) · Rust Stable 88/88 · `tsc` sem erros · build e `check:stable-bundle` OK · importação real (Rust, banco em memória) do pacote do usuário aceita | **Não executado** antes da publicação (o usuário pediu publicação direta no Stable); validar a importação no Stable 0.5.4.1 |

### Atlas 0.5.3 — Developer Edition (Claude, 2026-12-04)

**Ambiente.** Windows 11, Atlas Stable 0.5.9 instalado em `%LOCALAPPDATA%\Atlas` e **aberto durante todo o teste**
(PID 15900). Hash do `atlas.exe` do Stable antes e depois: `63B77302…F1D6` (inalterado). Nenhum dado do Stable foi
lido ou escrito. Cópia de segurança dos dados de teste antigos (`com.atlas.pls.test`, de 2026-12-02) em
`%USERPROFILE%\AtlasBuilds\backups\`.

**Atenção para quem repetir:** o app do Claude roda num pacote MSIX. Programas iniciados pelo shell do agente têm
o AppData **redirecionado** para `%LOCALAPPDATA%\Packages\Claude_…\LocalCache`, e um banco SQLite pode acabar com o
arquivo principal numa camada e o WAL em outra (vimos uma instância sem os dados gerados por outra). Para validar,
instale e abra o Atlas Test **pelo Explorer** (fora do pacote). Os resultados abaixo marcados "real" foram feitos
assim; os marcados "sandbox" valem para a interface, não para persistência.

| Passo | Resultado |
|---|---|
| Instalar b1 ao lado do Stable (real, instalador interativo) | **Aprovado.** `%LOCALAPPDATA%\Atlas Test\atlas-test.exe`, entrada "Atlas Test" em Aplicativos instalados e atalho próprio no Iniciar; Stable intacto e em execução |
| Identidade visual e de dados | **Aprovado.** Janela "Atlas Test — Developer Edition", ícone TEST, selo "TEST · build 1 · 60109db+32", pasta `com.atlas.pls.test` |
| Developer Center › Painel | **Aprovado.** Build #1, canal test, inicialização medida (484 ms), esquema 11/11, integridade ok |
| Dados fictícios (pequeno) | **Aprovado** (real). 77 registros em 2 ms; aparecem no Painel acadêmico ("[TESTE] Disciplina 1.1"…) depois de fechar e reabrir |
| Debug Console | **Aprovado.** Registros reais de partida, desempenho e geração, com nível, categoria, origem e hora |
| Test Runner — suítes internas | **Aprovado.** Isolamento 8/8, atualizador 12/12 (inclui pacotes adulterados e de outro canal), integridade e persistência |
| Test Runner — suítes externas | **Aprovado:** TypeScript (6,6 s) e Vitest (432/432, 19 s) executados pelo app. **Não executado:** as duas suítes cargo |
| Release Readiness | **Aprovado.** Itens automáticos vêm das execuções; "Testes automatizados" pendente sem cargo; "Publicar no GitHub" desabilitado |
| Configurações | **Aprovado.** "Atualização local do Atlas Test" no lugar do painel do GitHub |
| Atualizador — detecção | **Aprovado** (real). b1: "Você está na build mais recente (1)". Com b2 publicada: "Build 2 disponível", commit, notas, tamanho, SHA-256 e "assinatura verificada"; histórico lista b1 (instalada) e b2 |
| Atualizador — instalar pelo app (real) | **Aprovado.** b1 → b3: confirmação, app fecha, instala e reabre sozinho em < 15 s; selo "build 3"; histórico com "Instalação iniciada" e "Instalada · dados preservados"; dados fictícios intactos no Painel |
| Recuperação — reinstalar build anterior (real) | **Aprovado.** b3 → b2 com confirmação explícita ("Use só para recuperar…"), dados preservados; depois b2 → b3 de novo |
| Stable durante as 3 instalações | **Aprovado.** `atlas.exe` do Stable seguiu aberto (desde 18:47) e com o mesmo hash; o instalador do Test só fecha `atlas-test.exe` |
| Atualizador — pacotes inválidos na interface (real) | **Aprovado.** Manifesto adulterado temporariamente na pasta de builds (original restaurado e conferido depois): SHA-256 diferente, assinatura de outra chave, build do canal Stable, instalador com 1 byte trocado e hash atualizado (pego pela assinatura), manifesto truncado e nome com `..\` → todos "Build recusada" com mensagem própria e "Nada foi instalado" |
| Desempenho | **Reprovado na b1 → corrigido e validado na b3 (ATL-057)**: latência do banco permanece (4 sondas, 18 linhas), telas do menu medidas (`/dev`, `/dev/updates`, `/dev/testdata`…), memória com 7 processos (477 MB, WebView2 incluído) |
| Duas instâncias | **Achado ATL-056**: um segundo clique abre outra instância do mesmo app (preexistente, vale para o Stable) |
| Script de build | **Reprovado na b2 → corrigido**: `File.Replace` com `$null` falha no PowerShell 5.1; a publicação foi concluída à mão e a ordem passou a manter o `latest.json` anterior válido até a troca |
| Separação `dist`/`dist-test` | **Achado e corrigido**: a b1/b2 escreveram a interface do Test no `dist\` do Stable; agora vão para `dist-test\`, e o `dist\` do Stable foi refeito e aprovado pelo `check:stable-bundle` |

### Revalidação técnica final independente (Codex, 2026-12-03)

O hash do binário entregue pelo Claude coincidiu e os metadados informavam 0.5.9 e identificador de teste. O
perfil anterior já existia. Recompilei em debug sem instalador com o identificador novo
`com.atlas.pls.reval0526a19cc3` e confirmei 0.5.9 no host e 0.5.2.6 na UI. Os testes atravessaram o WebView2,
IPC e SQLite nativos. Último candidato: SHA-256 `ac1081046e7e01a0423ec08eca4fe911bd69f5061c5ec3e0cdc9b0fcd5958b19`.

| # | Estado | Evidência independente |
|---|---|---|
| 1 | Não executado conforme §4c | Conferi a versão no binário isolado, classificação automatizada e manifesto local. Painel no instalador oficial e assinatura de produção ficam para o Cursor. |
| 2 | Aprovado | Três conteúdos sintéticos aparecem na ordem da unidade. |
| 3 | Bloqueado no acervo afetado | Sem cópia autorizada e nenhuma unidade afetada investigada. O caso cruzado foi reproduzido com uma fixture no passo 27. |
| 4 | Aprovado | Duas marcas sobrepostas na mesma anotação, com dois IDs. |
| 5 | Aprovado | Abertura no Caderno, foco na dúvida e volta à anotação. Em rodada anterior, a marca reaberta perdia o vínculo no editor (ATL-055). |
| 6 | Aprovado | Pergunta contextualizada no compositor sem envio. |
| 7 | Aprovado | Remoção de uma marca, outra sobreposta preservada e aviso de que a dúvida continua no Caderno. |
| 8 | Aprovado | A confirmação descreveu a remoção definitiva, e a ação foi cancelada. |
| 9 | Aprovado | Anterior, próximo e volta à unidade, pela ordem registrada. |
| 10 | Aprovado | Exercício errado apareceu em “Para rever” e o host registrou Compreendido. |
| 11 | Aprovado | Exercício correto em sessão completa registrou Dominado apesar de erro em sessão de outro conteúdo. |
| 12 | Aprovado | Recarregar manteve o ID da sessão e a resposta já registrada. |
| 13 | Aprovado | Espaço revelou, teclas 1 e 3 avaliaram. Erro em sessão paralela com material compartilhado não bloqueou Dominado em outro conteúdo. |
| 14 | Aprovado | Exercícios ofereceram flashcards, e o fluxo seguinte ofereceu voltar à anotação sem repetir os exercícios. |
| 15 | Aprovado | 12 V e 2 kΩ deram 6 mA, Exato. |
| 16 | Aprovado | 9 Exato e 0,746824 Aproximado. |
| 17 | Aprovado | “doze” foi recusado com “Símbolo desconhecido”. |
| 18 | Aprovado | Hidrato deu 249,677 g/mol (249,68 a duas casas). pH 3, solução ácida. |
| 19 | Aprovado | Exemplo oficial importado na unidade escolhida, com conteúdos, exercício, cartão e mapa ligados. |
| 20 | Aprovado | Dois PDFs consecutivos, ambos com um segmento e uma página. |
| 21 | Aprovado | Fechamento nativo com revisão pendente. Após reabrir, o texto estava no SQLite e a cópia temporária foi limpa. |
| 22 | Aprovado | Troca de domínio preservou texto. Duas edições durante a troca de prioridade foram gravadas incluindo a mais recente. |
| 23 | Aprovado | Conteúdo na Lixeira recusou gravação. Restaurar e tentar de novo gravou com sucesso. |
| 24 | Aprovado, variante | Queda do renderer WebView2 após edição pendente. Ao recarregar, o SQLite ainda tinha a versão anterior e Restaurar gravou o rascunho. Encerramento do processo inteiro fica como evidência anterior do Claude. |
| 25 | Aprovado | Perguntas curta e longa, acentuação, dois PDFs, termos de localização e tópico ausente. As quatro respostas fundamentadas citaram o PDF correto, página 1. |
| 26 | Aprovado | Somatório de 1.000.000 termos com expressão longa recusado pelo orçamento de trabalho. |
| 27 | Aprovado | Diagnóstico encontrou vínculo cruzado sintético, preservou registro e anotação e permitiu escrita depois. |

**Migração 011:** arquivo sintético no esquema 010 preparado a partir do perfil descartável. Na abertura do
candidato final apareceram as colunas novas, com IDs e históricos legados intactos e `session_id = NULL`.
`PRAGMA quick_check` retornou `ok` e `foreign_key_check` sem linhas. Isso cobre abertura/migração de arquivo
antigo. O fluxo separado da tela de restauração de backup não foi testado nesta rodada.

**Atualizador:** geração do manifesto validada com fixture, pacote técnico 0.5.9 e tag pública 0.5.2.6. Revisão
do teste anterior cobre assinatura de outra chave, adulteração, manifesto/rede, versão antiga e dados preservados
de 0.5.8 a 0.5.9. O binário instalado de teste do atualizador estava ausente do caminho informado nesta rodada.
Nenhuma nova instalação assinada foi realizada. Configuração de produção permanece HTTPS e identificador de
produção intacto. O pacote de produção e publicação continuam sob responsabilidade do Cursor e do usuário.

### Correções pós-auditoria da 0.5.2.6 (Claude, 2026-12-03)

**Executáveis testados** (overlay de teste no `--config`; o `tauri.conf.json` versionado não muda):

| Executável | Commit | Identificador | SHA-256 |
|---|---|---|---|
| `%USERPROFILE%\Desktop\Atlas TESTE\Atlas TESTE 0.5.2.6 pos-auditoria.exe` (final, 0.5.9 / UI 0.5.2.6) | `6033cef` | `com.atlas.pls.val0526r2` | `c4abc042bf3819b5ea0ccaf6384340951e0863df089a1f1c2e65e51d4429928d` |
| `%LOCALAPPDATA%\Atlas Teste Updater\atlas.exe` (instalado pela atualização, 0.5.9) | `e170a36` | `com.atlas.pls.upd0526r2` | `35f1f597e9250686ce8d6e6696e969c3d9cd21bd5091acb626fee8529628566` |
| Instalador de teste `…_0.5.9_x64-setup.exe` (assinado com chave descartável) | `e170a36` | `com.atlas.pls.upd0526r2` | `1ffecddcbb6858e3e441efc67c731075e576deefdb7358cbddb934238c9afe2b` |
| App antigo de teste (0.5.8, `--no-bundle`) | `e170a36` | `com.atlas.pls.upd0526r2` | `b974dbc99ab7c977cf62ee6f3581da6f32d4ccba6962b9e6cea7312df58ab06d` |

Os dois executáveis 0.5.9 diferem apenas em 3 bytes do marcador de tipo de pacote (`UNK` → `NSS`), que o Tauri grava ao
empacotar. Os executáveis de teste usam a chave pública **de teste** e o endpoint `http://127.0.0.1:8765/latest.json`:
não consultam o GitHub nem aceitam instaladores assinados com a chave de produção.

**Método:** perfis novos e descartáveis; interface controlada pelo WebView2 (CDP local); digitação real
(`Input.insertText`); fechamento real da janela por `WM_CLOSE` (o mesmo do botão X); queda simulada por `taskkill /F`
**só do PID de teste**. PDF sintético gerado no teste. Sem banco, documentos ou chaves reais. O Atlas instalado do
usuário ficou aberto e intocado o tempo todo. Durante a rodada o usuário também usou a janela de teste (conversa
"Olá" na Central de IA), o que não afetou os resultados.

**Atualização assinada 0.5.8 → 0.5.9 (chaves descartáveis, servidor local, botões reais do painel):**

| Caso | Resultado |
|---|---|
| Manifesto gerado por `scripts/generate-latest-json.ps1` a partir do instalador real | Aprovado: `version` 0.5.9, `notes` "Atlas 0.5.2.6", tag `v0.5.2.6`, assinatura do `.sig` |
| Manifesto corrompido | Aprovado: recusado, sem download. Mensagem corrigida em ATL-054 e conferida no executável final |
| Versão mais antiga (0.5.7) / mesma versão (0.5.8) | Aprovado: "Você está atualizado." |
| Sem rede (servidor parado) | Aprovado: "Não foi possível verificar…" (o plugin dá a mesma mensagem para qualquer falha do endpoint) |
| Assinatura de outra chave | Aprovado: baixou e **recusou** ("signature was created with a different key"); nada instalado |
| Instalador adulterado com a assinatura original | Aprovado: **recusado** ("signature verification failed"); nada instalado |
| Atualização válida | Aprovado: baixou, verificou, instalou (NSIS passivo), reabriu como 0.5.9 |
| Dados preservados | Aprovado: mesmo conteúdo (mesmo ID), mesma unidade e anotação de marcação intacta |
| Chave de **produção** | **Não executado**: só existe no GitHub Actions. Procedimento para o Cursor em `docs/UPDATES.md` |

**§4c** (A = Aprovado, R = Reprovado, NE = Não executado, B = Bloqueado):

| # | Estado | Evidência |
|---|---|---|
| 1 | A (executável de teste) | Painel mostrou a versão pública e todos os casos acima. O executável oficial instalado não foi usado |
| 2 | A | A unidade lista o conteúdo; 3 conteúdos e 1 unidade sem problemas no diagnóstico |
| 3 | NE | Nenhuma unidade vazia no perfil de teste (substituído pelo passo 27) |
| 4–8 | NE | Dúvidas no editor não exercitadas nesta rodada |
| 9 | NE | — |
| 10–14 | NE | Sessões não exercitadas no app nesta rodada (cobertas pelos testes Rust e de interface) |
| 15 | NE | — |
| 16 | A | ∫x² de 0 a 3 = 9 "Exato"; ∫exp(−x²) de 0 a 1 ≈ 0,746824133 "Aproximado" |
| 17 | A | "doze" → alerta "Símbolo desconhecido" sem travar |
| 18 | NE | — |
| 19 | A | Exemplo colado → prévia pediu destino → disciplina escolhida → 2 conteúdos, 2 exercícios, 1 flashcard e 1 mapa ligados aos conteúdos; diagnóstico continuou limpo |
| 20 | NE | Um PDF só |
| 21 | A | Fechar no X 2–4 ms depois de digitar (status "Alterações não salvas"); ao reabrir o texto estava gravado. Repetido no executável final |
| 22 | NE | No app, só edições rápidas (banco = tela, rascunho limpo); a troca de domínio está coberta por `ContentPage.autosave.test.tsx` |
| 23 | A | "Não foi possível salvar." + "Tentar novamente", rascunho guardado, nunca "Salvo"; restaurar + tentar de novo gravou |
| 24 | A | Rascunho sobreviveu ao `taskkill /F`; "Restaurar" gravou e limpou o rascunho |
| 25 | A | Resposta com o trecho e "PDF sintético ATL-053 (p. 1)"; tema ausente → "Não encontrei nos seus materiais…" |
| 26 | A | Recusa imediata com o máximo sugerido (285.714 termos) |
| 27 | A | "Nenhum problema encontrado"; gravações normais em seguida |

### Auditoria independente da 0.5.2.6

- A base `154d2ab` repetiu 313/313 no Vitest e 67/67 no Cargo. A listagem de testes carregou 39 arquivos de
  `src/` na base. Nenhuma suíte duplicada de worktree. Ao rodar junto com build, uma etapa intermediária
  passou 362/362. Houve interações na faixa de 500–700 ms. O relato anterior de duas falhas não identificou
  os testes, e elas não reapareceram. A regressão Rust do extrator usa canais para sincronizar o timeout e
  a liberação do worker, sem alteração nos tempos do usuário ou no timeout global da suíte.
- A suíte final cobre a matriz de domínio e retomada, contratos de vínculo, importação com rollback,
  referências e prévia, isolamento de histórico, envio e recuperação do chat, guarda do SQLite, PDF
  desktop e browser, exclusão do índice de busca, manifesto e cálculos. Os benchmarks novos usam
  resultados independentes. Casos adicionais reproduziram defeitos antes das respectivas correções.
- O script do manifesto, em diretório temporário, passou com um instalador `0.5.9` e uma assinatura
  fictícia. Rejeitou tag de outra versão, ausência de assinatura, dois instaladores compatíveis e somente
  instalador antigo. Isso cobre seleção e metadados. A verificação de assinatura criptográfica real requer
  um artefato assinado e o fluxo de atualização completo.
- Build real com `tauri build --debug --no-bundle` e perfil descartável. O PDF sintético foi
  aberto e indexado no host como uma página e um trecho. O IATLAS respondeu à saudação, recuperou a
  conversa ao voltar da Biblioteca e citou a página 1 para “polaridade sintetica”. A pergunta “Busque no
  meu PDF a frase sobre polaridade sintetica” retornou um falso negativo (ATL-053). O candidato
  recompilado após os ajustes finais reabriu a conversa com a citação e exibiu o PDF como indexado. A
  reindexação terminou com sucesso e a pergunta longa reproduziu o falso negativo novamente.
- O roteiro §4c integral continua pendente. Priorize fechamento imediato durante autosave, falha de
  escrita e nova tentativa, reinício durante sessão, recuperação de atlas-ai-v1 e validação do instalador
  assinado. Sem uso de credenciais externas, documentos privados ou banco acadêmico real na auditoria.
