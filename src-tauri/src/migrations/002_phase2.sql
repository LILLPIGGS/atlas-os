-- Atlas schema v2 — flashcards, widgets 2.0, help, updates

CREATE TABLE IF NOT EXISTS flashcard_decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  content_id TEXT REFERENCES contents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE,
  front_md TEXT NOT NULL,
  back_md TEXT NOT NULL,
  extra_md TEXT,
  tags TEXT,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  content_id TEXT REFERENCES contents(id) ON DELETE SET NULL,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days REAL NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  due_at TEXT,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS flashcard_reviews (
  id TEXT PRIMARY KEY,
  flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  rating TEXT NOT NULL,
  ease_before REAL,
  ease_after REAL,
  interval_before REAL,
  interval_after REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_widgets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  color TEXT,
  size TEXT NOT NULL DEFAULT 'md',
  content_type TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dashboard_items (
  id TEXT PRIMARY KEY,
  widget_type TEXT NOT NULL,
  custom_widget_id TEXT REFERENCES custom_widgets(id) ON DELETE CASCADE,
  title_override TEXT,
  size TEXT NOT NULL DEFAULT 'md',
  position INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  hidden INTEGER NOT NULL DEFAULT 0,
  config_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS help_progress (
  tutorial_id TEXT PRIMARY KEY,
  completed INTEGER NOT NULL DEFAULT 0,
  current_step INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS update_history (
  id TEXT PRIMARY KEY,
  from_version TEXT,
  to_version TEXT,
  notes TEXT,
  status TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  installed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_due ON flashcards(due_at);
CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_card ON flashcard_reviews(flashcard_id);
CREATE INDEX IF NOT EXISTS idx_dashboard_items_pos ON dashboard_items(position);
