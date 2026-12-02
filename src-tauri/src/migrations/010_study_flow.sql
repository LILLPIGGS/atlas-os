-- 0.5.2.6 Study Flow & Stability
-- Aditiva: só cria tabelas e índices novos. Nenhum dado existente é alterado.

-- Relações explícitas entre materiais (muitos-para-muitos).
-- Complementa as colunas content_id já existentes em exercises / flashcards / mind_maps / study_doubts,
-- que continuam valendo como associação direta (um-para-muitos).
-- anchor_json: trecho da anotação quando a relação é com uma parte específica
--   ex.: {"field":"notes","heading":"Escala de Pauling"}
CREATE TABLE IF NOT EXISTS material_links (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('content','exercise','flashcard','mind_map','doubt')),
  source_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('content','exercise','flashcard','mind_map','doubt')),
  target_id TEXT NOT NULL,
  relation TEXT NOT NULL DEFAULT 'related',
  anchor_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (source_type, source_id, target_type, target_id, relation)
);
CREATE INDEX IF NOT EXISTS idx_material_links_source ON material_links(source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_material_links_target ON material_links(target_type, target_id);

-- Sessões de estudo (exercícios ou flashcards) com respostas idempotentes por item.
CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('exercises','flashcards')),
  content_id TEXT REFERENCES contents(id) ON DELETE SET NULL,
  item_ids_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','ended_early')),
  mastery_before TEXT,
  mastery_after TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_study_sessions_content ON study_sessions(content_id, started_at);

CREATE TABLE IF NOT EXISTS study_session_answers (
  session_id TEXT NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  content_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('correct','wrong')),
  rating TEXT,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (session_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_session_answers_content ON study_session_answers(content_id, outcome, answered_at);
