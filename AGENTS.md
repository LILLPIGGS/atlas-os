# AGENTS.md — guia para agentes e contribuidores

Este arquivo orienta modificações futuras no Atlas (incluindo sessões do Cursor).

## Princípios

1. **Offline-first**: funcionalidades essenciais não dependem de rede/APIs pagas.
2. **Não apagar dados do usuário**: migrações devem ser aditivas; nunca resetar o DB em produção.
3. **Sem botões mortos**: o que não está pronto fica em “Em breve” ou oculto.
4. **pt-BR** na interface.
5. **Regras de negócio testáveis** em `src/domain/` com Vitest.
6. **Arquivos focados**: evite monólitos; separe feature / domain / commands.

## Como alterar o banco

1. Crie `src-tauri/src/migrations/00N_descricao.sql`.
2. Registre a aplicação em `db/migrate.rs`.
3. Atualize modelos Rust e TypeScript.
4. Documente em `docs/DATABASE.md`.

## Como adicionar um comando Tauri

1. Implemente em `src-tauri/src/commands/`.
2. Registre em `lib.rs` (`generate_handler!`).
3. Exponha em `src/services/api.ts` (Tauri + fallback browser quando fizer sentido).
4. Use `camelCase` no JSON (`serde(rename_all = "camelCase")`).

## Como adicionar uma tela

1. `src/features/<modulo>/...`
2. Rota em `src/App.tsx`
3. Item na `Sidebar` (ou “Em breve”)
4. Estados vazios / loading / erro

## Estilo de UI

- Tema escuro padrão; variáveis CSS em `src/styles/index.css`
- Tipografia: IBM Plex Sans + Source Serif 4
- Evitar poluição visual, cards desnecessários e gradientes genéricos
- Feedback via toast; confirmar exclusões destrutivas

## Testes obrigatórios ao mudar domínio

```bash
npm test
npm run lint
```

Antes de release desktop:

```bash
npm run build
npm run tauri build
```

## O que não fazer

- Commitar segredos / API keys
- Misturar lógica SQL na UI React
- Introduzir dependências pesadas sem necessidade
- Quebrar o formato `atlas-ai-v1` sem versionar (`atlas-ai-v2`)
- Tratar tempo de estudo como domínio real da matéria

## Widgets e i18n

- Catálogo: `src/features/dashboard/widgetCatalog.ts`
- Textos de UI: `src/i18n/pt-BR.ts` (padrão pt-BR)
- Layout persistido em `dashboard_items` (não apague dados acadêmicos ao remover widget)

## Flashcards

- Algoritmo SM-2 em `src/domain/sm2.ts` (espelhado no Rust)
- Nunca execute código arbitrário em widgets personalizados — só configuração JSON

## Atualizador

- Ver `docs/UPDATES.md`. Nunca commit keys em `.secrets/` ou `*.key`.

## Fases

- v0.4.0 Active Learning: dúvidas, navegação contínua, biblioteca, mapas, ferramentas, semestres/notas, branding oficial (`branding/atlas-mark/`).
- Não anuncie módulos futuros como prontos; use “Em breve”.
- Ícones do executável: regenerar a partir de `branding/atlas-mark/atlas-mark-source.png` (não redesenhar).

Respeite o `ROADMAP.md`. v0.3 entregou grade de widgets fluida, cores de domínio, caderno de erros e simulados básicos; próximos focos: caderno avançado, relatórios de simulado, biblioteca.
