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

## Segurança

- Sem APIs externas obrigatórias na Fase 1.
- Importação JSON validada (Zod no frontend + checagem Rust).
- CSP configurada no `tauri.conf.json`.
- Chaves de API futuras: nunca no código; usar secure storage do SO.

## Decisões técnicas

| Decisão | Motivo |
|---------|--------|
| `rusqlite` bundled (sem `tauri-plugin-sql`) | Controle total de migrações e evitar conflito `libsqlite3-sys` |
| HashRouter | Compatível com `file://` / asset protocol do Tauri |
| Domínio em TypeScript + persistência em Rust | Testes rápidos no CI/web + integridade no desktop |
| FSRS/Anki adiado para Fase 2 | Prioridade: núcleo utilizável antes do simulado |
