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

**Node ≥ 25:** o `localStorage` nativo do Node conflita com o do jsdom. O `vite.config.ts` já desliga esse recurso nos
workers de teste quando o Node é ≥ 25, então nenhuma variável de ambiente é necessária. O CI continua no Node 22.

**Escopo do Vitest:** só os testes do projeto são coletados (hoje, 20 arquivos em `src/`). As pastas de worktrees de agentes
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

## 5. Resultados registrados

| Data | Branch / base | Agente | Automatizado | App real |
|---|---|---|---|---|
| 2026-12-02 | `claude/stability-hotfix` sobre `e5aceb1` | Claude | Rust 31/31 · Vitest 79/79 (20 arquivos) · `tsc` sem erros · build OK · Clippy sem avisos novos (3 preexistentes) | **Não executado** (roteiros §4 pendentes) |
| 2026-12-02 | `main` local (`15166af` + configuração), Node 26.13.1, depois do `npm ci` | Claude | Rust 31/31 · `npm test` 79/79 (20 arquivos, sem `NODE_OPTIONS`) · `tsc` sem erros · build OK · Clippy sem avisos novos (3 preexistentes) | **Não executado**; executável de teste disponível (§4, opção A) |
| 2026-12-02 | `claude/iatlas-0525` sobre `3e37d74` (0.5.2.5) | Claude | Vitest 128/128 (23 arquivos) · Rust 37/37 · `tsc` sem erros · Clippy sem avisos novos | **Não executado** (roteiro §6 pendente) |
