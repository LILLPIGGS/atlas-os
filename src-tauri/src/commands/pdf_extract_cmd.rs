//! Extração e indexação de PDF no host Rust (Fase 0 — ATL-001/002/004/007).
//!
//! Garantias:
//! - A extração roda **fora do thread da UI**, num thread dedicado com pilha grande,
//!   com `catch_unwind` e tempo limite. Nenhum lock do banco é mantido durante a extração.
//! - A gravação do índice é **atômica**: páginas, segmentos, vetores antigos e o status
//!   do job mudam numa única transação. Se algo falhar, o índice anterior permanece.
//! - O ciclo de vida do job (processing → completed/partial/failed) pertence ao host;
//!   jobs interrompidos (app fechado no meio) são marcados como `failed` na inicialização.
//! - O texto acadêmico é gravado integralmente (sem redação, sem corte por bytes).
use crate::db::{with_db, DbState};
use crate::security::ensure_under_dir;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager};

// ---------------------------------------------------------------------------
// Limites (proteção de memória). Quando atingidos, o status vira `partial`
// com mensagem explícita — nunca mais "Indexado" silenciosamente truncado.
// ---------------------------------------------------------------------------
pub(crate) const MAX_PDF_BYTES: u64 = 40 * 1024 * 1024;
pub(crate) const MAX_TOTAL_CHARS: usize = 8_000_000;
pub(crate) const MAX_PAGES: usize = 2_000;
pub(crate) const MAX_PAGE_CHARS: usize = 200_000;
pub(crate) const MAX_SEGMENTS: usize = 20_000;
const SEGMENT_CHARS: usize = 700;
const SEGMENT_STEP: usize = 650;
const EXTRACT_TIMEOUT: Duration = Duration::from_secs(180);
const EXTRACT_STACK_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ExtractedPage {
    pub page_number: i64,
    pub text: String,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct ExtractedDoc {
    pub pages: Vec<ExtractedPage>,
    /// Avisos de limite atingido (vazio = documento completo).
    pub truncation: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct IndexSummary {
    pub status: &'static str,
    pub pages: usize,
    pub segments: usize,
    pub message: String,
}

fn library_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // 0.6.0: biblioteca do perfil ativo.
    crate::account::profiles::active_dir(app).map(|d| d.join("library"))
}

fn normalize_windows_path(path: &str) -> String {
    path.trim().trim_matches('"').replace('/', "\\")
}

// ---------------------------------------------------------------------------
// Extração (pura, testável)
// ---------------------------------------------------------------------------

fn take_chars(s: &str, max: usize) -> (&str, bool) {
    match s.char_indices().nth(max) {
        Some((idx, _)) => (&s[..idx], true),
        None => (s, false),
    }
}

pub(crate) fn split_pages(raw: &str) -> Vec<(usize, String)> {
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
    // Bloco único enorme: fatia em "páginas" de ~3500 caracteres (por caractere, nunca por byte).
    // Limitação conhecida (ATL-028): a numeração pode não coincidir com a página real.
    if pages.len() == 1 && pages[0].1.chars().count() > 8000 {
        let full = std::mem::take(&mut pages[0].1);
        pages.clear();
        let chars: Vec<char> = full.chars().collect();
        for (i, chunk) in chars.chunks(3500).enumerate() {
            let text: String = chunk.iter().collect();
            let text = text.trim().to_string();
            if !text.is_empty() {
                pages.push((i + 1, text));
            }
        }
    }
    pages
}

/// Extrai o texto de um PDF em memória. Nunca entra em panic (panics do extrator viram `Err`).
pub(crate) fn extract_pages_from_bytes(bytes: &[u8]) -> Result<ExtractedDoc, String> {
    if bytes.len() < 5 || &bytes[..5] != b"%PDF-" {
        return Err("O arquivo não é um PDF válido (cabeçalho %PDF ausente).".into());
    }
    let raw = match catch_unwind(AssertUnwindSafe(|| pdf_extract::extract_text_from_mem(bytes))) {
        Ok(Ok(text)) => text,
        Ok(Err(e)) => {
            return Err(format!(
                "Falha ao extrair texto: {}",
                crate::security::redact_for_log(&e.to_string(), 300)
            ))
        }
        Err(_) => {
            return Err(
                "O extrator encontrou uma estrutura de PDF incompatível. O arquivo original foi preservado."
                    .into(),
            )
        }
    };

    let mut truncation = Vec::new();
    let (capped, cut) = take_chars(&raw, MAX_TOTAL_CHARS);
    if cut {
        truncation.push(format!(
            "texto acima de {} caracteres não foi indexado",
            MAX_TOTAL_CHARS
        ));
    }
    let mut split = split_pages(capped);
    if split.len() > MAX_PAGES {
        truncation.push(format!(
            "apenas as primeiras {MAX_PAGES} de {} páginas foram indexadas",
            split.len()
        ));
        split.truncate(MAX_PAGES);
    }
    let mut long_pages = 0usize;
    let pages = split
        .into_iter()
        .map(|(n, t)| {
            let (kept, cut) = take_chars(&t, MAX_PAGE_CHARS);
            if cut {
                long_pages += 1;
            }
            ExtractedPage {
                page_number: n as i64,
                text: kept.to_string(),
            }
        })
        .collect();
    if long_pages > 0 {
        truncation.push(format!(
            "{long_pages} página(s) com mais de {MAX_PAGE_CHARS} caracteres foram cortadas"
        ));
    }
    Ok(ExtractedDoc { pages, truncation })
}

/// Segmentos de ~700 caracteres com sobreposição de 50, cortados em fronteiras de caractere.
pub(crate) fn segment_text(text: &str) -> Vec<String> {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let chars: Vec<char> = clean.chars().collect();
    let mut out = Vec::new();
    let mut start = 0usize;
    while start < chars.len() {
        let end = (start + SEGMENT_CHARS).min(chars.len());
        let chunk: String = chars[start..end].iter().collect();
        if !chunk.trim().is_empty() {
            out.push(chunk);
        }
        if end == chars.len() {
            break;
        }
        start += SEGMENT_STEP;
    }
    out
}

// ---------------------------------------------------------------------------
// Persistência (pura, testável com SQLite em memória)
// ---------------------------------------------------------------------------

pub(crate) fn set_job(
    conn: &Connection,
    library_item_id: &str,
    status: &str,
    progress: f64,
    message: &str,
    pages_total: i64,
    pages_done: i64,
) -> Result<(), String> {
    let ts = crate::db::now();
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM document_process_jobs WHERE library_item_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![library_item_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some(eid) = existing {
        conn.execute(
            "UPDATE document_process_jobs SET status=?2, progress=?3, message=?4, pages_total=?5, pages_done=?6, updated_at=?7 WHERE id=?1",
            params![eid, status, progress, message, pages_total, pages_done, ts],
        )
        .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "INSERT INTO document_process_jobs (id, library_item_id, status, progress, message, pages_total, pages_done, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?8)",
            params![
                crate::db::new_id(),
                library_item_id,
                status,
                progress,
                message,
                pages_total,
                pages_done,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Substitui o índice do documento e conclui o job numa única transação.
/// Em erro, nada muda (o índice anterior e o status anterior permanecem).
pub(crate) fn index_document_atomic(
    conn: &Connection,
    library_item_id: &str,
    subject_id: Option<&str>,
    content_id: Option<&str>,
    doc: &ExtractedDoc,
) -> Result<IndexSummary, String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let ts = crate::db::now();

    for table in ["document_segments", "document_pages", "knowledge_vectors"] {
        tx.execute(
            &format!("DELETE FROM {table} WHERE library_item_id = ?1"),
            params![library_item_id],
        )
        .map_err(|e| e.to_string())?;
    }

    let mut seg_count = 0usize;
    let mut seg_capped = false;
    {
        let mut ins_page = tx
            .prepare(
                "INSERT INTO document_pages (id, library_item_id, page_number, text_content, char_count, extraction_method, processed_at)
                 VALUES (?1,?2,?3,?4,?5,'native',?6)",
            )
            .map_err(|e| e.to_string())?;
        let mut ins_seg = tx
            .prepare(
                "INSERT INTO document_segments (id, library_item_id, page_number, position, content, subject_id, unit_id, content_id, created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,NULL,?7,?8)",
            )
            .map_err(|e| e.to_string())?;
        for page in &doc.pages {
            ins_page
                .execute(params![
                    crate::db::new_id(),
                    library_item_id,
                    page.page_number,
                    page.text,
                    page.text.chars().count() as i64,
                    ts
                ])
                .map_err(|e| e.to_string())?;
            for chunk in segment_text(&page.text) {
                if seg_count >= MAX_SEGMENTS {
                    seg_capped = true;
                    break;
                }
                ins_seg
                    .execute(params![
                        crate::db::new_id(),
                        library_item_id,
                        page.page_number,
                        seg_count as i64,
                        chunk,
                        subject_id,
                        content_id,
                        ts
                    ])
                    .map_err(|e| e.to_string())?;
                seg_count += 1;
            }
        }
    }

    let mut warnings = doc.truncation.clone();
    if seg_capped {
        warnings.push(format!(
            "a busca cobre apenas os primeiros {MAX_SEGMENTS} trechos"
        ));
    }
    let status: &'static str = if warnings.is_empty() { "completed" } else { "partial" };
    let mut message = format!(
        "[done] Indexado no host: {} página(s), {} trecho(s).",
        doc.pages.len(),
        seg_count
    );
    if !warnings.is_empty() {
        message.push_str(" Parcial: ");
        message.push_str(&warnings.join("; "));
        message.push('.');
    }
    let n = doc.pages.len() as i64;
    set_job(&tx, library_item_id, status, 1.0, &message, n, n)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(IndexSummary {
        status,
        pages: doc.pages.len(),
        segments: seg_count,
        message,
    })
}

/// Jobs que ficaram em `processing`/`pending` não podem continuar após reiniciar o app.
pub fn recover_interrupted_jobs(conn: &Connection) -> Result<usize, String> {
    conn.execute(
        "UPDATE document_process_jobs
            SET status = 'failed',
                message = '[interrupted] O processamento foi interrompido (o app foi fechado ou falhou). O arquivo original foi preservado — use Processar IATLAS de novo.',
                updated_at = ?1
          WHERE status IN ('processing', 'pending')",
        params![crate::db::now()],
    )
    .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Isolamento de execução (fora do thread da UI)
// ---------------------------------------------------------------------------

/// Extrator ocupado (inclusive por um trabalho que excedeu o tempo limite e ainda roda).
static EXTRACTOR_BUSY: AtomicBool = AtomicBool::new(false);

fn active_items() -> &'static Mutex<HashSet<String>> {
    static ACTIVE: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    ACTIVE.get_or_init(|| Mutex::new(HashSet::new()))
}

struct ActiveItem(String);
impl ActiveItem {
    fn claim(id: &str) -> Option<Self> {
        let mut set = active_items().lock().unwrap_or_else(|e| e.into_inner());
        if set.insert(id.to_string()) {
            Some(ActiveItem(id.to_string()))
        } else {
            None
        }
    }
}
impl Drop for ActiveItem {
    fn drop(&mut self) {
        let mut set = active_items().lock().unwrap_or_else(|e| e.into_inner());
        set.remove(&self.0);
    }
}

struct BusyRelease;
impl Drop for BusyRelease {
    fn drop(&mut self) {
        EXTRACTOR_BUSY.store(false, Ordering::SeqCst);
    }
}

/// Executa `job` num thread dedicado (pilha de 64 MiB), isolando panics e com tempo limite.
/// Bloqueante: chame de dentro de `spawn_blocking`, nunca do thread da UI.
pub(crate) fn run_extraction_isolated<T, F>(timeout: Duration, job: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    if EXTRACTOR_BUSY
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Outro PDF ainda está sendo extraído. Aguarde terminar e tente de novo.".into());
    }
    let (tx, rx) = mpsc::channel();
    let spawn = std::thread::Builder::new()
        .name("atlas-pdf-extract".into())
        .stack_size(EXTRACT_STACK_BYTES)
        .spawn(move || {
            let release = BusyRelease; // libera ao terminar, mesmo após timeout/panic
            let result = catch_unwind(AssertUnwindSafe(job)).unwrap_or_else(|_| {
                Err("Falha interna isolada na extração do PDF. O arquivo original foi preservado.".into())
            });
            // ATL-039: liberar ANTES de entregar o resultado. Antes, quem recebia o resultado e
            // começava outra extração na hora podia receber um falso "Outro PDF ainda está sendo extraído".
            drop(release);
            let _ = tx.send(result);
        });
    if let Err(e) = spawn {
        EXTRACTOR_BUSY.store(false, Ordering::SeqCst);
        return Err(format!("Não foi possível iniciar a extração: {e}"));
    }
    match rx.recv_timeout(timeout) {
        Ok(result) => result,
        Err(mpsc::RecvTimeoutError::Timeout) => Err(format!(
            "A extração excedeu {} s e foi abandonada. O arquivo original foi preservado; \
             o extrator será liberado quando o trabalho em segundo plano terminar.",
            timeout.as_secs()
        )),
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            Err("A extração terminou sem resultado. O arquivo original foi preservado.".into())
        }
    }
}

fn read_library_pdf(lib: &Path, path: &str) -> Result<Vec<u8>, String> {
    let cleaned = normalize_windows_path(path);
    let allowed = ensure_under_dir(lib, Path::new(&cleaned))?;
    if !allowed.is_file() {
        return Err(format!(
            "Arquivo local não encontrado sob a biblioteca do Atlas: {cleaned}"
        ));
    }
    let meta = std::fs::metadata(&allowed).map_err(|e| e.to_string())?;
    if meta.len() > MAX_PDF_BYTES {
        return Err("PDF maior que 40 MiB — divida o material.".into());
    }
    std::fs::read(&allowed).map_err(|e| format!("Sem permissão para ler o PDF ({e})"))
}

fn extract_file(lib: PathBuf, path: String) -> Result<ExtractedDoc, String> {
    run_extraction_isolated(EXTRACT_TIMEOUT, move || {
        let bytes = read_library_pdf(&lib, &path)?;
        extract_pages_from_bytes(&bytes)
    })
}

async fn blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(f).await {
        Ok(r) => r,
        Err(_) => Err("Falha interna isolada (tarefa em segundo plano).".into()),
    }
}

fn doc_to_json(doc: &ExtractedDoc) -> Value {
    let page_objs: Vec<Value> = doc
        .pages
        .iter()
        .map(|p| {
            json!({
                "pageNumber": p.page_number,
                "text": p.text,
                "charCount": p.text.chars().count(),
            })
        })
        .collect();
    json!({
        "ok": true,
        "pagesTotal": page_objs.len(),
        "charTotal": doc.pages.iter().map(|p| p.text.chars().count()).sum::<usize>(),
        "pages": page_objs,
        "truncation": doc.truncation,
        "engine": "rust-pdf-extract",
        "stage": "extract",
    })
}

// ---------------------------------------------------------------------------
// Comandos Tauri (assíncronos — não bloqueiam a UI)
// ---------------------------------------------------------------------------

/// Extrai texto de um PDF da biblioteca. Nunca deve derrubar o processo.
#[tauri::command]
pub async fn extract_library_pdf_text(app: AppHandle, path: String) -> Result<Value, String> {
    let lib = library_dir(&app)?;
    let doc = blocking(move || extract_file(lib, path)).await?;
    Ok(doc_to_json(&doc))
}

/// Extrai + indexa um PDF da biblioteca. O host controla todo o ciclo de vida do job.
#[tauri::command]
pub async fn process_library_pdf_host(app: AppHandle, input: Value) -> Result<Value, String> {
    let library_item_id = input
        .get("libraryItemId")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "libraryItemId obrigatório".to_string())?
        .to_string();
    let _active = ActiveItem::claim(&library_item_id)
        .ok_or_else(|| "Este PDF já está sendo processado.".to_string())?;

    let lib = library_dir(&app)?;
    let app2 = app.clone();
    let item_id = library_item_id.clone();
    blocking(move || {
        let state = app2.state::<DbState>();

        // 1) Localiza o item no banco (o caminho vem do banco, não do frontend) e marca o job.
        let (path, subject_id, content_id) = with_db(&state, |conn| {
            let row: Option<(Option<String>, Option<String>, Option<String>)> = conn
                .query_row(
                    "SELECT path, subject_id, content_id FROM library_items WHERE id = ?1 AND deleted_at IS NULL",
                    params![item_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            let (path, sid, cid) =
                row.ok_or_else(|| "Material não encontrado (pode ter sido removido).".to_string())?;
            let path = path
                .filter(|p| !p.trim().is_empty())
                .ok_or_else(|| "Este material não tem arquivo local para processar.".to_string())?;
            set_job(conn, &item_id, "processing", 0.1, "[extract] Extraindo texto no host…", 0, 0)?;
            Ok((path, sid, cid))
        })?;
        let subject_id = input
            .get("subjectId")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .or(subject_id);

        // 2) Extração isolada, sem segurar o banco.
        let outcome = extract_file(lib, path).and_then(|doc| {
            if doc.pages.is_empty() {
                return Err(
                    "[extract] Nenhum texto nativo encontrado no PDF (OCR desativado). O original foi preservado."
                        .to_string(),
                );
            }
            // 3) Indexação atômica.
            with_db(&state, |conn| {
                index_document_atomic(conn, &item_id, subject_id.as_deref(), content_id.as_deref(), &doc)
            })
        });

        match outcome {
            Ok(summary) => Ok(json!({
                "status": summary.status,
                "stage": "done",
                "progress": 1.0,
                "pagesTotal": summary.pages,
                "pagesDone": summary.pages,
                "message": summary.message,
                "segments": summary.segments,
                "engine": "rust-pdf-extract",
            })),
            Err(e) => {
                let msg = if e.starts_with('[') { e.clone() } else { format!("[host] {e}") };
                // 4) Falha: registra o job como failed (o índice anterior foi preservado).
                let _ = with_db(&state, |conn| set_job(conn, &item_id, "failed", 0.0, &msg, 0, 0));
                Err(msg)
            }
        }
    })
    .await
}

#[cfg(test)]
mod tests;
