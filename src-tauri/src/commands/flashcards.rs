use crate::db::{new_id, now, with_db, DbState};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlashcardDeck {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub card_count: Option<i64>,
    pub due_count: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flashcard {
    pub id: String,
    pub deck_id: String,
    pub front_md: String,
    pub back_md: String,
    pub extra_md: Option<String>,
    pub tags: Option<String>,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub ease_factor: f64,
    pub interval_days: f64,
    pub repetitions: i64,
    pub lapses: i64,
    pub due_at: Option<String>,
    pub last_reviewed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckInput {
    pub name: String,
    pub description: Option<String>,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardInput {
    pub deck_id: String,
    pub front_md: String,
    pub back_md: String,
    pub extra_md: Option<String>,
    pub tags: Option<String>,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
}

fn map_card(row: &rusqlite::Row<'_>) -> rusqlite::Result<Flashcard> {
    Ok(Flashcard {
        id: row.get(0)?,
        deck_id: row.get(1)?,
        front_md: row.get(2)?,
        back_md: row.get(3)?,
        extra_md: row.get(4)?,
        tags: row.get(5)?,
        subject_id: row.get(6)?,
        content_id: row.get(7)?,
        ease_factor: row.get(8)?,
        interval_days: row.get(9)?,
        repetitions: row.get(10)?,
        lapses: row.get(11)?,
        due_at: row.get(12)?,
        last_reviewed_at: row.get(13)?,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
    })
}

fn sm2(ease: f64, interval: f64, reps: i64, lapses: i64, rating: &str) -> (f64, f64, i64, i64, String) {
    let q = match rating {
        "again" => 0,
        "hard" => 3,
        "good" => 4,
        "easy" => 5,
        _ => 4,
    };
    let mut ease_factor = ease;
    let mut interval_days = interval;
    let mut repetitions = reps;
    let mut lapse_count = lapses;

    if q < 3 {
        repetitions = 0;
        lapse_count += 1;
        interval_days = 1.0;
        ease_factor = (ease_factor - 0.2).max(1.3);
    } else {
        if repetitions == 0 {
            interval_days = match rating {
                "easy" => 4.0,
                "hard" => 1.0,
                _ => 1.0,
            };
        } else if repetitions == 1 {
            interval_days = match rating {
                "easy" => 7.0,
                "hard" => 3.0,
                _ => 6.0,
            };
        } else {
            let hard_mod = match rating {
                "hard" => 0.85,
                "easy" => 1.3,
                _ => 1.0,
            };
            interval_days = (interval_days * ease_factor * hard_mod).round().max(1.0);
        }
        repetitions += 1;
        let delta = 0.1 - (5 - q) as f64 * (0.08 + (5 - q) as f64 * 0.02);
        ease_factor = (ease_factor + delta).max(1.3);
    }

    let due = chrono::Utc::now() + chrono::Duration::days(interval_days.round() as i64);
    (
        (ease_factor * 100.0).round() / 100.0,
        interval_days,
        repetitions,
        lapse_count,
        due.to_rfc3339(),
    )
}

#[tauri::command]
pub fn list_flashcard_decks(state: State<DbState>) -> Result<Vec<FlashcardDeck>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT d.id, d.name, d.description, d.subject_id, d.content_id, d.created_at, d.updated_at,
                        (SELECT COUNT(*) FROM flashcards f WHERE f.deck_id = d.id),
                        (SELECT COUNT(*) FROM flashcards f WHERE f.deck_id = d.id AND (f.due_at IS NULL OR datetime(f.due_at) <= datetime('now')))
                 FROM flashcard_decks d ORDER BY d.updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(FlashcardDeck {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    subject_id: r.get(3)?,
                    content_id: r.get(4)?,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                    card_count: r.get(7)?,
                    due_count: r.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_flashcard_deck(state: State<DbState>, input: DeckInput) -> Result<FlashcardDeck, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO flashcard_decks (id, name, description, subject_id, content_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, input.name, input.description, input.subject_id, input.content_id, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(FlashcardDeck {
            id,
            name: input.name,
            description: input.description,
            subject_id: input.subject_id,
            content_id: input.content_id,
            created_at: ts.clone(),
            updated_at: ts,
            card_count: Some(0),
            due_count: Some(0),
        })
    })
}

#[tauri::command]
pub fn delete_flashcard_deck(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM flashcard_decks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_flashcards(state: State<DbState>, deck_id: Option<String>) -> Result<Vec<Flashcard>, String> {
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE 1=1",
        );
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(did) = deck_id {
            sql.push_str(" AND deck_id = ?");
            values.push(Box::new(did));
        }
        sql.push_str(" ORDER BY updated_at DESC");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_card)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_flashcard(state: State<DbState>, input: CardInput) -> Result<Flashcard, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO flashcards (id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
             ease_factor, interval_days, repetitions, lapses, due_at, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 2.5, 0, 0, 0, ?9, ?10, ?11)",
            params![
                id,
                input.deck_id,
                input.front_md,
                input.back_md,
                input.extra_md,
                input.tags,
                input.subject_id,
                input.content_id,
                ts,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE flashcard_decks SET updated_at = ?1 WHERE id = ?2",
            params![ts, input.deck_id],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE id = ?1",
            params![id],
            map_card,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_flashcard(state: State<DbState>, id: String, input: CardInput) -> Result<Flashcard, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE flashcards SET deck_id = ?1, front_md = ?2, back_md = ?3, extra_md = ?4, tags = ?5,
             subject_id = ?6, content_id = ?7, updated_at = ?8 WHERE id = ?9",
            params![
                input.deck_id,
                input.front_md,
                input.back_md,
                input.extra_md,
                input.tags,
                input.subject_id,
                input.content_id,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE id = ?1",
            params![id],
            map_card,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_flashcard(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM flashcards WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        super::study::unlink_all(conn, "flashcard", &id)?;
        Ok(())
    })
}

#[tauri::command]
pub fn duplicate_flashcard(state: State<DbState>, id: String) -> Result<Flashcard, String> {
    with_db(&state, |conn| {
        let card = conn
            .query_row(
                "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                        ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
                 FROM flashcards WHERE id = ?1",
                params![id],
                map_card,
            )
            .map_err(|e| e.to_string())?;
        let new_id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO flashcards (id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
             ease_factor, interval_days, repetitions, lapses, due_at, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 2.5, 0, 0, 0, ?9, ?10, ?11)",
            params![
                new_id,
                card.deck_id,
                card.front_md,
                card.back_md,
                card.extra_md,
                card.tags,
                card.subject_id,
                card.content_id,
                ts,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE id = ?1",
            params![new_id],
            map_card,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn get_due_flashcards(
    state: State<DbState>,
    deck_id: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<Flashcard>, String> {
    let lim = limit.unwrap_or(50).clamp(1, 200);
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE (due_at IS NULL OR datetime(due_at) <= datetime('now'))",
        );
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(did) = deck_id {
            sql.push_str(" AND deck_id = ?");
            values.push(Box::new(did));
        }
        sql.push_str(" ORDER BY CASE WHEN due_at IS NULL THEN 0 ELSE 1 END, due_at ASC LIMIT ?");
        values.push(Box::new(lim));
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_card)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn review_flashcard(
    state: State<DbState>,
    id: String,
    rating: String,
) -> Result<Flashcard, String> {
    with_db(&state, |conn| {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let card = apply_flashcard_review(&tx, &id, &rating)?;
        // 0.5.2.6: "Errei" fora de uma sessão também é um erro registrado no conteúdo do cartão.
        if rating == "again" {
            if let Some(cid) = super::study::card_content_id(&tx, &card)? {
                super::study::register_error(&tx, &cid, "flashcard")?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(card)
    })
}

/// Avaliação SM-2 de um cartão (usada pela revisão avulsa e pelas sessões de estudo).
pub(crate) fn apply_flashcard_review(
    conn: &rusqlite::Connection,
    id: &str,
    rating: &str,
) -> Result<Flashcard, String> {
    apply_flashcard_review_from(conn, id, rating, None)
}

/// ATL-051: `session_id` marca a revisão feita dentro de uma sessão de estudo.
pub(crate) fn apply_flashcard_review_from(
    conn: &rusqlite::Connection,
    id: &str,
    rating: &str,
    session_id: Option<&str>,
) -> Result<Flashcard, String> {
    if !matches!(rating, "again" | "hard" | "good" | "easy") {
        return Err(format!("Avaliação inválida: {rating}"));
    }
    {
        let card = conn
            .query_row(
                "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                        ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
                 FROM flashcards WHERE id = ?1",
                params![id],
                map_card,
            )
            .optional()
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "Cartão não encontrado".to_string())?;

        let (ease, interval, reps, lapses, due_at) = sm2(
            card.ease_factor,
            card.interval_days,
            card.repetitions,
            card.lapses,
            rating,
        );
        let ts = now();
        conn.execute(
            "UPDATE flashcards SET ease_factor = ?1, interval_days = ?2, repetitions = ?3, lapses = ?4,
             due_at = ?5, last_reviewed_at = ?6, updated_at = ?7 WHERE id = ?8",
            params![ease, interval, reps, lapses, due_at, ts, ts, id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO flashcard_reviews (id, flashcard_id, rating, ease_before, ease_after, interval_before, interval_after, created_at, session_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                new_id(),
                id,
                rating,
                card.ease_factor,
                ease,
                card.interval_days,
                interval,
                ts,
                session_id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                    ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at
             FROM flashcards WHERE id = ?1",
            params![id],
            map_card,
        )
        .map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn import_flashcards_bulk(
    state: State<DbState>,
    deck_id: String,
    cards: Vec<CardInput>,
) -> Result<i64, String> {
    with_db(&state, |conn| {
        let ts = now();
        let mut count = 0i64;
        for c in cards {
            conn.execute(
                "INSERT INTO flashcards (id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                 ease_factor, interval_days, repetitions, lapses, due_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 2.5, 0, 0, 0, ?9, ?10, ?11)",
                params![
                    new_id(),
                    deck_id,
                    c.front_md,
                    c.back_md,
                    c.extra_md,
                    c.tags,
                    c.subject_id,
                    c.content_id,
                    ts,
                    ts,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
            count += 1;
        }
        conn.execute(
            "UPDATE flashcard_decks SET updated_at = ?1 WHERE id = ?2",
            params![ts, deck_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(count)
    })
}
