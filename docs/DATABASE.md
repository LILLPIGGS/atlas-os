# Banco de dados

## Localização

- Arquivo: `atlas.db`
- Diretório: a pasta do **perfil ativo** (`account::profiles::active_dir`, desde a 0.6.0):
  - modo local (sem conta): `app_data_dir` do Tauri (`com.atlas.pls`), a pasta de sempre;
  - conta Atlas: `<app_data_dir>/profiles/<uuid-da-conta>/`.
- Backups: `<pasta do perfil>/backups/atlas-backup-YYYYMMDD-HHMMSS.db`
- Cada perfil tem o próprio banco, com as mesmas migrações. O registro de perfis fica em
  `<app_data_dir>/profiles/registry.json` (detalhes em [`ACCOUNTS.md`](ACCOUNTS.md)). Nenhuma migração SQLite
  nova na 0.6.0; a única mudança de esquema é no Supabase (`supabase/migrations/`).

## Migrações

Tabela `schema_migrations(version, applied_at)`.

| Versão | Arquivo | Descrição |
|--------|---------|-----------|
| 1 | `001_initial.sql` | Núcleo acadêmico, exercícios, planejamento, settings, IA imports |
| 2 | `002_phase2.sql` | Flashcards, reviews, dashboard_items, custom_widgets, help_progress, update_history |
| 3 | `003_phase35.sql` | Soft-delete (`deleted_at`), unidades enriquecidas, campos `*_ai_md`, planos arquiváveis |
| 4 | `004_content_position.sql` | Coluna `contents.position` para reordenação persistente |
| 5–10 | `005_phase40.sql` … `010_study_flow.sql` | Fases 4.0–5.2 e fluxo de estudo (sessões, respostas) |
| 11 | `011_session_origin.sql` | `exercise_attempts.session_id` e `flashcard_reviews.session_id` (TEXT, nulo). Aditiva: o histórico existente fica com NULL (= avulso). Usada pelo domínio (ATL-051) |

Todas as migrações ficam em `src-tauri/src/migrations/` e são registradas em `db/migrate.rs`. Cada uma roda numa
transação, e uma falha no meio não grava nada (ATL-017).

A migração 2 **preserva** preferências de `dashboard_widgets` ao popular `dashboard_items`.
A migração 3 é aditiva: materiais e agendamentos existentes são mantidos; exclusões passam a ir para a lixeira.

## Tabelas principais

- `courses`, `semesters`, `subjects`, `units`, `contents`
- `content_links` (rede de conhecimentos — estrutura pronta)
- `assessments`
- `exercises`, `exercise_attempts`
- `tasks`, `study_plans`, `study_plan_items`, `goals`
- `activity_log`, `review_logs`
- `settings`, `dashboard_widgets`, `ai_imports`
- `flashcard_decks`, `flashcards`, `flashcard_reviews`
- `dashboard_items`, `custom_widgets`
- `help_progress`, `update_history`

## Integridade

- `FOREIGN KEY` ativas
- Exclusões em cascata nos vínculos principais (curso → disciplinas → conteúdos; baralho → cartões)
- **Diagnóstico somente leitura (ATL-038):** `commands/integrity.rs::academic_integrity_report`, exposto por
  `get_academic_integrity_report` e em Configurações › Diagnóstico › Integridade acadêmica. Roda com
  `PRAGMA query_only = ON` e não altera nada. Aponta: conteúdo numa unidade de outra disciplina, numa unidade na
  Lixeira ou inexistente; conteúdo ou unidade sem disciplina; exercícios, flashcards, baralhos, mapas e dúvidas
  ligados a conteúdo de outra disciplina ou inexistente; dúvida com unidade incoerente; relação com ponta
  inexistente. Casos ambíguos ficam marcados para decisão do usuário. Uma recuperação futura deve ter backup,
  prévia, transação e IDs preservados.
- **Gravação de anotações (ATL-050):** `save_content_notes` retorna erro quando nenhuma linha muda (conteúdo
  inexistente ou na Lixeira), em vez de "salvo".

## Exportação

- JSON completo (`format: atlas-export`), incluindo tabelas da fase 2
- CSV de tabelas allowlisted
- Markdown de anotações por conteúdo
