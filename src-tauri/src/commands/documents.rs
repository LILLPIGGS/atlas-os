use crate::db::{new_id, now, with_db, DbState};
use rusqlite::params;
use serde_json::{json, Value};
use tauri::State;

#[tauri::command]
pub fn upsert_document_page(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let library_item_id = input
            .get("libraryItemId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "libraryItemId obrigatório".to_string())?;
        let page_number = input
            .get("pageNumber")
            .and_then(|v| v.as_i64())
            .ok_or_else(|| "pageNumber obrigatório".to_string())? as i64;
        let text = input
            .get("textContent")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        // ATL-001: o conteúdo acadêmico é gravado integralmente (sem redação/truncamento).
        let method = input
            .get("extractionMethod")
            .and_then(|v| v.as_str())
            .unwrap_or("native");
        let ts = now();
        let id = new_id();
        conn.execute(
            "INSERT INTO document_pages (id, library_item_id, page_number, text_content, char_count, extraction_method, processed_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)
             ON CONFLICT(library_item_id, page_number) DO UPDATE SET
               text_content=excluded.text_content,
               char_count=excluded.char_count,
               extraction_method=excluded.extraction_method,
               processed_at=excluded.processed_at",
            params![
                id,
                library_item_id,
                page_number,
                text,
                text.chars().count() as i64,
                method,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({ "ok": true, "pageNumber": page_number }))
    })
}

