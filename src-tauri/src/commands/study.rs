//! Fluxo de estudo 0.5.2.6: domínio automático, sessões, relações entre materiais e navegação.
//!
//! **Fonte única das regras de domínio.** Exercícios, flashcards e a interface acadêmica chamam
//! estas funções; nenhuma outra parte do app decide sozinha quando um conteúdo vira "Dominado".
//!
//! Regras (ver `docs/STUDY_FLOW.md`):
//! 1. Qualquer erro registrado (resposta errada / "Errei") deixa o conteúdo relacionado em
//!    **Compreendido** (`understood`) — imediatamente, mesmo que a sessão seja encerrada logo depois.
//! 2. **Dominado** (`mastered`) só é concedido ao **concluir** uma sessão ligada a um conteúdo em que
//!    **todos** os itens foram respondidos e **nenhum** foi errado, e sem erros desse conteúdo
//!    registrados em outro lugar depois do início da sessão (sessões simultâneas).
//! 3. Encerrar antes do fim nunca concede domínio e, sem erros, não remove o que já existia.
//! 4. Pular não é errar; uma sessão em que tudo foi pulado não é concluída com sucesso.
//! 5. Sessão vazia não existe (não é possível iniciar sem itens).
//! 6. Só o conteúdo da atividade é alterado; a alteração manual pelo usuário continua disponível.

use crate::db::{log_activity, new_id, now, with_db, DbState};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use super::exercises::{insert_attempt_from, AttemptInput};
use super::flashcards::{apply_flashcard_review_from, Flashcard};

pub(crate) const UNDERSTOOD: &str = "understood";
pub(crate) const MASTERED: &str = "mastered";

const MATERIAL_TYPES: [&str; 5] = ["content", "exercise", "flashcard", "mind_map", "doubt"];

// ---------------------------------------------------------------------------
// Regras puras
// ---------------------------------------------------------------------------

/// Resultado de uma sessão para fins de domínio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct SessionTally {
    pub total: usize,
    pub correct: usize,
    pub wrong: usize,
}

impl SessionTally {
    pub fn answered(&self) -> usize {
        self.correct + self.wrong
    }
    pub fn skipped(&self) -> usize {
        self.total.saturating_sub(self.answered())
    }
}

/// A sessão concede "Dominado"?
pub(crate) fn session_grants_mastery(tally: SessionTally, ended_early: bool, errors_elsewhere: bool) -> bool {
    !ended_early
        && tally.total > 0
        && tally.wrong == 0
        && tally.correct == tally.total
        && !errors_elsewhere
}

// ---------------------------------------------------------------------------
// Aplicação das regras no banco
// ---------------------------------------------------------------------------

