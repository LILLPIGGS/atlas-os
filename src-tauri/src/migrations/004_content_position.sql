-- Atlas v0.3.5+ — posição persistente dos conteúdos (reordenação)

ALTER TABLE contents ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