#[tauri::command]
pub fn replace_document_segments(state: State<DbState>, input: Value) -> Result<(), String> {
    with_db(&state, |outer| {
        // ATL-007: substituição atômica — ou troca tudo, ou mantém o índice anterior.
        let tx = outer.unchecked_transaction().map_err(|e| e.to_string())?;
        let conn: &rusqlite::Connection = &tx;
        let library_item_id = input
            .get("libraryItemId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "libraryItemId obrigatório".to_string())?;
        conn.execute(
            "DELETE FROM document_segments WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        let segs = input
            .get("segments")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let ts = now();
        let subject_id = input.get("subjectId").and_then(|v| v.as_str());
        let unit_id = input.get("unitId").and_then(|v| v.as_str());
        let content_id = input.get("contentId").and_then(|v| v.as_str());
        for (i, seg) in segs.iter().enumerate() {
            let page = seg.get("pageNumber").and_then(|v| v.as_i64()).unwrap_or(1);
            let content = seg.get("content").and_then(|v| v.as_str()).unwrap_or("");
            if content.trim().is_empty() {
                continue;
            }
            let safe = content;
            conn.execute(
                "INSERT INTO document_segments (id, library_item_id, page_number, position, content, subject_id, unit_id, content_id, created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![
                    new_id(),
                    library_item_id,
                    page,
                    i as i64,
                    safe,
                    subject_id,
                    unit_id,
                    content_id,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn upsert_document_job(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let library_item_id = input
            .get("libraryItemId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "libraryItemId obrigatório".to_string())?;
        let status = input
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("pending");
        let progress = input.get("progress").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let message = input.get("message").and_then(|v| v.as_str());
        let pages_total = input.get("pagesTotal").and_then(|v| v.as_i64()).unwrap_or(0);
        let pages_done = input.get("pagesDone").and_then(|v| v.as_i64()).unwrap_or(0);
        let ts = now();

        let existing: Option<String> = conn
            .query_row(
                "SELECT id FROM document_process_jobs WHERE library_item_id = ?1 ORDER BY updated_at DESC LIMIT 1",
                params![library_item_id],
                |r| r.get(0),
            )
            .ok();

        let id = if let Some(eid) = existing {
            conn.execute(
                "UPDATE document_process_jobs SET status=?2, progress=?3, message=?4, pages_total=?5, pages_done=?6, updated_at=?7 WHERE id=?1",
                params![eid, status, progress, message, pages_total, pages_done, ts],
            )
            .map_err(|e| e.to_string())?;
            eid
        } else {
            let nid = new_id();
            conn.execute(
                "INSERT INTO document_process_jobs (id, library_item_id, status, progress, message, pages_total, pages_done, created_at, updated_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![nid, library_item_id, status, progress, message, pages_total, pages_done, ts, ts],
            )
            .map_err(|e| e.to_string())?;
            nid
        };
        Ok(json!({ "id": id, "status": status, "progress": progress }))
    })
}

#[tauri::command]
pub fn get_document_job(state: State<DbState>, library_item_id: String) -> Result<Value, String> {
    with_db(&state, |conn| {
        let row = conn.query_row(
            "SELECT id, library_item_id, status, progress, message, pages_total, pages_done, created_at, updated_at
             FROM document_process_jobs WHERE library_item_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![library_item_id],
            |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "libraryItemId": r.get::<_, String>(1)?,
                    "status": r.get::<_, String>(2)?,
                    "progress": r.get::<_, f64>(3)?,
                    "message": r.get::<_, Option<String>>(4)?,
                    "pagesTotal": r.get::<_, i64>(5)?,
                    "pagesDone": r.get::<_, i64>(6)?,
                    "createdAt": r.get::<_, String>(7)?,
                    "updatedAt": r.get::<_, String>(8)?,
                }))
            },
        );
        match row {
            Ok(v) => Ok(v),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(Value::Null),
            Err(e) => Err(e.to_string()),
        }
    })
}

#[tauri::command]
pub fn clear_document_index(state: State<DbState>, library_item_id: String) -> Result<(), String> {
    with_db(&state, |outer| {
        let tx = outer.unchecked_transaction().map_err(|e| e.to_string())?;
        let conn: &rusqlite::Connection = &tx;
        conn.execute(
            "DELETE FROM document_segments WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM document_pages WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM document_process_jobs WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM knowledge_vectors WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn search_document_segments(
    state: State<DbState>,
    query: String,
    subject_id: Option<String>,
    limit: Option<i64>,
) -> Result<Value, String> {
    let lim = limit.unwrap_or(8).clamp(1, 40);
    let tokens: Vec<String> = query
        .split_whitespace()
        .filter(|t| t.len() > 2)
        .take(5)
        .map(|t| format!("%{}%", t.to_lowercase()))
        .collect();
    if tokens.is_empty() {
        return Ok(Value::Array(vec![]));
    }
    // Até 5 termos OR parametrizados
    let t0 = tokens.first().cloned().unwrap_or_default();
    let t1 = tokens.get(1).cloned().unwrap_or_else(|| t0.clone());
    let t2 = tokens.get(2).cloned().unwrap_or_else(|| t0.clone());
    let t3 = tokens.get(3).cloned().unwrap_or_else(|| t0.clone());
    let t4 = tokens.get(4).cloned().unwrap_or_else(|| t0.clone());
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT s.id, s.library_item_id, s.page_number, s.content, s.subject_id,
                        COALESCE(l.title, 'Documento')
                 FROM document_segments s
                 LEFT JOIN library_items l ON l.id = s.library_item_id
                 WHERE (l.deleted_at IS NULL)
                   AND (
                     lower(s.content) LIKE ?1 OR lower(s.content) LIKE ?2 OR lower(s.content) LIKE ?3
                     OR lower(s.content) LIKE ?4 OR lower(s.content) LIKE ?5
                   )
                   AND (?6 IS NULL OR s.subject_id = ?6)
                 ORDER BY s.page_number ASC
                 LIMIT ?7",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query(params![t0, t1, t2, t3, t4, subject_id, lim])
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            out.push(json!({
                "id": row.get::<_, String>(0).map_err(|e| e.to_string())?,
                "libraryItemId": row.get::<_, String>(1).map_err(|e| e.to_string())?,
                "pageNumber": row.get::<_, i64>(2).map_err(|e| e.to_string())?,
                "content": row.get::<_, String>(3).map_err(|e| e.to_string())?,
                "subjectId": row.get::<_, Option<String>>(4).ok().flatten(),
                "documentTitle": row.get::<_, String>(5).map_err(|e| e.to_string())?,
            }));
        }
        Ok(Value::Array(out))
    })
}

#[tauri::command]
pub fn list_document_status(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT l.id, l.title,
                        (SELECT status FROM document_process_jobs j WHERE j.library_item_id = l.id ORDER BY updated_at DESC LIMIT 1),
                        (SELECT progress FROM document_process_jobs j WHERE j.library_item_id = l.id ORDER BY updated_at DESC LIMIT 1),
                        (SELECT COUNT(*) FROM document_pages p WHERE p.library_item_id = l.id)
                 FROM library_items l
                 WHERE l.deleted_at IS NULL
                 ORDER BY l.updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            out.push(json!({
                "libraryItemId": row.get::<_, String>(0).map_err(|e| e.to_string())?,
                "title": row.get::<_, String>(1).map_err(|e| e.to_string())?,
                "status": row.get::<_, Option<String>>(2).ok().flatten().unwrap_or_else(|| "unprocessed".into()),
                "progress": row.get::<_, Option<f64>>(3).ok().flatten().unwrap_or(0.0),
                "pagesIndexed": row.get::<_, i64>(4).map_err(|e| e.to_string())?,
            }));
        }
        Ok(Value::Array(out))
    })
}
