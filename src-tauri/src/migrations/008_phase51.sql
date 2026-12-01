-- Atlas 0.5.1 — Document Intelligence (índice textual local)

CREATE TABLE IF NOT EXISTS document_process_jobs (
  id TEXT PRIMARY KEY,
  library_item_id TEXT NOT NULL,
  status TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  message TEXT,
  pages_total INTEGER NOT NULL DEFAULT 0,
  pages_done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (library_item_id) REFERENCES library_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_doc_jobs_item ON document_process_jobs(library_item_id, updated_at);

CREATE TABLE IF NOT EXISTS document_pages (
  id TEXT PRIMARY KEY,
  library_item_id TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  text_content TEXT,
  char_count INTEGER NOT NULL DEFAULT 0,
  extraction_method TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  UNIQUE(library_item_id, page_number),
  FOREIGN KEY (library_item_id) REFERENCES library_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_doc_pages_item ON document_pages(library_item_id, page_number);

CREATE TABLE IF NOT EXISTS document_segments (
  id TEXT PRIMARY KEY,
  library_item_id TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  position INTEGER NOT NULL,
  content TEXT NOT NULL,
  subject_id TEXT,
  unit_id TEXT,
  content_id TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (library_item_id) REFERENCES library_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_doc_segments_item ON document_segments(library_item_id, page_number);
CREATE INDEX IF NOT EXISTS idx_doc_segments_content ON document_segments(content);
