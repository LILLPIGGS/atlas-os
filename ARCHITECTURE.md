# Arquitetura — Atlas

## Visão geral

O Atlas é um app **desktop offline-first** (Tauri 2). A UI em React conversa com comandos Rust que persistem em SQLite no diretório de dados do usuário.

```
┌─────────────────────────────────────────────┐
│ React (features / components / domain)      │
│  services/api.ts  ←── isTauri? ──┐          │
└──────────────┬───────────────────┼──────────┘
               │ invoke            │ browserStore (dev)
               ▼                   ▼
┌──────────────────────┐   ┌──────────────────┐
│ Tauri commands (Rust)│   │ localStorage     │
│ db/ + migrations     │   │ (preview only)   │
│ SQLite (atlas.db)    │   └──────────────────┘
└──────────────────────┘
```

## Camadas

| Pasta | Responsabilidade |
|-------|------------------|
| `src/features/*` | Telas e fluxos por módulo |
| `src/components/*` | UI reutilizável (sem regra de negócio) |
| `src/domain/*` | Regras puras testáveis (domínio, médias, planos, schema IA) |
| `src/services/*` | Acesso a persistência / IPC |
| `src/types/*` | Contratos TypeScript |
| `src-tauri/src/db` | Conexão, migrações, modelos |
| `src-tauri/src/commands` | Handlers IPC |
| `docs/` | Formatos, banco, build |

## Persistência

- Banco: `atlas.db` na pasta do perfil ativo (fora do instalador): `app_data_dir` no modo local ou
  `app_data_dir/profiles/<uuid>/` com uma conta Atlas (0.6.0, [`docs/ACCOUNTS.md`](docs/ACCOUNTS.md)).
- Migrações versionadas em `schema_migrations` + SQL em `src-tauri/src/migrations/`.
- `PRAGMA foreign_keys=ON`, WAL habilitado.
- Backups: cópia do arquivo `.db` em `backups/`.

## Mini Atlas e barramento de mudanças (0.6.0)

- O Mini Atlas ([`docs/MINI_ATLAS.md`](docs/MINI_ATLAS.md)) é uma janela interna na **mesma árvore React**, irmã do
  `HashRouter`, com um `MemoryRouter` por aba que reaproveita as páginas reais. Mesmo `api`, mesmo banco, mesmas
  regras.
- `src/lib/dataEvents.ts`: `api` é embrulhado por `withDataEvents`, que emite um evento local depois de cada mutação
  **confirmada**. As telas assinam com `useDataChanged(filtro, recarregar)`. Sem polling e sem rede.
- Anotações: uma `NoteSaveQueue` por conteúdo compartilhada (`attachNoteSave`), com `subscribeFields` (edição ao vivo
  entre telas), `rebase` (texto gravado por fora × edição pendente → conflito explícito) e `maxWaitMs` (gravação
  periódica).
- Estado da janela por perfil em `localStorage` (`profileKey("atlas.miniAtlas.v1")`).

## Modo navegador

Quando `__TAURI_INTERNALS__` não existe, `services/api.ts` usa `browserStore` (`localStorage`). Serve para desenvolver UI; **não** substitui o desktop para uso real de longo prazo.

## Extensibilidade

Novos módulos devem:

1. Adicionar tabelas via nova migração `00N_*.sql`.
2. Expor comandos em `commands/` e registrá-los em `lib.rs`.
3. Criar `features/<modulo>` + rotas em `App.tsx`.
4. Manter regras de negócio em `domain/` com testes Vitest.
5. Atualizar `CHANGELOG.md` e `ROADMAP.md`.

## IATLAS Core (0.5.0)

Camada em `src/ai/` independente do modelo de linguagem:

| Módulo | Papel |
|--------|--------|
| Knowledge Engine | Recuperação estruturada/textual no SQLite |
| Context Engine | Escopo e texto sanitizado para o motor |
| Reasoning Engine | Motor local determinístico ou LLM autorizado |
| Memory Engine | Histórico de conversas (`ai_conversations` / `ai_messages`) |
| Document Engine | Contrato Biblioteca → 0.5.1 (sem OCR nesta versão) |
| Action Engine | Somente leitura/abrir fonte |
| Security & Permissions | Conhecimento fechado; sem web search |
| Source & Validation | Fontes só se existirem no bundle recuperado |

