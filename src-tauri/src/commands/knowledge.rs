use crate::db::{new_id, now, with_db, DbState};
use rusqlite::params;
use serde_json::{json, Value};
use tauri::State;

#[tauri::command]
pub fn replace_knowledge_vectors(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |outer| {
        // ATL-007: substituição atômica do índice vetorial.
        let tx = outer.unchecked_transaction().map_err(|e| e.to_string())?;
        let conn: &rusqlite::Connection = &tx;
        let source_type_filter = input.get("sourceType").and_then(|v| v.as_str());
        let library_item_id = input.get("libraryItemId").and_then(|v| v.as_str());
        let content_id = input.get("contentId").and_then(|v| v.as_str());

        if source_type_filter == Some("document") {
            if let Some(lid) = library_item_id {
                conn.execute(
                    "DELETE FROM knowledge_vectors WHERE source_type = 'document' AND library_item_id = ?1",
                    params![lid],
                )
                .map_err(|e| e.to_string())?;
            }
        } else if source_type_filter == Some("content") || content_id.is_some() {
            if let Some(cid) = content_id {
                conn.execute(
                    "DELETE FROM knowledge_vectors WHERE content_id = ?1 AND source_type IN ('note','summary','formula','example','exercise','content')",
                    params![cid],
                )
                .map_err(|e| e.to_string())?;
            }
        } else if source_type_filter == Some("help") {
            conn.execute(
                "DELETE FROM knowledge_vectors WHERE source_type = 'help'",
                [],
            )
            .map_err(|e| e.to_string())?;
        }

        let vectors = input
            .get("vectors")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let ts = now();
        let mut n = 0i64;
        for v in vectors {
            let source_type = v
                .get("sourceType")
                .and_then(|x| x.as_str())
                .unwrap_or("document");
            let source_id = v
                .get("sourceId")
                .and_then(|x| x.as_str())
                .unwrap_or("");
            if source_id.is_empty() {
                continue;
            }
            let title = v.get("title").and_then(|x| x.as_str()).unwrap_or("Sem título");
            // ATL-001: trecho acadêmico preservado integralmente.
            let excerpt = v.get("excerpt").and_then(|x| x.as_str()).unwrap_or("");
            let embedding = v
                .get("embeddingJson")
                .and_then(|x| x.as_str())
                .unwrap_or("[]");
            let emb_ver = v
                .get("embeddingVersion")
                .and_then(|x| x.as_str())
                .unwrap_or("hash-tfidf-v1");
            let lid = v.get("libraryItemId").and_then(|x| x.as_str());
            let cid = v.get("contentId").and_then(|x| x.as_str());
            let sid = v.get("subjectId").and_then(|x| x.as_str());
            let page = v.get("pageNumber").and_then(|x| x.as_i64());

            conn.execute(
                "INSERT INTO knowledge_vectors
                  (id, source_type, source_id, library_item_id, content_id, subject_id, page_number, title, excerpt, embedding_json, embedding_version, created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
                 ON CONFLICT(source_type, source_id) DO UPDATE SET
                   library_item_id=excluded.library_item_id,
                   content_id=excluded.content_id,
                   subject_id=excluded.subject_id,
                   page_number=excluded.page_number,
                   title=excluded.title,
                   excerpt=excluded.excerpt,
                   embedding_json=excluded.embedding_json,
                   embedding_version=excluded.embedding_version,
                   created_at=excluded.created_at",
                params![
                    new_id(),
                    source_type,
                    source_id,
                    lid,
                    cid,
                    sid,
                    page,
                    title,
                    excerpt,
                    embedding,
                    emb_ver,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
            n += 1;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(json!({ "ok": true, "count": n }))
    })
}

fn parse_embedding(s: &str) -> Vec<f32> {
    serde_json::from_str::<Vec<f32>>(s).unwrap_or_default()
}

fn cosine(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    if n == 0 {
        return 0.0;
    }
    let mut dot = 0.0f32;
    for i in 0..n {
        dot += a[i] * b[i];
    }
    dot
}

#[tauri::command]
pub fn search_knowledge_vectors(state: State<DbState>, input: Value) -> Result<Value, String> {
    let q_emb = input
        .get("queryEmbeddingJson")
        .and_then(|v| v.as_str())
        .map(parse_embedding)
        .unwrap_or_default();
    let subject_id = input.get("subjectId").and_then(|v| v.as_str());
    let limit = input
        .get("limit")
        .and_then(|v| v.as_i64())
        .unwrap_or(20)
        .clamp(1, 80) as usize;

    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT source_type, source_id, library_item_id, content_id, subject_id, page_number,
                        title, excerpt, embedding_json
                 FROM knowledge_vectors
                 WHERE (?1 IS NULL OR subject_id = ?1 OR subject_id IS NULL)
                   AND (library_item_id IS NULL OR library_item_id NOT IN
                        (SELECT id FROM library_items WHERE deleted_at IS NOT NULL))
                 LIMIT 200",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query(params![subject_id])
            .map_err(|e| e.to_string())?;
        let mut scored: Vec<(f32, Value)> = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let emb_json: String = match row.get::<_, String>(8) {
                Ok(s) => s,
                Err(_) => continue,
            };
            if emb_json.len() > 64_000 {
                continue;
            }
            let emb = parse_embedding(&emb_json);
            if emb.is_empty() {
                continue;
            }
            let score = cosine(&q_emb, &emb);
            if score < 0.08 {
                continue;
            }
            let Ok(source_type) = row.get::<_, String>(0) else { continue };
            let Ok(source_id) = row.get::<_, String>(1) else { continue };
            let Ok(title) = row.get::<_, String>(6) else { continue };
            let Ok(excerpt) = row.get::<_, String>(7) else { continue };
            scored.push((
                score,
                json!({
                    "sourceType": source_type,
                    "sourceId": source_id,
                    "libraryItemId": row.get::<_, Option<String>>(2).ok().flatten(),
                    "contentId": row.get::<_, Option<String>>(3).ok().flatten(),
                    "subjectId": row.get::<_, Option<String>>(4).ok().flatten(),
                    "pageNumber": row.get::<_, Option<i64>>(5).ok().flatten(),
                    "title": title,
                    "excerpt": excerpt,
                    "embeddingJson": emb_json,
                    "score": score,
                }),
            ));
        }
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        let out: Vec<Value> = scored.into_iter().take(limit).map(|(_, v)| v).collect();
        Ok(Value::Array(out))
    })
}

#[tauri::command]
pub fn clear_knowledge_vectors_for_library(
    state: State<DbState>,
    library_item_id: String,
) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "DELETE FROM knowledge_vectors WHERE library_item_id = ?1",
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}
