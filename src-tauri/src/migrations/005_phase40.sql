-- Atlas 0.4.0 — Active Learning

ALTER TABLE contents ADD COLUMN started_at TEXT;

CREATE TABLE IF NOT EXISTS study_doubts (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  subject_id TEXT,
  unit_id TEXT,
  content_id TEXT,
  section TEXT NOT NULL DEFAULT 'notes',
  selected_text TEXT NOT NULL,
  question TEXT,
  explanation TEXT,
  priority INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'pending',
  anchor_json TEXT,
  highlight_id TEXT,
  resolved_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_study_doubts_content ON study_doubts(content_id);
CREATE INDEX IF NOT EXISTS idx_study_doubts_status ON study_doubts(status);

CREATE TABLE IF NOT EXISTS error_entries (
  id TEXT PRIMARY KEY,
  exercise_id TEXT,
  attempt_id TEXT,
  subject_id TEXT,
  content_id TEXT,
  question_md TEXT,
  my_answer_md TEXT,
  correct_answer_md TEXT,
  solution_md TEXT,
  reason TEXT,
  custom_reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  recurrence INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS library_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'pdf',
  path TEXT,
  url TEXT,
  course_id TEXT,
  subject_id TEXT,
  unit_id TEXT,
  content_id TEXT,
  category TEXT,
  notes TEXT,
  last_page INTEGER,
  last_opened_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS library_annotations (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  page INTEGER,
  kind TEXT NOT NULL DEFAULT 'highlight',
  text TEXT,
  note TEXT,
  rect_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mind_maps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject_id TEXT,
  content_id TEXT,
  graph_json TEXT NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS simulado_runs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  config_json TEXT,
  result_json TEXT,
  score REAL,
  total INTEGER,
  correct INTEGER,
  duration_sec INTEGER,
  finished_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS grade_entries (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  semester_id TEXT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'exam',
  weight REAL NOT NULL DEFAULT 1,
  max_score REAL NOT NULL DEFAULT 10,
  score REAL,
  notes TEXT,
  date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