Provedores GPT/Claude em `src/ai/providers/` **não** recebem o acervo automaticamente.

### Recuperação acadêmica (0.5.2.5)

Desde a 0.5.2.5, perguntas acadêmicas seguem um fluxo próprio: termos do tema (sem palavras do pedido, com radical e
sem acentos) → trechos com metadados (disciplina/unidade/conteúdo/página) → ranking BM25F com limiar mínimo e foco
de disciplina → resposta montada com as frases que respondem (definição, exemplo, relação). O formato interno das
mensagens é Markdown + LaTeX; HTML do editor é convertido por `src/lib/richText.ts` e nunca executado.
Detalhes, limites e opções de evolução: [`docs/IATLAS.md`](docs/IATLAS.md).

## Segurança

- APIs externas opcionais (OpenAI/Anthropic); IATLAS funciona offline com motor local.
- Credenciais mascaradas em `list_settings`; excluídas de exportações acadêmicas.
- Importação JSON validada (Zod no frontend + checagem Rust).
- CSP configurada no `tauri.conf.json`.
- Contas (0.6.0): Supabase Auth chamado só pelo Rust; tokens nunca chegam ao WebView; refresh token no
  Gerenciador de Credenciais; RLS por usuário no Supabase ([`docs/ACCOUNTS_SECURITY.md`](docs/ACCOUNTS_SECURITY.md)).
- Anotações tratadas como dados (sanitização de prompt injection).

## Robustez do host (Fase 0 de estabilização)

- **Acesso ao banco:** todo comando passa por `db::with_db` → `with_conn_verified`. Um panic dentro do comando é capturado
  (`catch_unwind`) e vira erro. Transações deixadas abertas sofrem ROLLBACK. Um mutex envenenado só volta a ser usado
  depois de `verify_connection` (ROLLBACK + `PRAGMA quick_check`). Se a verificação falhar, o banco fica bloqueado com
  mensagem clara, em vez de operar sobre um estado inconsistente.
- **Trabalho pesado fora do thread da UI:** extração de PDF, importação e leitura de arquivos são comandos `async` com
  `spawn_blocking`. A extração roda num thread dedicado (pilha de 64 MiB, `catch_unwind`, timeout de 180 s), um extrator por vez,
  sem segurar o lock do banco. Limite conhecido: estouro de pilha/OOM ainda encerram o processo; o isolamento completo
  (processo separado) está planejado para a Fase 3.
- **Indexação atômica:** `index_document_atomic` troca páginas, segmentos, vetores e status do job numa única transação. Jobs
  interrompidos são marcados como `failed` na inicialização (`recover_interrupted_jobs`). Quem controla o job no desktop é o host,
  não o frontend.
- **Texto do usuário é preservado byte a byte.** `redact_secrets` / `redact_for_log` só se aplicam a logs e mensagens de erro.
- **Lixeira:** remover = soft delete (`deleted_at`). As buscas ignoram itens na Lixeira. A exclusão definitiva é transacional e
  mantém a cópia do PDF em disco (liberação de espaço pendente: ATL-032).

## Decisões técnicas

| Decisão | Motivo |
|---------|--------|
| Recuperar mutex envenenado só após verificar integridade; caso contrário manter bloqueado | Falha isolada não pode inutilizar o banco, nem permitir escrita sobre estado inconsistente (Fase 0, ATL-002) |
| Não redigir conteúdo de documentos | A redação corrompia texto acadêmico; o conteúdo é do usuário e fica local (Fase 0, ATL-001) |
| Caminho do PDF a processar vem do banco, não do frontend | Evita ler arquivos arbitrários e garante consistência com o item (Fase 0) |
| `rusqlite` bundled (sem `tauri-plugin-sql`) | Controle total de migrações e evitar conflito `libsqlite3-sys` |
| HashRouter | Compatível com `file://` / asset protocol do Tauri |
| Domínio em TypeScript + persistência em Rust | Testes rápidos no CI/web + integridade no desktop |
| FSRS/Anki adiado para Fase 2 | Prioridade: núcleo utilizável antes do simulado |
