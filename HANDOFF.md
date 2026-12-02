# HANDOFF.md — Registro de entregas entre agentes

Entradas mais recentes no topo. Cada entrega lista: arquivos, decisões, causas corrigidas, testes, riscos
e pontos para revisão. Estados e evidências dos bugs ficam em [`BUGS.md`](BUGS.md); comandos e roteiros
manuais, em [`TESTING.md`](TESTING.md); regras de colaboração, em [`AGENTS.md`](AGENTS.md).

---

## 2026-12-02 — Claude → Codex · Fase 0 (estabilização) · branch `claude/stability-hotfix`

| | |
|---|---|
| **De / para** | Claude (arquitetura e qualidade) → **Codex** (revisão independente e testes) |
| **Branch / base** | `claude/stability-hotfix`, criada a partir de `main` @ `e5aceb1` (0.5.2.2) |
| **Worktree** | `%USERPROFILE%\Desktop\atlas-os\.claude\worktrees\stability-hotfix` |
| **Estado Git** | Um commit na branch, **sem push e sem merge**. A pasta principal (`main`) não foi alterada |
| **Versão** | **Não alterada** (`tauri.conf.json` 0.5.6 / UI 0.5.2.2) |
| **Estado do Atlas** | Fase 0 implementada e validada **só por testes automatizados**. **Não validada no app real; o Atlas ainda não deve ser considerado estável** |
| **Próximos passos** | 1) Revisão independente do Codex → 2) correções restantes → 3) roteiros manuais no app (usuário) → 4) revisão de integração (Cursor) → 5) merge, mediante autorização |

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
- O worktree do Claude fica em `atlas-os\.claude\worktrees\`, e `.claude/` não está no `.gitignore`. Na pasta principal, ele aparece como não rastreado:
  **não o adicione a commits** (`git add -A` na pasta principal o incluiria). Ignorar `.claude/worktrees/` depende de autorização.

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
7. Mapear os achados da **sua própria auditoria** para os IDs do `BUGS.md`: marcar quais já foram corrigidos aqui e registrar os novos como **ATL-033+**.

### 14. Como o Codex acessa e revisa
Na pasta principal do repositório (`%USERPROFILE%\Desktop\atlas-os`), sem trocar a branch dela, porque outros agentes trabalham ali:

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" log --oneline main..claude/stability-hotfix
```

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" diff --stat main...claude/stability-hotfix
```

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" show claude/stability-hotfix:HANDOFF.md
```

Para rodar os testes, use um **worktree próprio do Codex** (não edite o worktree do Claude nem a pasta principal):

```powershell
git -C "$env:USERPROFILE\Desktop\atlas-os" worktree add -b codex/phase0-review "$env:USERPROFILE\Desktop\atlas-os-codex-review" claude/stability-hotfix
```

(O worktree fica **fora** da pasta do repositório, para não aparecer como arquivo não rastreado para os outros agentes.)

Depois, dentro dele: `npm ci`, `npm run build`, `cd src-tauri; cargo test --locked`, `cargo clippy --all-targets --locked`,
`$env:NODE_OPTIONS="--no-experimental-webstorage"; npx vitest run`, `npx tsc --noEmit` (detalhes em `TESTING.md` §1).
Registre a revisão como nova entrada no topo deste arquivo e atualize os estados em `BUGS.md`.
Criar worktree ou branch e fazer commits exige a autorização do usuário (`AGENTS.md`).

### 15. Testes manuais no app real
Siga o `TESTING.md` §4: identificador isolado `com.atlas.pls.test` via `--config` com um arquivo em `%TEMP%`, Atlas instalado
e outros servidores de desenvolvimento fechados (porta 3847), confirmação de que o app abre sem dados reais, **sem mexer em chaves de API**, e 8 roteiros
(chat com falha de provedor, rede desligada, PDF acentuado, interface responsiva durante o processamento, PDF inválido,
fechamento durante o processamento, ciclo da Lixeira e importação/remoção repetidas).
Só depois desses roteiros um bug pode passar para **Validado** em `BUGS.md`.

### 16. Recomendações para as próximas fases
- **Antes de publicar:** resolver o ATL-011 (esquema de versões) e validar a Fase 0 no app.
- **Fase 1 (chat/respostas):** ATL-008 (tipografia do Markdown), ATL-009 (Interromper + timeouts), ATL-012 (UTF-8 no streaming), ATL-021–023, 025, 029, 030.
- **Fase 2 (segurança):** ATL-010 (`save_text_file`), ATL-015 (escopo do asset e chave mestra), ATL-016, 024, 026, ATL-032.
- **Fase 3 (estrutura):** extração em processo separado (fecha o ATL-004), migrações atômicas (ATL-017), `restore_backup` seguro (ATL-027), busca (ATL-013/018), desempenho (ATL-019).
- **Infraestrutura:** fixar o Node 22 (`.nvmrc` / `engines`) por causa do ATL-020; `cargo test` + `clippy -D warnings` no CI; considerar um identificador de teste com serviço de keyring próprio.
- **Outros:** proteger com senha a chave de assinatura do updater (ver `BUGS.md`).
