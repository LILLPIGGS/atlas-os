-- 0.5.2.6 — ATL-051
-- Aditiva: só acrescenta colunas anuláveis. Nenhum dado existente é alterado.
--
-- Tentativas e revisões feitas dentro de uma sessão de estudo guardam a sessão de origem.
-- O erro de uma sessão já é contado em study_session_answers com o conteúdo da sessão; sem esta
-- marca, a mesma tentativa era contada de novo pelo vínculo direto do material e bloqueava o
-- domínio de outro conteúdo numa sessão simultânea. Registros antigos ficam com NULL e continuam
-- sendo tratados como histórico avulso (comportamento anterior, conservador).
ALTER TABLE exercise_attempts ADD COLUMN session_id TEXT;
ALTER TABLE flashcard_reviews ADD COLUMN session_id TEXT;
