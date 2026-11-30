# Relatório — Fase 1 (v0.1.0)

## Objetivo imediato

Versão utilizável para estudar para o simulado, com base sólida para expansão até a faculdade.

## Funcionalidades implementadas

| Área | Status |
|------|--------|
| Desktop Tauri 2 + React/TS/Vite/Tailwind | OK |
| SQLite local + migrações | OK |
| Dashboard + widgets | OK |
| Cursos / disciplinas / unidades / conteúdos | OK |
| Avaliações + média ponderada | OK |
| Anotações Markdown/LaTeX + autosave | OK |
| Estados de domínio + log de revisão | OK |
| Exercícios + tentativas + sessão | OK |
| Tarefas / metas / planos de estudo | OK |
| Central de IA (prompts + import JSON) | OK |
| Backup DB + export JSON/MD/CSV | OK |
| Tema escuro/claro, pesquisa, pt-BR | OK |
| Testes de domínio | OK |

## Limitações conhecidas

- Flashcards/FSRS, caderno de erros, simulados com timer, biblioteca de arquivos e ferramentas de engenharia: **Fase 2/3** (marcados como “Em breve”).
- Importação de flashcards no JSON é aceita/contada, mas ainda não persiste deck completo.
- Restauração de backup via file picker na UI ainda é parcial (documentada; cópia manual do `.db` funciona).
- Build do instalador Windows deve ser feito em máquina Windows (ou CI Windows); ambiente Linux gera pacotes Linux.
- Modo navegador usa `localStorage` (apenas preview de UI).
- Visualização PDF in-app e anexos de arquivos: não na Fase 1.
- Semestres: schema pronto; UI completa de arquivamento histórico fica na Fase 3.

## Como usar rápido para o simulado

1. Instale/compile o Atlas no Windows (`npm run tauri build`) ou rode `npm run tauri dev`.
2. Crie um curso tipo **Vestibular / simulado**.
3. Cadastre disciplinas e conteúdos do edital.
4. Use a **Central de IA** para importar exercícios/resumos gerados no Claude/ChatGPT.
5. Monte um **plano de estudos** até a data do simulado.
6. Pratique no **Banco de exercícios** e atualize o domínio na Central de estudos.
7. Faça **backup** antes de qualquer atualização.

## Critérios de qualidade verificados neste ambiente

- [x] `npm test` (10 testes)
- [x] `npm run build` (frontend)
- [x] `cargo check` (backend Rust)
- [ ] Instalador Windows nativo (requer host Windows / CI)
