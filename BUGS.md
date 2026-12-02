# BUGS.md — Registro de problemas do Atlas

Fonte: auditoria técnica de 2026-12-02 (Claude) + achados da Fase 0. Base de código auditada: `e5aceb1` (0.5.2.2).

**Legenda**
- **Prioridade:** P0 crítico · P1 alto · P2 médio · P3 baixo
- **Confirmação:** *Confirmado* (evidência no código/teste) · *Potencial* (hipótese ainda não reproduzida)
- **Estado:** `Pendente` · `Corrigido (testes)` = corrigido e coberto por testes automatizados, **ainda não validado no app** · `Parcial` · `Validado` = confirmado no aplicativo real

Ao mudar um estado, registre a evidência e a branch/commit. Novos problemas recebem o próximo ID livre.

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
| ATL-008 | P1 | Confirmado | Formatação confusa das respostas (classes `prose` sem plugin; motor local) | 1 | Pendente |
| ATL-009 | P1 | Confirmado | "Interromper" não funciona no desktop; sem timeout nos provedores | 1 | Pendente |
| ATL-010 | P1 | Confirmado | `save_text_file` grava em qualquer caminho do disco | 2 | Pendente |
| ATL-011 | P1 | Confirmado | Esquema de versões (semver 0.5.6 × roadmap 0.5.3–0.5.6) e versão fixa no código | 1 | Pendente — **bloqueia a próxima publicação** |
| ATL-012 | P2 | Confirmado | Streaming quebra caracteres UTF-8 entre pedaços (`from_utf8_lossy`); erros/stop_reason ignorados | 1 | Pendente |
| ATL-013 | P2 | Confirmado | Busca vetorial morta (`vectorIndex.ts` sem uso); `LIMIT 200` sem ORDER BY | 3 | Pendente |
| ATL-014 | P2 | Confirmado | Linux/macOS: `replace('/', '\\')` quebra caminhos | 3 | Pendente |
| ATL-015 | P2 | Confirmado | Escopo asset `$APPDATA/**` expõe banco e chave mestra; permissões `fs:*` sem uso | 2 | Pendente |
| ATL-016 | P2 | Confirmado | Proteção fraca contra prompt injection; PDF no prompt de sistema | 2 | Pendente |
| ATL-017 | P2 | Confirmado | Migrações não atômicas (`ALTER TABLE` em 009) podem impedir o app de abrir | 3 | Pendente |
| ATL-018 | P2 | Confirmado | Índice inútil em `document_segments(content)`; LIKE sem relevância; `lower()` só ASCII | 3 | Pendente |
| ATL-019 | P2 | Confirmado | N+1 chamadas IPC por mensagem do chat | 3 | Pendente |
| ATL-020 | P2 | Confirmado | Ambiente local: `node_modules` desatualizado; Vitest falha no Node ≥ 25 (webstorage) | — | Parcial (falta fixar o Node 22) |
| ATL-021 | P3 | Confirmado | Erros do Rust (string) perdidos por `e instanceof Error` | 1 | Parcial |
| ATL-022 | P3 | Confirmado | Chamadas `void api.x()` sem `catch`; sem handler de `unhandledrejection` | 1 | Parcial |
| ATL-023 | P3 | Confirmado | Mensagem do usuário só aparece quando a resposta termina | 1 | Pendente |
| ATL-024 | P3 | Confirmado | Iframe de URL externa sem `sandbox` | 2 | Pendente |
| ATL-025 | P3 | Confirmado | `excerpt()` remove `_*[]()` e corrompe fórmulas no contexto da IA | 1 | Pendente |
| ATL-026 | P3 | Confirmado | Importação sem limite/cabeçalho `%PDF`; dev server com `host:true` | 2 | Pendente |
| ATL-027 | P1 | Potencial | `restore_backup` renomeia por cima do banco aberto (falha no Windows / risco de corrupção) | 3 | Pendente |
| ATL-028 | P2 | Potencial | Páginas fictícias quando o extrator não separa páginas → citações erradas | 3 | Pendente |
| ATL-029 | P2 | Potencial | Links nas respostas podem navegar a janela do app para fora | 1 | Pendente |
| ATL-030 | P2 | Potencial | Histórico com mensagens de usuário consecutivas após falha (Anthropic) | 1 | Pendente |
| ATL-031 | P1 | Confirmado (novo, Fase 0) | Lixeira do desktop sempre vazia; restaurar/excluir com argumento errado | 0 | Corrigido (testes) |
| ATL-032 | P3 | Confirmado (melhoria) | Exclusão definitiva não libera o espaço da cópia gerenciada do PDF | 2/3 | Pendente (decidido pelo usuário) |
| ATL-033 | P2 | Confirmado (integração) | Vitest da pasta principal executava também os testes das cópias em `.claude/worktrees/` | — | Corrigido (testes) |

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
- **ATL-017:** `db/migrate.rs` `apply()` sem transação.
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
