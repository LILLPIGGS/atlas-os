# Banco de dados

## Localização

- Arquivo: `atlas.db`
- Diretório: `app_data_dir` do Tauri (`com.atlas.pls`)
- Backups: `<app_data_dir>/backups/atlas-backup-YYYYMMDD-HHMMSS.db`

## Migrações

Tabela `schema_migrations(version, applied_at)`.

| Versão | Arquivo | Descrição |
|--------|---------|-----------|
| 1 | `001_initial.sql` | Núcleo acadêmico, exercícios, planejamento, settings, IA imports |
| 2 | `002_phase2.sql` | Flashcards, reviews, dashboard_items, custom_widgets, help_progress, update_history |
| 3 | `003_phase35.sql` | Soft-delete (`deleted_at`), unidades enriquecidas, campos `*_ai_md`, planos arquiváveis |
| 4 | `004_content_position.sql` | Coluna `contents.position` para reordenação persistente |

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

## Exportação

- JSON completo (`format: atlas-export`), incluindo tabelas da fase 2
- CSV de tabelas allowlisted
- Markdown de anotações por conteúdo
