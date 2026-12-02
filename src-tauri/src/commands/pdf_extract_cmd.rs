//! Extração de texto PDF no host Rust — fora do WebView (evita crash do pdf.js/Tauri).
use crate::db::{with_db, DbState};
use crate::security::ensure_under_dir;
use rusqlite::params;
use serde_json::{json, Value};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

fn library_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("library"))
        .map_err(|e| e.to_string())
}

fn normalize_windows_path(path: &str) -> String {
    path.trim().trim_matches('"').replace('/', "\\")
}

fn split_pages(raw: &str) -> Vec<(usize, String)> {
    let mut pages: Vec<(usize, String)> = Vec::new();
    // Form-feed é o separador mais comum em extratores
    let parts: Vec<&str> = if raw.contains('\u{000C}') {
        raw.split('\u{000C}').collect()
    } else if raw.contains("\n\n\n") {
        raw.split("\n\n\n").collect()
    } else {
        vec![raw]
    };
    for (i, part) in parts.into_iter().enumerate() {
        let text = part
            .replace('\r', "")
            .lines()
            .map(|l| l.trim_end())
            .collect::<Vec<_>>()
            .join("\n")
            .trim()
            .to_string();
        if !text.is_empty() {
            pages.push((i + 1, text));
        }
    }
    if pages.is_empty() && !raw.trim().is_empty() {
        pages.push((1, raw.trim().to_string()));
    }
    // Se veio um bloco único enorme, fatia artificialmente ~3500 chars / "página"
    if pages.len() == 1 && pages[0].1.chars().count() > 8000 {
        let full = pages[0].1.clone();
        pages.clear();
        let chars: Vec<char> = full.chars().collect();
        let mut page = 1usize;
        let mut start = 0usize;
        while start < chars.len() {
            let end = (start + 3500).min(chars.len());
            let chunk: String = chars[start..end].iter().collect();
            pages.push((page, chunk.trim().to_string()));
            page += 1;
            start = end;
            if page > 250 {
                break;
            }
        }
    }
    pages
}

fn extract_text_safe(bytes: &[u8]) -> Result<String, String> {
    let result = catch_unwind(AssertUnwindSafe(|| {
        pdf_extract::extract_text_from_mem(bytes).map_err(|e| e.to_string())
    }));
    match result {
        Ok(Ok(text)) => Ok(text),
        Ok(Err(e)) => Err(format!("Falha ao extrair texto: {e}")),
        Err(_) => Err(
            "O extrator PDF encontrou um arquivo incompatível (panic isolado). Tente outro PDF."
                .into(),
        ),
    }
}

fn extract_library_pdf_text_inner(app: &AppHandle, path: &str) -> Result<Value, String> {
    let cleaned = normalize_windows_path(path);
    let p = Path::new(&cleaned);
    let lib = library_dir(app)?;
    let allowed = ensure_under_dir(&lib, p)?;
    if !allowed.is_file() {
        return Err(format!(
            "Arquivo local não encontrado sob a biblioteca do Atlas: {cleaned}"
        ));
    }
    let meta = std::fs::metadata(&allowed).map_err(|e| e.to_string())?;
    if meta.len() > 40 * 1024 * 1024 {
        return Err("PDF maior que 40 MiB — divida o material.".into());
    }

    let bytes = std::fs::read(&allowed).map_err(|e| format!("Sem permissão para ler o PDF ({e})"))?;
    let text = extract_text_safe(&bytes)?;
    // Limite de caracteres totais para evitar OOM em split_pages
    let capped: String = text.chars().take(1_500_000).collect();
    let pages = split_pages(&capped);
    let page_objs: Vec<Value> = pages
        .iter()
        .take(200)
        .map(|(n, t)| {
            json!({
                "pageNumber": n,
                "text": t.chars().take(20_000).collect::<String>(),
                "charCount": t.chars().count(),
            })
        })
        .collect();

    Ok(json!({
        "ok": true,
        "pagesTotal": page_objs.len(),
        "charTotal": capped.chars().count(),
        "pages": page_objs,
        "engine": "rust-pdf-extract",
        "stage": "extract",
    }))
}

/// Extrai texto de um PDF da biblioteca. Nunca deve derrubar o processo.
#[tauri::command]
pub fn extract_library_pdf_text(app: AppHandle, path: String) -> Result<Value, String> {
    let result = catch_unwind(AssertUnwindSafe(|| extract_library_pdf_text_inner(&app, &path)));
    match result {
        Ok(inner) => inner,
        Err(_) => Err(
            "Panic isolado na extração PDF (arquivo incompatível). O original foi preservado."
                .into(),
        ),
    }
}

