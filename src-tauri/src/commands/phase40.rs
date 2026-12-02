use crate::db::{new_id, now, with_db, DbState};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyDoubt {
    pub id: String,
    pub course_id: Option<String>,
    pub subject_id: Option<String>,
    pub unit_id: Option<String>,
    pub content_id: Option<String>,
    pub section: String,
    pub selected_text: String,
    pub question: Option<String>,
    pub explanation: Option<String>,
    pub priority: i64,
    pub status: String,
    pub anchor_json: Option<String>,
    pub highlight_id: Option<String>,
    pub resolved_at: Option<String>,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[tauri::command]
pub fn list_study_doubts(
    state: State<DbState>,
    filters: Option<Value>,
) -> Result<Vec<StudyDoubt>, String> {
    with_db(&state, |conn| {
        let status = filters
            .as_ref()
            .and_then(|f| f.get("status"))
            .and_then(|v| v.as_str());
        let subject_id = filters
            .as_ref()
            .and_then(|f| f.get("subjectId"))
            .and_then(|v| v.as_str());
        let content_id = filters
            .as_ref()
            .and_then(|f| f.get("contentId"))
            .and_then(|v| v.as_str());

        let mut sql = String::from(
            "SELECT id, course_id, subject_id, unit_id, content_id, section, selected_text,
                    question, explanation, priority, status, anchor_json, highlight_id,
                    resolved_at, deleted_at, created_at, updated_at
             FROM study_doubts WHERE deleted_at IS NULL",
        );
        let mut vals: Vec<String> = Vec::new();
        if let Some(s) = status {
            sql.push_str(" AND status = ?");
            vals.push(s.to_string());
        }
        if let Some(s) = subject_id {
            sql.push_str(" AND subject_id = ?");
            vals.push(s.to_string());
        }
        if let Some(s) = content_id {
            sql.push_str(" AND content_id = ?");
            vals.push(s.to_string());
        }
        sql.push_str(" ORDER BY created_at DESC");

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let params_ref: Vec<&dyn rusqlite::ToSql> =
            vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
        let rows = stmt
            .query_map(params_ref.as_slice(), |r| {
                Ok(StudyDoubt {
                    id: r.get(0)?,
                    course_id: r.get(1)?,
                    subject_id: r.get(2)?,
                    unit_id: r.get(3)?,
                    content_id: r.get(4)?,
                    section: r.get(5)?,
                    selected_text: r.get(6)?,
                    question: r.get(7)?,
                    explanation: r.get(8)?,
                    priority: r.get(9)?,
                    status: r.get(10)?,
                    anchor_json: r.get(11)?,
                    highlight_id: r.get(12)?,
                    resolved_at: r.get(13)?,
                    deleted_at: r.get(14)?,
                    created_at: r.get(15)?,
                    updated_at: r.get(16)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
        Ok(out)
    })
}

#[tauri::command]
pub fn create_study_doubt(state: State<DbState>, input: Value) -> Result<StudyDoubt, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let section = input
            .get("section")
            .and_then(|v| v.as_str())
            .unwrap_or("notes");
        let selected = input
            .get("selectedText")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let status = input
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("pending");
        let priority = input.get("priority").and_then(|v| v.as_i64()).unwrap_or(3);
        conn.execute(
            "INSERT INTO study_doubts (
                id, course_id, subject_id, unit_id, content_id, section, selected_text,
                question, explanation, priority, status, anchor_json, highlight_id,
                created_at, updated_at
             ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
            params![
                id,
                input.get("courseId").and_then(|v| v.as_str()),
                input.get("subjectId").and_then(|v| v.as_str()),
                input.get("unitId").and_then(|v| v.as_str()),
                input.get("contentId").and_then(|v| v.as_str()),
                section,
                selected,
                input.get("question").and_then(|v| v.as_str()),
                input.get("explanation").and_then(|v| v.as_str()),
                priority,
                status,
                input.get("anchorJson").and_then(|v| v.as_str()),
                input.get("highlightId").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(StudyDoubt {
            id,
            course_id: input
                .get("courseId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            subject_id: input
                .get("subjectId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            unit_id: input
                .get("unitId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            content_id: input
                .get("contentId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            section: section.to_string(),
            selected_text: selected.to_string(),
            question: input
                .get("question")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            explanation: input
                .get("explanation")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            priority,
            status: status.to_string(),
            anchor_json: input
                .get("anchorJson")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            highlight_id: input
                .get("highlightId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            resolved_at: None,
            deleted_at: None,
            created_at: ts.clone(),
            updated_at: ts,
        })
    })
}

#[tauri::command]
pub fn update_study_doubt(
    state: State<DbState>,
    id: String,
    patch: Value,
) -> Result<StudyDoubt, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(status) = patch.get("status").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE study_doubts SET status = ?1, updated_at = ?2 WHERE id = ?3",
                params![status, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if patch.get("explanation").is_some() {
            conn.execute(
                "UPDATE study_doubts SET explanation = ?1, updated_at = ?2 WHERE id = ?3",
                params![patch.get("explanation").and_then(|v| v.as_str()), ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if patch.get("resolvedAt").is_some() {
            conn.execute(
                "UPDATE study_doubts SET resolved_at = ?1, updated_at = ?2 WHERE id = ?3",
                params![patch.get("resolvedAt").and_then(|v| v.as_str()), ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if patch.get("question").is_some() {
            conn.execute(
                "UPDATE study_doubts SET question = ?1, updated_at = ?2 WHERE id = ?3",
                params![patch.get("question").and_then(|v| v.as_str()), ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        // Re-read
        let row = conn
            .query_row(
                "SELECT id, course_id, subject_id, unit_id, content_id, section, selected_text,
                        question, explanation, priority, status, anchor_json, highlight_id,
                        resolved_at, deleted_at, created_at, updated_at
                 FROM study_doubts WHERE id = ?1",
                params![id],
                |r| {
                    Ok(StudyDoubt {
                        id: r.get(0)?,
                        course_id: r.get(1)?,
                        subject_id: r.get(2)?,
                        unit_id: r.get(3)?,
                        content_id: r.get(4)?,
                        section: r.get(5)?,
                        selected_text: r.get(6)?,
                        question: r.get(7)?,
                        explanation: r.get(8)?,
                        priority: r.get(9)?,
                        status: r.get(10)?,
                        anchor_json: r.get(11)?,
                        highlight_id: r.get(12)?,
                        resolved_at: r.get(13)?,
                        deleted_at: r.get(14)?,
                        created_at: r.get(15)?,
                        updated_at: r.get(16)?,
                    })
                },
            )
            .map_err(|e| e.to_string())?;
        Ok(row)
    })
}

#[tauri::command]
pub fn delete_study_doubt(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE study_doubts SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn mark_content_started(state: State<DbState>, content_id: String) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        let (mastery, started_at): (String, Option<String>) = conn
            .query_row(
                "SELECT mastery, started_at FROM contents WHERE id = ?1",
                params![content_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|e| e.to_string())?;

        let started = if let Some(s) = started_at.clone() {
            s
        } else {
            conn.execute(
                "UPDATE contents SET started_at = ?1, updated_at = ?1 WHERE id = ?2",
                params![ts, content_id],
            )
            .map_err(|e| e.to_string())?;
            ts.clone()
        };

        if mastery == "not_started" {
            conn.execute(
                "UPDATE contents SET mastery = 'studying', updated_at = ?1 WHERE id = ?2",
                params![ts, content_id],
            )
            .map_err(|e| e.to_string())?;
        }

        // Return minimal content payload; frontend may reload
        let content = json!({
            "id": content_id,
            "mastery": if mastery == "not_started" { "studying" } else { mastery.as_str() },
            "startedAt": started,
        });
        Ok(json!({ "startedAt": started, "content": content }))
    })
}

/// Generic JSON table helpers for library / mind maps / errors / simulados / grades
#[tauri::command]
pub fn list_library_items(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| query_table_json(conn, "library_items", "deleted_at IS NULL"))
}

#[tauri::command]
pub fn create_library_item(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO library_items (id, title, kind, path, url, course_id, subject_id, unit_id, content_id, category, notes, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
            params![
                id,
                input.get("title").and_then(|v| v.as_str()).unwrap_or("Material"),
                input.get("kind").and_then(|v| v.as_str()).unwrap_or("pdf"),
                input.get("path").and_then(|v| v.as_str()),
                input.get("url").and_then(|v| v.as_str()),
                input.get("courseId").and_then(|v| v.as_str()),
                input.get("subjectId").and_then(|v| v.as_str()),
                input.get("unitId").and_then(|v| v.as_str()),
                input.get("contentId").and_then(|v| v.as_str()),
                input.get("category").and_then(|v| v.as_str()),
                input.get("notes").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({ "id": id, "title": input.get("title"), "kind": input.get("kind"), "createdAt": ts, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn update_library_item(state: State<DbState>, id: String, patch: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(p) = patch.get("lastOpenedAt").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE library_items SET last_opened_at = ?1, updated_at = ?2 WHERE id = ?3",
                params![p, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(p) = patch.get("lastPage").and_then(|v| v.as_i64()) {
            conn.execute(
                "UPDATE library_items SET last_page = ?1, updated_at = ?2 WHERE id = ?3",
                params![p, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn delete_library_item(state: State<DbState>, id: String) -> Result<(), String> {
    soft_delete(&state, "library_items", &id)
}

fn library_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Não foi possível resolver o diretório de dados: {e}"))?
        .join("library");
    fs::create_dir_all(&dir).map_err(|e| format!("Falha ao criar pasta da biblioteca: {e}"))?;
    Ok(dir)
}

fn normalize_windows_path(raw: &str) -> String {
    let t = raw.trim().trim_matches('"').trim_matches('\'');
    t.replace('/', "\\")
}

/// Copia um PDF local para o armazenamento persistente do app e cria o item na biblioteca.
///
/// ATL-004: cópia e gravação rodam fora do thread da UI (spawn_blocking).
#[tauri::command]
pub async fn import_library_pdf(
    app: AppHandle,
    source_path: String,
    title: Option<String>,
    subject_id: Option<String>,
    category: Option<String>,
    notes: Option<String>,
) -> Result<Value, String> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        import_library_pdf_blocking(&app, source_path, title, subject_id, category, notes)
    });
    task.await
        .map_err(|_| "Falha interna isolada ao importar o PDF. Nenhum dado foi alterado.".to_string())?
}

fn import_library_pdf_blocking(
    app: &AppHandle,
    source_path: String,
    title: Option<String>,
    subject_id: Option<String>,
    category: Option<String>,
    notes: Option<String>,
) -> Result<Value, String> {
    let state = app.state::<DbState>();
    let source = normalize_windows_path(&source_path);
    let src = Path::new(&source);
    if !src.is_file() {
        return Err(format!(
            "Arquivo não encontrado ou inacessível: {source}. Verifique o caminho e as permissões."
        ));
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("pdf")
        .to_lowercase();
    if ext != "pdf" {
        return Err("Só é possível importar arquivos PDF (.pdf).".into());
    }

    let id = new_id();
    let ts = now();
    let dest = library_dir(app)?.join(format!("{id}.pdf"));
    fs::copy(src, &dest).map_err(|e| {
        format!(
            "Não foi possível copiar o PDF para o armazenamento do Atlas: {e}. \
             Feche o arquivo se estiver aberto em outro programa e tente de novo."
        )
    })?;

    let file_stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Documento PDF");
    let title = title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(file_stem)
        .to_string();
    let dest_str = dest.to_string_lossy().into_owned();

    let inserted = with_db(&state, |conn| {
        conn.execute(
            "INSERT INTO library_items (id, title, kind, path, url, course_id, subject_id, unit_id, content_id, category, notes, created_at, updated_at)
             VALUES (?1,?2,'pdf',?3,NULL,NULL,?4,NULL,NULL,?5,?6,?7,?8)",
            params![
                id,
                title,
                dest_str,
                subject_id,
                category,
                notes,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({
            "id": id,
            "title": title,
            "kind": "pdf",
            "path": dest_str,
            "url": null,
            "subjectId": subject_id,
            "category": category,
            "notes": notes,
            "createdAt": ts,
            "updatedAt": ts
        }))
    });
    if inserted.is_err() {
        // Remove apenas a cópia recém-criada por esta importação (o original do usuário não é tocado).
        let _ = fs::remove_file(&dest);
    }
    inserted
}

/// Lê bytes de um arquivo da biblioteca — apenas sob `app_data/library`.
#[tauri::command]
pub async fn read_library_file(app: AppHandle, path: String) -> Result<Vec<u8>, String> {
    // ATL-004: leitura de até 16 MiB fora do thread da UI.
    tauri::async_runtime::spawn_blocking(move || read_library_file_blocking(&app, path))
        .await
        .map_err(|_| "Falha interna isolada ao ler o arquivo.".to_string())?
}

fn read_library_file_blocking(app: &AppHandle, path: String) -> Result<Vec<u8>, String> {
    let cleaned = normalize_windows_path(&path);
    let p = Path::new(&cleaned);
    let lib = library_dir(app)?;
    let allowed = crate::security::ensure_under_dir(&lib, p)?;
    if !allowed.is_file() {
        return Err(format!(
            "Arquivo local não encontrado sob a biblioteca do Atlas: {cleaned}. \
             Se o PDF original foi movido, use Importar PDF de novo."
        ));
    }
    // Limite baixo: o visualizador desktop NÃO deve usar este comando (usa asset://).
    // Mantido só como fallback / ferramentas — evita OOM no IPC JSON.
    let meta = fs::metadata(&allowed).map_err(|e| e.to_string())?;
    if meta.len() > 16 * 1024 * 1024 {
        return Err(
            "Arquivo grande demais para leitura via IPC (máx. 16 MiB). Use Abrir no sistema / asset protocol."
                .into(),
        );
    }
    fs::read(&allowed).map_err(|e| {
        format!(
            "Sem permissão para ler o arquivo ({e}). \
             Verifique se o antivirus ou outro app está bloqueando o PDF."
        )
    })
}

#[tauri::command]
pub fn list_mind_maps(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| query_table_json(conn, "mind_maps", "deleted_at IS NULL"))
}

#[tauri::command]
pub fn create_mind_map(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let graph = input
            .get("graphJson")
            .and_then(|v| v.as_str())
            .unwrap_or("{\"nodes\":[],\"edges\":[]}");
        conn.execute(
            "INSERT INTO mind_maps (id, title, subject_id, content_id, graph_json, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![
                id,
                input.get("title").and_then(|v| v.as_str()).unwrap_or("Mapa"),
                input.get("subjectId").and_then(|v| v.as_str()),
                input.get("contentId").and_then(|v| v.as_str()),
                graph,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({
            "id": id,
            "title": input.get("title"),
            "graphJson": graph,
            "createdAt": ts,
            "updatedAt": ts
        }))
    })
}

#[tauri::command]
pub fn update_mind_map(state: State<DbState>, id: String, patch: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(g) = patch.get("graphJson").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE mind_maps SET graph_json = ?1, updated_at = ?2 WHERE id = ?3",
                params![g, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(t) = patch.get("title").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE mind_maps SET title = ?1, updated_at = ?2 WHERE id = ?3",
                params![t, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "graphJson": patch.get("graphJson"), "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn delete_mind_map(state: State<DbState>, id: String) -> Result<(), String> {
    soft_delete(&state, "mind_maps", &id)
}

#[tauri::command]
pub fn list_saved_graphs(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| query_table_json(conn, "saved_graphs", "deleted_at IS NULL"))
}

#[tauri::command]
pub fn create_saved_graph(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let payload = input
            .get("payloadJson")
            .and_then(|v| v.as_str())
            .unwrap_or("{}");
        conn.execute(
            "INSERT INTO saved_graphs (id, title, kind, payload_json, subject_id, unit_id, content_id, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                id,
                input.get("title").and_then(|v| v.as_str()).unwrap_or("Gráfico"),
                input.get("kind").and_then(|v| v.as_str()).unwrap_or("functions"),
                payload,
                input.get("subjectId").and_then(|v| v.as_str()),
                input.get("unitId").and_then(|v| v.as_str()),
                input.get("contentId").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({
            "id": id,
            "title": input.get("title"),
            "kind": input.get("kind"),
            "payloadJson": payload,
            "createdAt": ts,
            "updatedAt": ts
        }))
    })
}

#[tauri::command]
pub fn update_saved_graph(state: State<DbState>, id: String, patch: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(t) = patch.get("title").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE saved_graphs SET title = ?1, updated_at = ?2 WHERE id = ?3",
                params![t, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(p) = patch.get("payloadJson").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE saved_graphs SET payload_json = ?1, updated_at = ?2 WHERE id = ?3",
                params![p, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(k) = patch.get("kind").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE saved_graphs SET kind = ?1, updated_at = ?2 WHERE id = ?3",
                params![k, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn delete_saved_graph(state: State<DbState>, id: String) -> Result<(), String> {
    soft_delete(&state, "saved_graphs", &id)
}

#[tauri::command]
pub fn list_error_entries(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| query_table_json(conn, "error_entries", "deleted_at IS NULL"))
}

#[tauri::command]
pub fn create_error_entry(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO error_entries (id, exercise_id, attempt_id, subject_id, content_id, question_md, my_answer_md, correct_answer_md, solution_md, reason, custom_reason, status, recurrence, notes, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
            params![
                id,
                input.get("exerciseId").and_then(|v| v.as_str()),
                input.get("attemptId").and_then(|v| v.as_str()),
                input.get("subjectId").and_then(|v| v.as_str()),
                input.get("contentId").and_then(|v| v.as_str()),
                input.get("questionMd").and_then(|v| v.as_str()),
                input.get("myAnswerMd").and_then(|v| v.as_str()),
                input.get("correctAnswerMd").and_then(|v| v.as_str()),
                input.get("solutionMd").and_then(|v| v.as_str()),
                input.get("reason").and_then(|v| v.as_str()),
                input.get("customReason").and_then(|v| v.as_str()),
                input.get("status").and_then(|v| v.as_str()).unwrap_or("pending"),
                input.get("recurrence").and_then(|v| v.as_i64()).unwrap_or(1),
                input.get("notes").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({ "id": id, "status": "pending", "createdAt": ts, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn update_error_entry(state: State<DbState>, id: String, patch: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(s) = patch.get("status").and_then(|v| v.as_str()) {
            conn.execute(
                "UPDATE error_entries SET status = ?1, updated_at = ?2 WHERE id = ?3",
                params![s, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn list_simulado_runs(state: State<DbState>) -> Result<Value, String> {
    with_db(&state, |conn| query_table_json(conn, "simulado_runs", "1=1"))
}

#[tauri::command]
pub fn save_simulado_run(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = input
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(new_id);
        let ts = now();
        conn.execute(
            "INSERT OR REPLACE INTO simulado_runs (id, title, config_json, result_json, score, total, correct, duration_sec, finished_at, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
            params![
                id,
                input.get("title").and_then(|v| v.as_str()).unwrap_or("Simulado"),
                input.get("configJson").and_then(|v| v.as_str()),
                input.get("resultJson").and_then(|v| v.as_str()),
                input.get("score").and_then(|v| v.as_f64()),
                input.get("total").and_then(|v| v.as_i64()),
                input.get("correct").and_then(|v| v.as_i64()),
                input.get("durationSec").and_then(|v| v.as_i64()),
                input.get("finishedAt").and_then(|v| v.as_str()),
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({ "id": id, "createdAt": ts }))
    })
}

#[tauri::command]
pub fn list_grades(state: State<DbState>, subject_id: Option<String>) -> Result<Value, String> {
    with_db(&state, |conn| {
        if let Some(sid) = subject_id {
            let mut stmt = conn
                .prepare(
                    "SELECT id, subject_id, semester_id, title, kind, weight, max_score, score, notes, date, created_at, updated_at
                     FROM grade_entries WHERE subject_id = ?1 ORDER BY created_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![sid], map_grade)
                .map_err(|e| e.to_string())?;
            collect_json(rows)
        } else {
            query_table_json(conn, "grade_entries", "1=1")
        }
    })
}

#[tauri::command]
pub fn create_grade(state: State<DbState>, input: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO grade_entries (id, subject_id, semester_id, title, kind, weight, max_score, score, notes, date, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                id,
                input.get("subjectId").and_then(|v| v.as_str()).unwrap_or(""),
                input.get("semesterId").and_then(|v| v.as_str()),
                input.get("title").and_then(|v| v.as_str()).unwrap_or("Avaliação"),
                input.get("kind").and_then(|v| v.as_str()).unwrap_or("exam"),
                input.get("weight").and_then(|v| v.as_f64()).unwrap_or(1.0),
                input.get("maxScore").and_then(|v| v.as_f64()).unwrap_or(10.0),
                input.get("score").and_then(|v| v.as_f64()),
                input.get("notes").and_then(|v| v.as_str()),
                input.get("date").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(json!({ "id": id, "createdAt": ts, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn update_grade(state: State<DbState>, id: String, patch: Value) -> Result<Value, String> {
    with_db(&state, |conn| {
        let ts = now();
        if let Some(s) = patch.get("score").and_then(|v| v.as_f64()) {
            conn.execute(
                "UPDATE grade_entries SET score = ?1, updated_at = ?2 WHERE id = ?3",
                params![s, ts, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(json!({ "id": id, "updatedAt": ts }))
    })
}

#[tauri::command]
pub fn delete_grade(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM grade_entries WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

fn soft_delete(state: &State<DbState>, table: &str, id: &str) -> Result<(), String> {
    with_db(state, |conn| {
        let ts = now();
        let sql = format!("UPDATE {table} SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2");
        conn.execute(&sql, params![ts, id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

fn query_table_json(
    conn: &rusqlite::Connection,
    table: &str,
    where_clause: &str,
) -> Result<Value, String> {
    // Return array of objects via SELECT * — limited but fine for phase40 tables
    let sql = format!("SELECT * FROM {table} WHERE {where_clause} ORDER BY created_at DESC");
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let col_count = stmt.column_count();
    let names: Vec<String> = (0..col_count)
        .map(|i| stmt.column_name(i).unwrap_or("").to_string())
        .collect();
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut obj = serde_json::Map::new();
        for (i, name) in names.iter().enumerate() {
            let key = snake_to_camel(name);
            let val: rusqlite::types::Value = row.get(i).unwrap_or(rusqlite::types::Value::Null);
            obj.insert(key, sqlite_to_json(val));
        }
        out.push(Value::Object(obj));
    }
    Ok(Value::Array(out))
}

fn map_grade(r: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    Ok(json!({
        "id": r.get::<_, String>(0)?,
        "subjectId": r.get::<_, String>(1)?,
        "semesterId": r.get::<_, Option<String>>(2)?,
        "title": r.get::<_, String>(3)?,
        "kind": r.get::<_, String>(4)?,
        "weight": r.get::<_, f64>(5)?,
        "maxScore": r.get::<_, f64>(6)?,
        "score": r.get::<_, Option<f64>>(7)?,
        "notes": r.get::<_, Option<String>>(8)?,
        "date": r.get::<_, Option<String>>(9)?,
        "createdAt": r.get::<_, String>(10)?,
        "updatedAt": r.get::<_, String>(11)?,
    }))
}

fn collect_json(
    rows: impl Iterator<Item = Result<Value, rusqlite::Error>>,
) -> Result<Value, String> {
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(Value::Array(out))
}

fn snake_to_camel(s: &str) -> String {
    let mut out = String::new();
    let mut up = false;
    for ch in s.chars() {
        if ch == '_' {
            up = true;
        } else if up {
            out.push(ch.to_ascii_uppercase());
            up = false;
        } else {
            out.push(ch);
        }
    }
    out
}

fn sqlite_to_json(v: rusqlite::types::Value) -> Value {
    match v {
        rusqlite::types::Value::Null => Value::Null,
        rusqlite::types::Value::Integer(i) => json!(i),
        rusqlite::types::Value::Real(f) => json!(f),
        rusqlite::types::Value::Text(t) => json!(t),
        rusqlite::types::Value::Blob(_) => Value::Null,
    }
}
