-- Atlas 0.4.5 — gráficos salvos
CREATE TABLE IF NOT EXISTS saved_graphs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'functions',
  payload_json TEXT NOT NULL,
  subject_id TEXT,
  unit_id TEXT,
  content_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_saved_graphs_updated ON saved_graphs(updated_at);