/// Atalho: extrai + grava páginas/segmentos/job em uma única chamada (menos IPC).
#[tauri::command]
pub fn process_library_pdf_host(
    app: AppHandle,
    state: State<DbState>,
    input: Value,
) -> Result<Value, String> {
    let outer = catch_unwind(AssertUnwindSafe(|| {
        let library_item_id = input
            .get("libraryItemId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "libraryItemId obrigatório".to_string())?;
        let path = input
            .get("path")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "path obrigatório".to_string())?;
        let subject_id = input.get("subjectId").and_then(|v| v.as_str());
        let content_id = input.get("contentId").and_then(|v| v.as_str());

        // Extrai primeiro — se falhar, NÃO limpa índice antigo
        let extracted = extract_library_pdf_text_inner(&app, path)?;
        let pages = extracted
            .get("pages")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        if pages.is_empty() {
            return Ok(json!({
                "status": "failed",
                "stage": "extract",
                "progress": 1.0,
                "pagesTotal": 0,
                "pagesDone": 0,
                "message": "[extract] Nenhum texto nativo encontrado no PDF (OCR desativado). O original foi preservado.",
                "segments": 0,
            }));
        }

        with_db(&state, |conn| {
            let ts = chrono::Utc::now().to_rfc3339();
            // limpa índice
            let _ = conn.execute(
                "DELETE FROM document_segments WHERE library_item_id = ?1",
                params![library_item_id],
            );
            let _ = conn.execute(
                "DELETE FROM document_pages WHERE library_item_id = ?1",
                params![library_item_id],
            );
            let _ = conn.execute(
                "DELETE FROM knowledge_vectors WHERE library_item_id = ?1",
                params![library_item_id],
            );

            let mut seg_count = 0i64;
            let mut pos = 0i64;
            for page in &pages {
                let page_number = page.get("pageNumber").and_then(|v| v.as_i64()).unwrap_or(1);
                let text = page.get("text").and_then(|v| v.as_str()).unwrap_or("");
                let safe = crate::security::redact_secrets(text);
                let id = uuid::Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO document_pages (id, library_item_id, page_number, text_content, char_count, extraction_method, processed_at)
                     VALUES (?1,?2,?3,?4,?5,'native',?6)
                     ON CONFLICT(library_item_id, page_number) DO UPDATE SET
                       text_content=excluded.text_content,
                       char_count=excluded.char_count,
                       extraction_method=excluded.extraction_method,
                       processed_at=excluded.processed_at",
                    params![
                        id,
                        library_item_id,
                        page_number,
                        safe.as_str(),
                        safe.chars().count() as i64,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;

                // segmentos ~700 chars
                let clean = safe.split_whitespace().collect::<Vec<_>>().join(" ");
                let mut rest = clean.as_str();
                while !rest.is_empty() && seg_count < 600 {
                    let end = rest
                        .char_indices()
                        .nth(700)
                        .map(|(i, _)| i)
                        .unwrap_or(rest.len());
                    let chunk = &rest[..end];
                    let next = rest
                        .char_indices()
                        .nth(650)
                        .map(|(i, _)| i)
                        .unwrap_or(rest.len());
                    rest = if next >= rest.len() { "" } else { &rest[next..] };
                    if chunk.trim().is_empty() {
                        continue;
                    }
                    conn.execute(
                        "INSERT INTO document_segments (id, library_item_id, page_number, position, content, subject_id, unit_id, content_id, created_at)
                         VALUES (?1,?2,?3,?4,?5,?6,NULL,?7,?8)",
                        params![
                            uuid::Uuid::new_v4().to_string(),
                            library_item_id,
                            page_number,
                            pos,
                            chunk,
                            subject_id,
                            content_id,
                            ts
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    pos += 1;
                    seg_count += 1;
                }
            }

            // job
            let existing: Option<String> = conn
                .query_row(
                    "SELECT id FROM document_process_jobs WHERE library_item_id = ?1 ORDER BY updated_at DESC LIMIT 1",
                    params![library_item_id],
                    |r| r.get(0),
                )
                .ok();
            let status = "completed";
            let message = format!(
                "[done] Indexado via host Rust: {} páginas, {} segmentos.",
                pages.len(),
                seg_count
            );
            if let Some(eid) = existing {
                conn.execute(
                    "UPDATE document_process_jobs SET status=?2, progress=1, message=?3, pages_total=?4, pages_done=?4, updated_at=?5 WHERE id=?1",
                    params![eid, status, message, pages.len() as i64, ts],
                )
                .map_err(|e| e.to_string())?;
            } else {
                conn.execute(
                    "INSERT INTO document_process_jobs (id, library_item_id, status, progress, message, pages_total, pages_done, created_at, updated_at)
                     VALUES (?1,?2,?3,1,?4,?5,?5,?6,?6)",
                    params![
                        uuid::Uuid::new_v4().to_string(),
                        library_item_id,
                        status,
                        message,
                        pages.len() as i64,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
            }

            Ok(json!({
                "status": status,
                "stage": "done",
                "progress": 1.0,
                "pagesTotal": pages.len(),
                "pagesDone": pages.len(),
                "message": message,
                "segments": seg_count,
                "engine": "rust-pdf-extract",
            }))
        })
    }));

    match outer {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(e)) => Err(e),
        Err(_) => Err(
            "Falha interna no Processar IATLAS (panic isolado). O PDF original e o chat foram preservados."
                .into(),
        ),
    }
}
