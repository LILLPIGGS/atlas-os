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
