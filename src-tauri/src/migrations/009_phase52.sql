-- Atlas 0.5.2 — Knowledge Engine (vetores locais) + título personalizado de conversas

ALTER TABLE ai_conversations ADD COLUMN title_locked INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS knowledge_vectors (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  library_item_id TEXT,
  content_id TEXT,
  subject_id TEXT,
  page_number INTEGER,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  embedding_json TEXT NOT NULL,
  embedding_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_kv_source ON knowledge_vectors(source_type, library_item_id, content_id);
CREATE INDEX IF NOT EXISTS idx_kv_subject ON knowledge_vectors(subject_id);
