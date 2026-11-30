-- Atlas v0.3.5 — lixeira, unidades enriquecidas, origem IA

ALTER TABLE units ADD COLUMN description TEXT;
ALTER TABLE units ADD COLUMN objectives_md TEXT;
ALTER TABLE units ADD COLUMN deleted_at TEXT;

ALTER TABLE contents ADD COLUMN notes_ai_md TEXT;
ALTER TABLE contents ADD COLUMN summary_ai_md TEXT;
ALTER TABLE contents ADD COLUMN formulas_ai_md TEXT;
ALTER TABLE contents ADD COLUMN examples_ai_md TEXT;
ALTER TABLE contents ADD COLUMN deleted_at TEXT;

ALTER TABLE exercises ADD COLUMN deleted_at TEXT;
ALTER TABLE flashcards ADD COLUMN deleted_at TEXT;
ALTER TABLE flashcard_decks ADD COLUMN deleted_at TEXT;
ALTER TABLE study_plans ADD COLUMN deleted_at TEXT;
ALTER TABLE study_plans ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
