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

## Tabelas principais

- `courses`, `semesters`, `subjects`, `units`, `contents`
- `content_links` (rede de conhecimentos — estrutura pronta)
- `assessments`
- `exercises`, `exercise_attempts`
- `tasks`, `study_plans`, `study_plan_items`, `goals`
- `activity_log`, `review_logs`
- `settings`, `dashboard_widgets`, `ai_imports`

## Integridade

- `FOREIGN KEY` ativas
- Exclusões em cascata nos vínculos principais (curso → disciplinas → conteúdos)

## Exportação

- JSON completo (`format: atlas-export`)
- CSV de tabelas allowlisted
- Markdown de anotações por conteúdo