fn content_mastery(conn: &Connection, content_id: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT mastery FROM contents WHERE id = ?1 AND deleted_at IS NULL",
        params![content_id],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn set_mastery(conn: &Connection, content_id: &str, before: &str, after: &str, note: &str) -> Result<(), String> {
    let ts = now();
    conn.execute(
        "UPDATE contents SET mastery = ?1, last_reviewed_at = ?2, updated_at = ?2 WHERE id = ?3",
        params![after, ts, content_id],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO review_logs (id, content_id, mastery_before, mastery_after, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![new_id(), content_id, before, after, note, ts],
    )
    .map_err(|e| e.to_string())?;
    log_activity(
        conn,
        "review",
        &format!("Domínio atualizado automaticamente: {after}"),
        Some("content"),
        Some(content_id),
        None,
    )
}

/// Regra 1: um erro deixa o conteúdo em "Compreendido". Devolve (antes, depois) se mudou.
pub(crate) fn register_error(
    conn: &Connection,
    content_id: &str,
    origin: &str,
) -> Result<Option<(String, String)>, String> {
    let Some(before) = content_mastery(conn, content_id)? else {
        return Ok(None);
    };
    if before == UNDERSTOOD {
        return Ok(None);
    }
    set_mastery(conn, content_id, &before, UNDERSTOOD, &format!("Automático: erro em {origin}"))?;
    Ok(Some((before, UNDERSTOOD.to_string())))
}

fn grant_mastery(conn: &Connection, content_id: &str, origin: &str) -> Result<Option<(String, String)>, String> {
    let Some(before) = content_mastery(conn, content_id)? else {
        return Ok(None);
    };
    if before == MASTERED {
        return Ok(None);
    }
    set_mastery(
        conn,
        content_id,
        &before,
        MASTERED,
        &format!("Automático: sessão de {origin} concluída sem erros"),
    )?;
    Ok(Some((before, MASTERED.to_string())))
}

/// Conteúdo de um cartão: o do próprio cartão ou, se não houver, o do baralho.
pub(crate) fn card_content_id(conn: &Connection, card: &Flashcard) -> Result<Option<String>, String> {
    if let Some(c) = card.content_id.as_ref().filter(|c| !c.is_empty()) {
        return Ok(Some(c.clone()));
    }
    conn.query_row(
        "SELECT content_id FROM flashcard_decks WHERE id = ?1",
        params![card.deck_id],
        |r| r.get::<_, Option<String>>(0),
    )
    .optional()
    .map(|o| o.flatten())
    .map_err(|e| e.to_string())
}

pub(crate) fn exercise_content_id(conn: &Connection, exercise_id: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT content_id FROM exercises WHERE id = ?1",
        params![exercise_id],
        |r| r.get::<_, Option<String>>(0),
    )
    .optional()
    .map(|o| o.flatten())
    .map_err(|e| e.to_string())
}

/// Houve erro deste conteúdo registrado depois de `since`, fora da sessão `exclude`?
///
/// ATL-051: erros feitos dentro de sessões contam só por `study_session_answers`, com o conteúdo da
/// sessão. Tentativas e revisões com `session_id` não são contadas de novo pelo vínculo direto do
/// material (isso bloqueava o domínio de outro conteúdo em sessões simultâneas). O histórico avulso
/// (`session_id` nulo, inclusive registros antigos) continua contando pelo vínculo direto.
fn errors_since(conn: &Connection, content_id: &str, since: &str, exclude: &str) -> Result<bool, String> {
    let n: i64 = conn
        .query_row(
            "SELECT
               (SELECT COUNT(*) FROM study_session_answers
                 WHERE content_id = ?1 AND outcome = 'wrong' AND answered_at > ?2 AND session_id <> ?3)
             + (SELECT COUNT(*) FROM exercise_attempts a JOIN exercises e ON e.id = a.exercise_id
                 WHERE e.content_id = ?1 AND a.is_correct = 0 AND a.created_at > ?2 AND a.session_id IS NULL)
             + (SELECT COUNT(*) FROM flashcard_reviews r JOIN flashcards f ON f.id = r.flashcard_id
                 LEFT JOIN flashcard_decks d ON d.id = f.deck_id
                 WHERE COALESCE(f.content_id, d.content_id) = ?1 AND r.rating = 'again' AND r.created_at > ?2
                   AND r.session_id IS NULL)",
            params![content_id, since, exclude],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    Ok(n > 0)
}

// ---------------------------------------------------------------------------
// Sessões
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudySession {
    pub id: String,
    pub kind: String,
    pub content_id: Option<String>,
    pub item_ids: Vec<String>,
    pub status: String,
    pub mastery_before: Option<String>,
    pub started_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub session_id: String,
    pub kind: String,
    pub content_id: Option<String>,
    pub status: String,
    pub total: usize,
    pub answered: usize,
    pub correct: usize,
    pub wrong: usize,
    pub skipped: usize,
    pub mastery_before: Option<String>,
    pub mastery_after: Option<String>,
    pub granted_mastery: bool,
}

struct SessionRow {
    kind: String,
    content_id: Option<String>,
    item_ids: Vec<String>,
    status: String,
    mastery_before: Option<String>,
    mastery_after: Option<String>,
    started_at: String,
}

fn load_session(conn: &Connection, id: &str) -> Result<SessionRow, String> {
    let row = conn
        .query_row(
            "SELECT kind, content_id, item_ids_json, status, mastery_before, mastery_after, started_at
             FROM study_sessions WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, Option<String>>(5)?,
                    r.get::<_, String>(6)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Sessão não encontrada".to_string())?;
    let item_ids: Vec<String> = serde_json::from_str(&row.2).map_err(|e| e.to_string())?;
    Ok(SessionRow {
        kind: row.0,
        content_id: row.1,
        item_ids,
        status: row.3,
        mastery_before: row.4,
        mastery_after: row.5,
        started_at: row.6,
    })
}

fn tally(conn: &Connection, session_id: &str, total: usize) -> Result<SessionTally, String> {
    let (correct, wrong): (i64, i64) = conn
        .query_row(
            "SELECT COALESCE(SUM(outcome = 'correct'), 0), COALESCE(SUM(outcome = 'wrong'), 0)
             FROM study_session_answers WHERE session_id = ?1",
            params![session_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| e.to_string())?;
    Ok(SessionTally { total, correct: correct as usize, wrong: wrong as usize })
}

fn item_exists(conn: &Connection, kind: &str, id: &str) -> Result<bool, String> {
    let sql = match kind {
        "exercises" => "SELECT 1 FROM exercises WHERE id = ?1 AND deleted_at IS NULL",
        _ => "SELECT 1 FROM flashcards WHERE id = ?1 AND deleted_at IS NULL",
    };
    conn.query_row(sql, params![id], |_| Ok(()))
        .optional()
        .map(|o| o.is_some())
        .map_err(|e| e.to_string())
}

pub(crate) fn start_session(
    conn: &Connection,
    kind: &str,
    content_id: Option<&str>,
    item_ids: &[String],
) -> Result<StudySession, String> {
    if kind != "exercises" && kind != "flashcards" {
        return Err(format!("Tipo de sessão inválido: {kind}"));
    }
    let content_id = content_id.filter(|c| !c.is_empty());
    let mastery_before = match content_id {
        Some(c) => Some(content_mastery(conn, c)?.ok_or_else(|| "Conteúdo não encontrado".to_string())?),
        None => None,
    };
    let eligible = content_id
        .map(|c| related_ids(conn, c, if kind == "exercises" { "exercise" } else { "flashcard" }))
        .transpose()?;
    let mut items: Vec<String> = Vec::new();
    for id in item_ids {
        let exists = if let Some(eligible) = &eligible {
            if !eligible.contains(id) {
                return Err("Um dos itens não está associado ao conteúdo da sessão.".into());
            }
            true
        } else {
            item_exists(conn, kind, id)?
        };
        if exists && !items.contains(id) {
            items.push(id.clone());
        }
    }
    if items.is_empty() {
        return Err("Não há materiais para esta sessão.".into());
    }
    let id = new_id();
    let ts = now();
    conn.execute(
        "INSERT INTO study_sessions (id, kind, content_id, item_ids_json, status, mastery_before, started_at)
         VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?6)",
        params![id, kind, content_id, serde_json::to_string(&items).unwrap(), mastery_before, ts],
    )
    .map_err(|e| e.to_string())?;
    Ok(StudySession {
        id,
        kind: kind.to_string(),
        content_id: content_id.map(str::to_string),
        item_ids: items,
        status: "active".into(),
        mastery_before,
        started_at: ts,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionAnswerInput {
    pub session_id: String,
    pub item_id: String,
    /// Flashcards: again | hard | good | easy
    pub rating: Option<String>,
    /// Exercícios: acerto/erro
    pub is_correct: Option<bool>,
    pub answer_given: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionAnswerResult {
    pub outcome: String,
    /// true quando o item já tinha sido respondido nesta sessão (nada foi registrado de novo).
    pub duplicate: bool,
    pub mastery_after: Option<String>,
}

pub(crate) fn record_answer(conn: &Connection, input: SessionAnswerInput) -> Result<SessionAnswerResult, String> {
    let s = load_session(conn, &input.session_id)?;
    if s.status != "active" {
        return Err("Esta sessão já foi encerrada.".into());
    }
    if !s.item_ids.contains(&input.item_id) {
        return Err("Este item não faz parte da sessão.".into());
    }
    let existing: Option<String> = conn
        .query_row(
            "SELECT outcome FROM study_session_answers WHERE session_id = ?1 AND item_id = ?2",
            params![input.session_id, input.item_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some(outcome) = existing {
        let mastery_after = match &s.content_id {
            Some(c) => content_mastery(conn, c)?,
            None => None,
        };
        return Ok(SessionAnswerResult { outcome, duplicate: true, mastery_after });
    }

    let (wrong, rating, item_content) = if s.kind == "flashcards" {
        let rating = input.rating.clone().ok_or("Avaliação obrigatória para flashcards")?;
        let card = apply_flashcard_review_from(conn, &input.item_id, &rating, Some(&input.session_id))?;
        (rating == "again", Some(rating), card_content_id(conn, &card)?)
    } else {
        let is_correct = input.is_correct.ok_or("Informe se a resposta está correta")?;
        insert_attempt_from(
            conn,
            AttemptInput {
                exercise_id: input.item_id.clone(),
                answer_given: input.answer_given.clone(),
                is_correct: Some(is_correct),
                time_spent_sec: None,
            },
            Some(&input.session_id),
        )?;
        (!is_correct, None, exercise_content_id(conn, &input.item_id)?)
    };
    // O contexto da sessão tem prioridade (material associado a vários conteúdos).
    let content = s.content_id.clone().or(item_content);
    let outcome = if wrong { "wrong" } else { "correct" };
    conn.execute(
        "INSERT INTO study_session_answers (session_id, item_id, content_id, outcome, rating, answered_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![input.session_id, input.item_id, content, outcome, rating, now()],
    )
    .map_err(|e| e.to_string())?;
    if wrong {
        if let Some(c) = &content {
            register_error(conn, c, if s.kind == "flashcards" { "flashcards" } else { "exercícios" })?;
        }
    }
    let mastery_after = match &s.content_id {
        Some(c) => content_mastery(conn, c)?,
        None => None,
    };
    Ok(SessionAnswerResult { outcome: outcome.into(), duplicate: false, mastery_after })
}

pub(crate) fn summarize(conn: &Connection, session_id: &str, granted: bool) -> Result<SessionSummary, String> {
    let s = load_session(conn, session_id)?;
    let t = tally(conn, session_id, s.item_ids.len())?;
    // Sessão já encerrada (releitura após reabrir o app): o "concedeu Dominado" vem do que foi
    // gravado no encerramento — sessão completa, sem erros e conteúdo ficou Dominado.
    let granted = granted
        || (s.status == "completed"
            && s.content_id.is_some()
            && session_grants_mastery(t, false, false)
            && s.mastery_after.as_deref() == Some(MASTERED));
    let mastery_after = match (&s.content_id, s.status.as_str()) {
        (Some(c), "active") => content_mastery(conn, c)?,
        _ => s.mastery_after.clone(),
    };
    Ok(SessionSummary {
        session_id: session_id.to_string(),
        kind: s.kind,
        content_id: s.content_id,
        status: s.status,
        total: t.total,
        answered: t.answered(),
        correct: t.correct,
        wrong: t.wrong,
        skipped: t.skipped(),
        mastery_before: s.mastery_before,
        mastery_after,
        granted_mastery: granted,
    })
}

pub(crate) fn finish_session(conn: &Connection, session_id: &str, ended_early: bool) -> Result<SessionSummary, String> {
    let s = load_session(conn, session_id)?;
    if s.status != "active" {
        // Encerrar duas vezes não reaplica regras.
        return summarize(conn, session_id, false);
    }
    let t = tally(conn, session_id, s.item_ids.len())?;
    let mut granted = false;
    if let Some(c) = &s.content_id {
        let elsewhere = errors_since(conn, c, &s.started_at, session_id)?;
        if session_grants_mastery(t, ended_early, elsewhere) {
            granted = grant_mastery(conn, c, if s.kind == "flashcards" { "flashcards" } else { "exercícios" })?
                .is_some()
                || content_mastery(conn, c)?.as_deref() == Some(MASTERED);
        }
    }
    let after = match &s.content_id {
        Some(c) => content_mastery(conn, c)?,
        None => None,
    };
    conn.execute(
        "UPDATE study_sessions SET status = ?1, mastery_after = ?2, finished_at = ?3 WHERE id = ?4",
        params![if ended_early { "ended_early" } else { "completed" }, after, now(), session_id],
    )
    .map_err(|e| e.to_string())?;
    summarize(conn, session_id, granted)
}

#[tauri::command]
pub fn start_study_session(
    state: State<DbState>,
    kind: String,
    content_id: Option<String>,
    item_ids: Vec<String>,
) -> Result<StudySession, String> {
    with_db(&state, |conn| start_session(conn, &kind, content_id.as_deref(), &item_ids))
}

#[tauri::command]
pub fn record_session_answer(state: State<DbState>, input: SessionAnswerInput) -> Result<SessionAnswerResult, String> {
    with_db(&state, |conn| {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let r = record_answer(&tx, input)?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(r)
    })
}

#[tauri::command]
pub fn finish_study_session(
    state: State<DbState>,
    session_id: String,
    ended_early: bool,
) -> Result<SessionSummary, String> {
    with_db(&state, |conn| {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let r = finish_session(&tx, &session_id, ended_early)?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(r)
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionAnswerRow {
    pub item_id: String,
    pub outcome: String,
    pub rating: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetail {
    pub session: StudySession,
    pub answers: Vec<SessionAnswerRow>,
}

/// Sessão + respostas já dadas — permite retomar após recarregar a página sem abrir outra sessão.
pub(crate) fn session_detail(conn: &Connection, session_id: &str) -> Result<SessionDetail, String> {
    let s = load_session(conn, session_id)?;
    let mut stmt = conn
        .prepare(
            "SELECT item_id, outcome, rating FROM study_session_answers
             WHERE session_id = ?1 ORDER BY answered_at, item_id",
        )
        .map_err(|e| e.to_string())?;
    let answers = stmt
        .query_map(params![session_id], |r| {
            Ok(SessionAnswerRow {
                item_id: r.get(0)?,
                outcome: r.get(1)?,
                rating: r.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(SessionDetail {
        session: StudySession {
            id: session_id.to_string(),
            kind: s.kind,
            content_id: s.content_id,
            item_ids: s.item_ids,
            status: s.status,
            mastery_before: s.mastery_before,
            started_at: s.started_at,
        },
        answers,
    })
}

#[tauri::command]
pub fn get_study_session(state: State<DbState>, session_id: String) -> Result<SessionDetail, String> {
    with_db(&state, |conn| session_detail(conn, &session_id))
}

#[tauri::command]
pub fn get_study_session_summary(state: State<DbState>, session_id: String) -> Result<SessionSummary, String> {
    with_db(&state, |conn| summarize(conn, &session_id, false))
}

// ---------------------------------------------------------------------------
// Relações entre materiais
// ---------------------------------------------------------------------------

fn material_table(kind: &str) -> Option<&'static str> {
    match kind {
        "content" => Some("contents"),
        "exercise" => Some("exercises"),
        "flashcard" => Some("flashcards"),
        "mind_map" => Some("mind_maps"),
        "doubt" => Some("study_doubts"),
        _ => None,
    }
}

pub(crate) fn material_exists(conn: &Connection, kind: &str, id: &str) -> Result<bool, String> {
    let table = material_table(kind).ok_or_else(|| format!("Tipo de material inválido: {kind}"))?;
    conn.query_row(
        &format!("SELECT 1 FROM {table} WHERE id = ?1 AND deleted_at IS NULL"),
        params![id],
        |_| Ok(()),
    )
    .optional()
    .map(|o| o.is_some())
    .map_err(|e| e.to_string())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkInput {
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub relation: Option<String>,
    pub anchor: Option<Value>,
}

/// Cria a relação (idempotente). Devolve o id da relação existente ou nova.
pub(crate) fn link(conn: &Connection, input: &LinkInput) -> Result<String, String> {
    for (t, id) in [(&input.source_type, &input.source_id), (&input.target_type, &input.target_id)] {
        if !MATERIAL_TYPES.contains(&t.as_str()) {
            return Err(format!("Tipo de material inválido: {t}"));
        }
        if !material_exists(conn, t, id)? {
            return Err(format!("Material não encontrado: {t} {id}"));
        }
    }
    if input.source_type == input.target_type && input.source_id == input.target_id {
        return Err("Um material não pode ser relacionado a ele mesmo.".into());
    }
    let relation = input.relation.clone().unwrap_or_else(|| "related".into());
    let anchor = input.anchor.as_ref().map(|a| a.to_string());
    conn.execute(
        "INSERT OR IGNORE INTO material_links (id, source_type, source_id, target_type, target_id, relation, anchor_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![new_id(), input.source_type, input.source_id, input.target_type, input.target_id, relation, anchor, now()],
    )
    .map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT id FROM material_links WHERE source_type = ?1 AND source_id = ?2 AND target_type = ?3 AND target_id = ?4 AND relation = ?5",
        params![input.source_type, input.source_id, input.target_type, input.target_id, relation],
        |r| r.get(0),
    )
    .map_err(|e| e.to_string())
}

/// Remove todas as relações de um material (usado na exclusão definitiva).
pub(crate) fn unlink_all(conn: &Connection, kind: &str, id: &str) -> Result<(), String> {
    conn.execute(
        "DELETE FROM material_links WHERE (source_type = ?1 AND source_id = ?2) OR (target_type = ?1 AND target_id = ?2)",
        params![kind, id],
    )
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Ids de materiais de um tipo ligados a um conteúdo (coluna direta + relações nos dois sentidos).
fn related_ids(conn: &Connection, content_id: &str, kind: &str) -> Result<Vec<String>, String> {
    let table = material_table(kind).unwrap();
    let direct = if kind == "flashcard" {
        // Cartão sem conteúdo próprio herda o do baralho.
        "SELECT f.id FROM flashcards f LEFT JOIN flashcard_decks d ON d.id = f.deck_id
          WHERE COALESCE(f.content_id, d.content_id) = ?1 AND f.deleted_at IS NULL"
            .to_string()
    } else {
        format!("SELECT id FROM {table} WHERE content_id = ?1 AND deleted_at IS NULL")
    };
    let sql = format!(
        "{direct}
         UNION
         SELECT l.target_id FROM material_links l JOIN {table} m ON m.id = l.target_id
          WHERE l.source_type = 'content' AND l.source_id = ?1 AND l.target_type = ?2 AND m.deleted_at IS NULL
         UNION
         SELECT l.source_id FROM material_links l JOIN {table} m ON m.id = l.source_id
          WHERE l.target_type = 'content' AND l.target_id = ?1 AND l.source_type = ?2 AND m.deleted_at IS NULL"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![content_id, kind], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

pub(crate) fn related_materials(conn: &Connection, content_id: &str) -> Result<Value, String> {
    let exercises = related_ids(conn, content_id, "exercise")?;
    let flashcards = related_ids(conn, content_id, "flashcard")?;
    let mind_ids = related_ids(conn, content_id, "mind_map")?;
    let doubts = related_ids(conn, content_id, "doubt")?;
    let mut mind_maps = Vec::new();
    for id in &mind_ids {
        let title: String = conn
            .query_row("SELECT title FROM mind_maps WHERE id = ?1", params![id], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        mind_maps.push(json!({ "id": id, "title": title }));
    }
    Ok(json!({
        "contentId": content_id,
        "exerciseIds": exercises,
        "flashcardIds": flashcards,
        "mindMaps": mind_maps,
        "doubtIds": doubts,
    }))
}

#[tauri::command]
pub fn link_materials(state: State<DbState>, input: LinkInput) -> Result<String, String> {
    with_db(&state, |conn| link(conn, &input))
}

#[tauri::command]
pub fn unlink_material(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM material_links WHERE id = ?1", params![id])
            .map(|_| ())
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn list_related_materials(state: State<DbState>, content_id: String) -> Result<Value, String> {
    with_db(&state, |conn| related_materials(conn, &content_id))
}

// ---------------------------------------------------------------------------
// Navegação entre conteúdos da mesma unidade
// ---------------------------------------------------------------------------

/// Anterior e próximo na **ordem acadêmica cadastrada** (`position`, depois data de criação).
/// O id só desempata registros idênticos, para a ordem ser estável.
pub(crate) fn content_neighbors(conn: &Connection, content_id: &str) -> Result<Value, String> {
    let (subject_id, unit_id): (String, Option<String>) = conn
        .query_row(
            "SELECT subject_id, unit_id FROM contents WHERE id = ?1 AND deleted_at IS NULL",
            params![content_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Conteúdo não encontrado".to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title FROM contents
              WHERE deleted_at IS NULL AND subject_id = ?1
                AND ((?2 IS NULL AND unit_id IS NULL) OR unit_id = ?2)
              ORDER BY position ASC, created_at ASC, id ASC",
        )
        .map_err(|e| e.to_string())?;
    let list = stmt
        .query_map(params![subject_id, unit_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let idx = list.iter().position(|(id, _)| id == content_id).unwrap_or(0);
    let item = |i: Option<usize>| -> Value {
        match i.and_then(|i| list.get(i)) {
            Some((id, title)) => json!({ "id": id, "title": title }),
            None => Value::Null,
        }
    };
    Ok(json!({
        "subjectId": subject_id,
        "unitId": unit_id,
        "index": idx,
        "total": list.len(),
        "previous": item(idx.checked_sub(1)),
        "next": item(Some(idx + 1)),
    }))
}

#[tauri::command]
pub fn get_content_neighbors(state: State<DbState>, content_id: String) -> Result<Value, String> {
    with_db(&state, |conn| content_neighbors(conn, &content_id))
}

// ---------------------------------------------------------------------------
// Desempenho por conteúdo (0.6.0 — exercícios com vários conteúdos)
// ---------------------------------------------------------------------------

/// Pares (exercício, conteúdo) que o exercício aborda: o conteúdo principal (`exercises.content_id`)
/// e os vínculos em `material_links` nos dois sentidos. `UNION` remove pares repetidos, então uma
/// tentativa conta **uma vez** para cada conteúdo do exercício — nunca duas vezes para o mesmo.
pub(crate) const EXERCISE_COVERAGE_SQL: &str = "
    SELECT e.id AS exercise_id, e.content_id AS content_id
      FROM exercises e WHERE e.content_id IS NOT NULL AND e.deleted_at IS NULL
    UNION
    SELECT l.target_id, l.source_id FROM material_links l JOIN exercises e ON e.id = l.target_id
     WHERE l.source_type = 'content' AND l.target_type = 'exercise' AND e.deleted_at IS NULL
    UNION
    SELECT l.source_id, l.target_id FROM material_links l JOIN exercises e ON e.id = l.source_id
     WHERE l.source_type = 'exercise' AND l.target_type = 'content' AND e.deleted_at IS NULL";

/// Todos os conteúdos de um exercício (principal primeiro).
pub(crate) fn exercise_content_ids(conn: &Connection, exercise_id: &str) -> Result<Vec<String>, String> {
    let sql = format!(
        "SELECT cov.content_id FROM ({EXERCISE_COVERAGE_SQL}) cov
           JOIN contents c ON c.id = cov.content_id AND c.deleted_at IS NULL
           JOIN exercises e ON e.id = cov.exercise_id
          WHERE cov.exercise_id = ?1
          ORDER BY (cov.content_id = e.content_id) DESC, c.position, c.title"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![exercise_id], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContentPerformance {
    pub content_id: String,
    pub title: String,
    pub subject_name: String,
    pub mastery: String,
    /// Exercícios que abordam o conteúdo (principal ou vinculado).
    pub exercises: i64,
    pub attempts: i64,
    pub correct: i64,
    pub wrong: i64,
    pub last_attempt_at: Option<String>,
    /// Última tentativa errada ou conteúdo marcado "Precisa revisar".
    pub needs_review: bool,
}

/// Desempenho por conteúdo, contando exercícios com vários conteúdos em cada um deles uma única vez.
/// `days`: só tentativas dos últimos N dias (CDX-017/CUR-004 — segue o período da tela Estatísticas);
/// `None` ou ≤ 0 = todo o histórico. A coluna de exercícios não depende do período.
pub(crate) fn content_performance(
    conn: &Connection,
    subject_id: Option<&str>,
    days: Option<i64>,
) -> Result<Vec<ContentPerformance>, String> {
    let sql = format!(
        "WITH cov AS ({EXERCISE_COVERAGE_SQL}),
              att AS (
                SELECT cov.content_id, a.id, a.is_correct, a.created_at
                  FROM exercise_attempts a JOIN cov ON cov.exercise_id = a.exercise_id
                 WHERE ?2 IS NULL OR ?2 <= 0
                    OR datetime(a.created_at) >= datetime('now', printf('-%d days', ?2))
              )
         SELECT c.id, c.title, s.name, c.mastery,
                (SELECT COUNT(*) FROM cov WHERE cov.content_id = c.id),
                (SELECT COUNT(*) FROM att WHERE att.content_id = c.id),
                (SELECT COUNT(*) FROM att WHERE att.content_id = c.id AND att.is_correct = 1),
                (SELECT COUNT(*) FROM att WHERE att.content_id = c.id AND att.is_correct = 0),
                (SELECT MAX(created_at) FROM att WHERE att.content_id = c.id),
                (SELECT att.is_correct FROM att WHERE att.content_id = c.id
                  ORDER BY att.created_at DESC, att.id DESC LIMIT 1)
           FROM contents c JOIN subjects s ON s.id = c.subject_id
          WHERE c.deleted_at IS NULL AND (?1 IS NULL OR c.subject_id = ?1)
          ORDER BY s.name, c.position, c.title"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![subject_id, days], |r| {
            let mastery: String = r.get(3)?;
            let last_correct: Option<i64> = r.get(9)?;
            Ok(ContentPerformance {
                content_id: r.get(0)?,
                title: r.get(1)?,
                subject_name: r.get(2)?,
                needs_review: last_correct == Some(0) || mastery == "needs_review",
                mastery,
                exercises: r.get(4)?,
                attempts: r.get(5)?,
                correct: r.get(6)?,
                wrong: r.get(7)?,
                last_attempt_at: r.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn get_content_performance(
    state: State<DbState>,
    subject_id: Option<String>,
    days: Option<i64>,
) -> Result<Vec<ContentPerformance>, String> {
    with_db(&state, |conn| content_performance(conn, subject_id.as_deref(), days))
}

#[tauri::command]
pub fn list_exercise_contents(state: State<DbState>, exercise_id: String) -> Result<Vec<String>, String> {
    with_db(&state, |conn| exercise_content_ids(conn, &exercise_id))
}

#[cfg(test)]
#[path = "study_tests.rs"]
mod tests;
