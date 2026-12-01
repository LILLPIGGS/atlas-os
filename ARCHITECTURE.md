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

- Banco: `atlas.db` em `app_data_dir` (fora do instalador).
- Migrações versionadas em `schema_migrations` + SQL em `src-tauri/src/migrations/`.
- `PRAGMA foreign_keys=ON`, WAL habilitado.
- Backups: cópia do arquivo `.db` em `backups/`.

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

## Segurança

- APIs externas opcionais (OpenAI/Anthropic); IATLAS funciona offline com motor local.
- Credenciais mascaradas em `list_settings`; excluídas de exportações acadêmicas.
- Importação JSON validada (Zod no frontend + checagem Rust).
- CSP configurada no `tauri.conf.json`.
- Anotações tratadas como dados (sanitização de prompt injection).

## Decisões técnicas

| Decisão | Motivo |
|---------|--------|
| `rusqlite` bundled (sem `tauri-plugin-sql`) | Controle total de migrações e evitar conflito `libsqlite3-sys` |
| HashRouter | Compatível com `file://` / asset protocol do Tauri |
| Domínio em TypeScript + persistência em Rust | Testes rápidos no CI/web + integridade no desktop |
| FSRS/Anki adiado para Fase 2 | Prioridade: núcleo utilizável antes do simulado |
