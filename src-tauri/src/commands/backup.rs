use crate::db::{db_path, new_id, now, with_db, DbState};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn export_json(state: State<DbState>) -> Result<String, String> {
    with_db(&state, |conn| {
        let tables = [
            "courses",
            "semesters",
            "subjects",
            "units",
            "contents",
            "content_links",
            "assessments",
            "exercises",
            "exercise_attempts",
            "tasks",
            "study_plans",
            "study_plan_items",
            "goals",
            "activity_log",
            "settings",
            "ai_imports",
            "dashboard_widgets",
            "dashboard_items",
            "custom_widgets",
            "flashcard_decks",
            "flashcards",
            "flashcard_reviews",
            "update_history",
            "review_logs",
        ];
        let mut data = serde_json::Map::new();
        data.insert(
            "format".into(),
            json!("atlas-export"),
        );
        data.insert("version".into(), json!(1));
        data.insert("exportedAt".into(), json!(now()));

        for table in tables {
            let mut stmt = conn
                .prepare(&format!("SELECT * FROM {table}"))
                .map_err(|e| e.to_string())?;
            let column_count = stmt.column_count();
            let column_names: Vec<String> = (0..column_count)
                .map(|i| stmt.column_name(i).unwrap_or("?").to_string())
                .collect();
            let mut rows_json = Vec::new();
            let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
            while let Some(row) = rows.next().map_err(|e| e.to_string())? {
                let mut obj = serde_json::Map::new();
                for (i, name) in column_names.iter().enumerate() {
                    let value: Value = match row.get_ref(i).map_err(|e| e.to_string())? {
                        rusqlite::types::ValueRef::Null => Value::Null,
                        rusqlite::types::ValueRef::Integer(v) => json!(v),
                        rusqlite::types::ValueRef::Real(v) => json!(v),
                        rusqlite::types::ValueRef::Text(v) => {
                            Value::String(String::from_utf8_lossy(v).into_owned())
                        }
                        rusqlite::types::ValueRef::Blob(v) => json!(v),
                    };
                    obj.insert(name.clone(), value);
                }
                // Nunca exportar credenciais de IA em backups acadêmicos
                if table == "settings" {
                    let key = obj.get("key").and_then(|v| v.as_str()).unwrap_or("");
                    let kl = key.to_ascii_lowercase();
                    if kl.contains("api_key")
                        || kl.contains("apikey")
                        || kl.contains("secret")
                        || kl.contains("token")
                    {
                        continue;
                    }
                }
                rows_json.push(Value::Object(obj));
            }
            data.insert(table.to_string(), Value::Array(rows_json));
        }

        serde_json::to_string_pretty(&Value::Object(data)).map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn export_csv(state: State<DbState>, table: String) -> Result<String, String> {
    let allowed = [
        "courses",
        "semesters",
        "subjects",
        "contents",
        "assessments",
        "exercises",
        "tasks",
        "goals",
    ];
    if !allowed.contains(&table.as_str()) {
        return Err("Tabela não permitida para exportação CSV".into());
    }
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(&format!("SELECT * FROM {table}"))
            .map_err(|e| e.to_string())?;
        let column_count = stmt.column_count();
        let column_names: Vec<String> = (0..column_count)
            .map(|i| stmt.column_name(i).unwrap_or("?").to_string())
            .collect();
        let mut out = column_names.join(",");
        out.push('\n');
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let mut cells = Vec::new();
            for i in 0..column_count {
                let cell = match row.get_ref(i).map_err(|e| e.to_string())? {
                    rusqlite::types::ValueRef::Null => String::new(),
                    rusqlite::types::ValueRef::Integer(v) => v.to_string(),
                    rusqlite::types::ValueRef::Real(v) => v.to_string(),
                    rusqlite::types::ValueRef::Text(v) => {
                        let s = String::from_utf8_lossy(v);
                        format!("\"{}\"", s.replace('"', "\"\""))
                    }
                    rusqlite::types::ValueRef::Blob(_) => String::new(),
                };
                cells.push(cell);
            }
            out.push_str(&cells.join(","));
            out.push('\n');
        }
        Ok(out)
    })
}

#[tauri::command]
pub fn export_markdown_notes(state: State<DbState>) -> Result<String, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT c.title, s.name, c.notes_md, c.summary_md, c.formulas_md, c.examples_md
                 FROM contents c
                 JOIN subjects s ON s.id = c.subject_id
                 WHERE c.deleted_at IS NULL
                 ORDER BY s.name, c.title",
            )
            .map_err(|e| e.to_string())?;
        let mut out = String::from("# Atlas — Anotações exportadas\n\n");
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, Option<String>>(5)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (title, subject, notes, summary, formulas, examples) =
                row.map_err(|e| e.to_string())?;
            out.push_str(&format!("## {title}\n\n**Disciplina:** {subject}\n\n"));
            if let Some(s) = summary.filter(|s| !s.trim().is_empty()) {
                out.push_str("### Resumo\n\n");
                out.push_str(&s);
                out.push_str("\n\n");
            }
            if let Some(n) = notes.filter(|s| !s.trim().is_empty()) {
                out.push_str("### Anotações\n\n");
                out.push_str(&n);
                out.push_str("\n\n");
            }
            if let Some(f) = formulas.filter(|s| !s.trim().is_empty()) {
                out.push_str("### Fórmulas\n\n");
                out.push_str(&f);
                out.push_str("\n\n");
            }
            if let Some(e) = examples.filter(|s| !s.trim().is_empty()) {
                out.push_str("### Exemplos\n\n");
                out.push_str(&e);
                out.push_str("\n\n");
            }
            out.push_str("---\n\n");
        }
        Ok(out)
    })
}

/// Cópia de segurança consistente do banco aberto (CDX-010).
///
/// Antes: checkpoint, liberar o mutex e copiar o arquivo — gravações feitas entre o checkpoint e a cópia
/// podiam faltar, e dois backups no mesmo segundo usavam o mesmo nome. Agora: `VACUUM INTO` (instantâneo
/// transacional do SQLite) com o mutex segurado pelo chamador, nome sempre novo e `integrity_check` no
/// arquivo gerado antes de anunciar sucesso.
pub(crate) fn backup_into(conn: &rusqlite::Connection, backup_dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    fs::create_dir_all(backup_dir).map_err(|e| e.to_string())?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut dest = backup_dir.join(format!("atlas-backup-{stamp}.db"));
    let mut n = 1;
    while dest.exists() {
        dest = backup_dir.join(format!("atlas-backup-{stamp}-{n}.db"));
        n += 1;
    }
    conn.execute("VACUUM INTO ?1", params![dest.to_string_lossy()])
        .map_err(|e| format!("Falha ao criar o backup: {e}"))?;
    let verdict: Result<String, String> = (|| {
        let check = rusqlite::Connection::open_with_flags(&dest, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| e.to_string())?;
        check
            .query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())
    })();
    match verdict {
        Ok(v) if v == "ok" => Ok(dest),
        Ok(v) => {
            let _ = fs::remove_file(&dest);
            Err(format!("O backup gerado não passou na verificação de integridade ({v})."))
        }
        Err(e) => {
            let _ = fs::remove_file(&dest);
            Err(format!("Não foi possível verificar o backup: {e}"))
        }
    }
}

#[tauri::command]
pub fn create_backup(app: AppHandle, state: State<DbState>) -> Result<String, String> {
    let source = db_path(&app)?;
    let backup_dir = source
        .parent()
        .ok_or_else(|| "Diretório de dados inválido".to_string())?
        .join("backups");
    let dest = with_db(&state, |conn| backup_into(conn, &backup_dir))?;
    Ok(dest.to_string_lossy().into_owned())
}

// ATL-027: `restore_backup` (renomear um arquivo por cima do banco ainda aberto) foi removido. Nenhuma
// tela o chamava; a restauração é feita com o Atlas fechado, como explica a tela Backup.

#[tauri::command]
pub fn get_data_path(app: AppHandle) -> Result<String, String> {
    Ok(db_path(&app)?.to_string_lossy().into_owned())
}

pub use super::import_relations::SelectedContent;

#[derive(Debug, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiImportDestination {
    pub course_id: Option<String>,
    pub course_name: Option<String>,
    pub subject_id: Option<String>,
    pub subject_name: Option<String>,
    pub unit_id: Option<String>,
    #[allow(dead_code)]
    pub unit_name: Option<String>,
    pub content_id: Option<String>,
    #[allow(dead_code)]
    pub content_title: Option<String>,
    pub placement: Option<String>,
    /// 0.6.0: conteúdos existentes escolhidos para receber exercícios (referências `sel-N`).
    #[serde(default)]
    pub contents: Option<Vec<SelectedContent>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiImportPayload {
    pub source: String,
    pub prompt_template: Option<String>,
    pub payload: Value,
    pub apply: bool,
    pub destination: Option<AiImportDestination>,
    pub merge_mode: Option<String>,
}

fn resolve_import_destination(input: &AiImportPayload) -> AiImportDestination {
    let mut dest = input.destination.clone().unwrap_or_default();
    if let Some(payload_dest) = input.payload.get("destination") {
        if dest.course_id.is_none() {
            dest.course_id = payload_dest
                .get("courseId")
                .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string());
        }
        if dest.subject_id.is_none() {
            dest.subject_id = payload_dest
                .get("subjectId")
                .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string());
        }
        if dest.unit_id.is_none() {
            dest.unit_id = payload_dest
                .get("unitId")
                .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string());
        }
        if dest.content_id.is_none() {
            dest.content_id = payload_dest
                .get("contentId")
                .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string());
        }
        if dest.placement.is_none() {
            dest.placement = payload_dest
                .get("placement")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
        if dest.course_name.is_none() {
            dest.course_name = payload_dest
                .get("courseName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
        if dest.subject_name.is_none() {
            dest.subject_name = payload_dest
                .get("subjectName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
        }
    }
    dest
}

#[tauri::command]
pub fn import_atlas_payload(
    state: State<DbState>,
    input: AiImportPayload,
) -> Result<Value, String> {
    with_db(&state, |conn| import_atlas_payload_on(conn, &input))
}

/// Importação atlas-ai-v1 numa conexão (testável sem o app). Tudo-ou-nada.
pub(crate) fn import_atlas_payload_on(
    conn: &rusqlite::Connection,
    input: &AiImportPayload,
) -> Result<Value, String> {
    validate_atlas_format(&input.payload)?;
    // 0.6.0: seleção de conteúdos existentes — a da tela tem prioridade sobre a do pacote.
    let selection = match input.destination.as_ref().and_then(|d| d.contents.clone()) {
        Some(s) if !s.is_empty() => s,
        _ => super::import_relations::selection_from_payload(&input.payload)?,
    };
    // 0.5.2.6: referências locais e relações — recusadas antes de gravar qualquer coisa.
    super::import_relations::validate_refs_with(&input.payload, &selection)?;
    let mut dest = resolve_import_destination(input);
    // Seleção vinda da tela sem conteúdo único: um `contentId` ecoado pela IA no pacote não fixa
    // o destino (senão todos os exercícios iriam para um só conteúdo).
    let ui_content = input.destination.as_ref().and_then(|d| d.content_id.as_ref()).is_some();
    let ui_selection = input.destination.as_ref().and_then(|d| d.contents.as_ref()).is_some_and(|c| !c.is_empty());
    if ui_selection && !ui_content {
        dest.content_id = None;
    }
    // Com um conteúdo de destino fixado, tudo vai para ele (como antes) e a seleção é ignorada.
    let selection = if dest.content_id.is_some() { Vec::new() } else { selection };
    // Seleção sem disciplina de destino (pacote colado fora da tela): a disciplina vem da seleção,
    // e `check_selection` exige que todos os conteúdos sejam dela.
    if dest.subject_id.is_none() && !selection.is_empty() {
        dest.subject_id = super::import_relations::subject_of_selection(conn, &selection)?;
    }
    super::import_relations::check_selection(conn, &selection, dest.subject_id.as_deref())?;
    // Todo ID real citado (destino e itens) precisa existir e ser coerente — antes de gravar.
    super::import_relations::validate_existing_ids(
        conn,
        &input.payload,
        super::import_relations::DestinationIds {
            course_id: dest.course_id.as_deref(),
            subject_id: dest.subject_id.as_deref(),
            unit_id: dest.unit_id.as_deref(),
            content_id: dest.content_id.as_deref(),
        },
    )?;
    let merge_mode = input
        .merge_mode
        .clone()
        .unwrap_or_else(|| "append".to_string());

    {
        let import_id = new_id();
        let ts = now();
        let status = if input.apply { "applied" } else { "preview" };
        conn.execute(
            "INSERT INTO ai_imports (id, source, prompt_template, raw_payload, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                import_id,
                input.source,
                input.prompt_template,
                input.payload.to_string(),
                status,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;

        if !input.apply {
            return Ok(json!({
                "importId": import_id,
                "status": "preview",
                "summary": summarize_payload(&input.payload),
                "payload": input.payload,
                "destination": {
                    "courseId": dest.course_id,
                    "subjectId": dest.subject_id,
                    "unitId": dest.unit_id,
                    "contentId": dest.content_id,
                    "placement": dest.placement,
                }
            }));
        }

        conn.execute_batch("BEGIN").map_err(|e| e.to_string())?;
        let applied = (|| {
            let mut created = json!({
                "courses": 0,
                "subjects": 0,
                "units": 0,
                "contents": 0,
                "exercises": 0,
                "flashcards": 0,
                "tasks": 0,
                "studyPlans": 0,
                "materialsMerged": 0,
                "mindMaps": 0,
                "relations": 0
            });
            let mut material_refs = super::import_relations::MaterialRefs::default();
            let mut subject_by_name: HashMap<String, String> = HashMap::new();
            let mut content_by_title: HashMap<String, String> = HashMap::new();

            let target_course_id = if let Some(ref cid) = dest.course_id {
                cid.clone()
            } else if dest.placement.as_deref() == Some("independent_subject") {
                ensure_default_course(conn)?
            } else if let Some(ref name) = dest.course_name {
                find_course_by_name(conn, name).unwrap_or(ensure_default_course(conn)?)
            } else {
                ensure_default_course(conn)?
            };

            if let Some(ref sid) = dest.subject_id {
                if let Some(name) = subject_name_by_id(conn, sid) {
                    subject_by_name.insert(name, sid.clone());
                }
            }
            if let Some(ref cid) = dest.content_id {
                if let Some(title) = content_title_by_id(conn, cid) {
                    content_by_title.insert(title, cid.clone());
                }
            }
            super::import_relations::bind_selection(
                conn,
                &selection,
                dest.subject_id.as_deref(),
                &mut content_by_title,
            )?;

            let pin_existing_course = dest.course_id.is_some()
                && dest.placement.as_deref() != Some("new_course");

            if let Some(courses) = input.payload.get("courses").and_then(|v| v.as_array()) {
                for course in courses {
                    let course_id = if pin_existing_course {
                        target_course_id.clone()
                    } else {
                        ensure_course_by_name(conn, course, &ts, &mut created)?
                    };
                    if let Some(semesters) = course.get("semesters").and_then(|v| v.as_array()) {
                        for sem in semesters {
                            ensure_semester(conn, &course_id, sem, &ts)?;
                        }
                    }
                    if let Some(subjects) = course.get("subjects").and_then(|v| v.as_array()) {
                        for s in subjects {
                            import_subject(
                                conn,
                                s,
                                &course_id,
                                None,
                                &ts,
                                &mut created,
                                &mut subject_by_name,
                                &mut content_by_title,
                                &dest,
                                &merge_mode,
                            )?;
                        }
                    }
                }
            }

            if let Some(subjects) = input.payload.get("subjects").and_then(|v| v.as_array()) {
                for s in subjects {
                    if let Some(ref pinned_sid) = dest.subject_id {
                        if dest.placement.as_deref() == Some("existing_subject")
                            || dest.placement.as_deref() == Some("existing_unit")
                        {
                            import_into_existing_subject(
                                conn,
                                s,
                                pinned_sid,
                                &ts,
                                &mut created,
                                &mut subject_by_name,
                                &mut content_by_title,
                                &dest,
                                &merge_mode,
                            )?;
                            continue;
                        }
                    }
                    import_subject(
                        conn,
                        s,
                        &target_course_id,
                        None,
                        &ts,
                        &mut created,
                        &mut subject_by_name,
                        &mut content_by_title,
                        &dest,
                        &merge_mode,
                    )?;
                }
            }

            if let Some(contents) = input.payload.get("contents").and_then(|v| v.as_array()) {
                let fallback_subject = if let Some(ref sid) = dest.subject_id {
                    sid.clone()
                } else {
                    ensure_import_subject(conn, &target_course_id, &ts)?
                };
                for c in contents {
                    if let Some(ref pinned_cid) = dest.content_id {
                        merge_content_materials(
                            conn,
                            pinned_cid,
                            c,
                            &ts,
                            &mut created,
                            &mut content_by_title,
                            &merge_mode,
                        )?;
                        continue;
                    }
                    if let Some(cid) = c.get("contentId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
                        if content_exists(conn, cid) {
                            merge_content_materials(
                                conn,
                                cid,
                                c,
                                &ts,
                                &mut created,
                                &mut content_by_title,
                                &merge_mode,
                            )?;
                            continue;
                        }
                    }
                    let sid = dest
                        .subject_id
                        .clone()
                        .unwrap_or(resolve_subject_id_scoped(
                            conn,
                            c,
                            &fallback_subject,
                            &subject_by_name,
                            Some(&target_course_id),
                        )?);
                    let unit_id = dest
                        .unit_id
                        .clone()
                        .or(resolve_unit_for_content(conn, c, &sid, &ts, &mut created)?);
                    insert_content(
                        conn,
                        c,
                        &sid,
                        unit_id.as_deref(),
                        &ts,
                        &mut created,
                        &mut content_by_title,
                    )?;
                }
            }

            if let Some(exercises) = input.payload.get("exercises").and_then(|v| v.as_array()) {
                for e in exercises {
                    let sid = dest.subject_id.clone().or(resolve_named_subject_scoped(
                        conn,
                        e,
                        &subject_by_name,
                        Some(&target_course_id),
                    )?);
                    let cid = super::import_relations::primary_content(
                        dest.content_id.as_deref(),
                        e,
                        &content_by_title,
                    )
                    .or(resolve_named_content_scoped(
                        conn,
                        e,
                        &content_by_title,
                        dest.subject_id.as_deref(),
                    )?);
                    let eid = new_id();
                    let options = e.get("options").map(|v| v.to_string());
                    conn.execute(
                        "INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, options_json, answer_md, solution_md, difficulty, tags, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                        params![
                            eid,
                            sid.as_deref().or_else(|| e.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                            cid.as_deref().or_else(|| e.get("contentId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                            e.get("title").and_then(|v| v.as_str()).unwrap_or("Exercício"),
                            e.get("stemMd").and_then(|v| v.as_str()).unwrap_or(""),
                            e.get("kind").and_then(|v| v.as_str()).unwrap_or("multiple_choice"),
                            options,
                            e.get("answerMd").and_then(|v| v.as_str()),
                            e.get("solutionMd").and_then(|v| v.as_str()),
                            e.get("difficulty").and_then(|v| v.as_i64()).unwrap_or(3),
                            e.get("tags").and_then(|v| v.as_str()),
                            ts,
                            ts
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    bump(&mut created, "exercises");
                    material_refs.remember(e, "exercise", &eid);
                    super::import_relations::link_material_to_contents(
                        conn,
                        e,
                        "exercise",
                        &eid,
                        cid.as_deref(),
                        dest.content_id.as_deref(),
                        &content_by_title,
                        &mut created,
                    )?;
                }
            }

            if let Some(tasks) = input.payload.get("tasks").and_then(|v| v.as_array()) {
                for t in tasks {
                    conn.execute(
                        "INSERT INTO tasks (id, title, description, due_date, priority, status, subject_id, content_id, position, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, 'todo', ?6, ?7, 0, ?8, ?9)",
                        params![
                            new_id(),
                            t.get("title").and_then(|v| v.as_str()).unwrap_or("Tarefa"),
                            t.get("description").and_then(|v| v.as_str()),
                            t.get("dueDate").and_then(|v| v.as_str()),
                            t.get("priority").and_then(|v| v.as_i64()).unwrap_or(3),
                            dest.subject_id
                                .as_deref()
                                .or_else(|| t.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                            dest.content_id
                                .as_deref()
                                .or_else(|| t.get("contentId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                            ts,
                            ts
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    bump(&mut created, "tasks");
                }
            }

            if let Some(flashcards) = input.payload.get("flashcards").and_then(|v| v.as_array()) {
                if !flashcards.is_empty() {
                    let deck_id = new_id();
                    let deck_name = input
                        .payload
                        .get("deckName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Importação IA");
                    conn.execute(
                        "INSERT INTO flashcard_decks (id, name, description, subject_id, content_id, created_at, updated_at)
                         VALUES (?1, ?2, ?3, NULL, NULL, ?4, ?4)",
                        params![deck_id, deck_name, "Importado pela Central de IA", ts],
                    )
                    .map_err(|e| e.to_string())?;
                    for fc in flashcards {
                        let front = fc.get("frontMd").and_then(|v| v.as_str()).unwrap_or("");
                        let back = fc.get("backMd").and_then(|v| v.as_str()).unwrap_or("");
                        if front.is_empty() || back.is_empty() {
                            continue;
                        }
                        let sid = dest.subject_id.clone().or(resolve_named_subject_scoped(
                            conn,
                            fc,
                            &subject_by_name,
                            Some(&target_course_id),
                        )?);
                        let cid = super::import_relations::primary_content(
                            dest.content_id.as_deref(),
                            fc,
                            &content_by_title,
                        )
                        .or(resolve_named_content_scoped(
                            conn,
                            fc,
                            &content_by_title,
                            dest.subject_id.as_deref(),
                        )?);
                        let card_id = new_id();
                        conn.execute(
                            "INSERT INTO flashcards (id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                             ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 2.5, 0, 0, 0, ?9, NULL, ?9, ?9)",
                            params![
                                card_id,
                                deck_id,
                                front,
                                back,
                                fc.get("extraMd").and_then(|v| v.as_str()),
                                fc.get("tags").and_then(|v| v.as_str()),
                                sid.as_deref().or_else(|| fc.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                                cid.as_deref().or_else(|| fc.get("contentId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())),
                                ts
                            ],
                        )
                        .map_err(|e| e.to_string())?;
                        bump(&mut created, "flashcards");
                        material_refs.remember(fc, "flashcard", &card_id);
                        super::import_relations::link_material_to_contents(
                            conn,
                            fc,
                            "flashcard",
                            &card_id,
                            cid.as_deref(),
                            dest.content_id.as_deref(),
                            &content_by_title,
                            &mut created,
                        )?;
                    }
                }
            }

            super::import_relations::import_mind_maps(
                conn,
                &input.payload,
                dest.subject_id.as_deref(),
                dest.content_id.as_deref(),
                &content_by_title,
                &mut material_refs,
                &ts,
                &mut created,
            )?;
            super::import_relations::apply_relations(
                conn,
                &input.payload,
                &material_refs,
                &content_by_title,
                &mut created,
            )?;

            if let Some(plan) = input.payload.get("studyPlan") {
                let plan_id = new_id();
                let title = plan
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Plano de estudos");
                let target_date = plan.get("targetDate").and_then(|v| v.as_str());
                let notes = plan.get("notes").and_then(|v| v.as_str());
                conn.execute(
                    "INSERT INTO study_plans (id, title, target_date, notes, created_at, updated_at, archived)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
                    params![plan_id, title, target_date, notes, ts, ts],
                )
                .map_err(|e| e.to_string())?;

                if let Some(titles) = plan.get("contentTitles").and_then(|v| v.as_array()) {
                    let mut content_ids = Vec::new();
                    for t in titles {
                        if let Some(title) = t.as_str() {
                            if let Some(cid) = resolve_content_title_scoped(
                                conn,
                                title,
                                &content_by_title,
                                dest.subject_id.as_deref(),
                            ) {
                                content_ids.push(cid);
                            }
                        }
                    }
                    for (i, cid) in content_ids.iter().enumerate() {
                        conn.execute(
                            "INSERT INTO study_plan_items (id, plan_id, content_id, scheduled_date, status, position)
                             VALUES (?1, ?2, ?3, NULL, 'pending', ?4)",
                            params![new_id(), plan_id, cid, i as i64],
                        )
                        .map_err(|e| e.to_string())?;
                    }
                }
                bump(&mut created, "studyPlans");
            }

            Ok(created)
        })();

        match applied {
            Ok(created) => {
                conn.execute_batch("COMMIT").map_err(|e| e.to_string())?;
                Ok(json!({
                    "importId": import_id,
                    "status": "applied",
                    "created": created,
                    "summary": summarize_payload(&input.payload),
                    "destination": {
                        "courseId": dest.course_id,
                        "subjectId": dest.subject_id,
                        "unitId": dest.unit_id,
                        "contentId": dest.content_id,
                        "placement": dest.placement,
                    }
                }))
            }
            Err(e) => {
                let _ = conn.execute_batch("ROLLBACK");
                let _ = conn.execute(
                    "UPDATE ai_imports SET status = 'failed' WHERE id = ?1",
                    params![import_id],
                );
                Err(e)
            }
        }
    }
}

fn bump(created: &mut Value, key: &str) {
    if let Some(obj) = created.as_object_mut() {
        let n = obj.get(key).and_then(|v| v.as_i64()).unwrap_or(0) + 1;
        obj.insert(key.to_string(), json!(n));
    }
}

fn validate_atlas_format(payload: &Value) -> Result<(), String> {
    let format = payload
        .get("format")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Campo 'format' ausente. Use format: \"atlas-ai-v1\".".to_string())?;
    if format != "atlas-ai-v1" {
        return Err(format!(
            "Formato não suportado: {format}. Esperado: atlas-ai-v1"
        ));
    }
    let version = payload
        .get("version")
        .and_then(|v| v.as_i64())
        .unwrap_or(1);
    if version != 1 {
        return Err(format!("Versão não suportada: {version}"));
    }
    Ok(())
}

fn count_nested_units(subjects: &[Value]) -> usize {
    subjects
        .iter()
        .map(|s| s.get("units").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0))
        .sum()
}

fn count_nested_contents(subjects: &[Value]) -> usize {
    subjects
        .iter()
        .map(|s| {
            let direct = s
                .get("contents")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            let in_units = s
                .get("units")
                .and_then(|v| v.as_array())
                .map(|units| {
                    units
                        .iter()
                        .map(|u| {
                            u.get("contents")
                                .and_then(|v| v.as_array())
                                .map(|a| a.len())
                                .unwrap_or(0)
                        })
                        .sum::<usize>()
                })
                .unwrap_or(0);
            direct + in_units
        })
        .sum()
}

fn summarize_payload(payload: &Value) -> Value {
    let top_subjects = payload
        .get("subjects")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let courses = payload
        .get("courses")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let course_subjects: Vec<Value> = courses
        .iter()
        .flat_map(|c| {
            c.get("subjects")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
        })
        .collect();

    let subjects_count = top_subjects.len() + course_subjects.len();
    let units_count = count_nested_units(&top_subjects) + count_nested_units(&course_subjects);
    let nested_contents =
        count_nested_contents(&top_subjects) + count_nested_contents(&course_subjects);
    let top_contents = payload
        .get("contents")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);

    json!({
        "courses": courses.len(),
        "subjects": subjects_count,
        "units": units_count,
        "contents": top_contents + nested_contents,
        "exercises": payload.get("exercises").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "flashcards": payload.get("flashcards").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "tasks": payload.get("tasks").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "mindMaps": payload.get("mindMaps").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "relations": payload.get("relations").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "studyPlan": payload.get("studyPlan").is_some(),
    })
}

fn ensure_default_course(conn: &rusqlite::Connection) -> Result<String, String> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM courses WHERE name = 'Estudos pessoais' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let id = new_id();
    let ts = now();
    conn.execute(
        "INSERT INTO courses (id, name, description, kind, archived, created_at, updated_at)
         VALUES (?1, 'Estudos pessoais', 'Curso padrão para importações e estudos independentes', 'independent', 0, ?2, ?3)",
        params![id, ts, ts],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

fn ensure_course_by_name(
    conn: &rusqlite::Connection,
    course: &Value,
    ts: &str,
    created: &mut Value,
) -> Result<String, String> {
    let name = course
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Curso");
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM courses WHERE name = ?1 LIMIT 1",
            params![name],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let id = new_id();
    let kind = course
        .get("kind")
        .and_then(|v| v.as_str())
        .unwrap_or("formal");
    conn.execute(
        "INSERT INTO courses (id, name, description, kind, archived, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)",
        params![
            id,
            name,
            course.get("description").and_then(|v| v.as_str()),
            kind,
            ts,
            ts
        ],
    )
    .map_err(|e| e.to_string())?;
    bump(created, "courses");
    Ok(id)
}

fn ensure_semester(
    conn: &rusqlite::Connection,
    course_id: &str,
    sem: &Value,
    ts: &str,
) -> Result<String, String> {
    let name = sem.get("name").and_then(|v| v.as_str()).unwrap_or("Período");
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM semesters WHERE course_id = ?1 AND name = ?2 LIMIT 1",
            params![course_id, name],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let id = new_id();
    conn.execute(
        "INSERT INTO semesters (id, course_id, name, start_date, end_date, archived, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
        params![
            id,
            course_id,
            name,
            sem.get("startDate").and_then(|v| v.as_str()),
            sem.get("endDate").and_then(|v| v.as_str()),
            ts,
            ts
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

fn ensure_import_subject(
    conn: &rusqlite::Connection,
    course_id: &str,
    ts: &str,
) -> Result<String, String> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM subjects WHERE course_id = ?1 AND name = 'Importação IA' LIMIT 1",
            params![course_id],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let id = new_id();
    conn.execute(
        "INSERT INTO subjects (id, course_id, name, status, created_at, updated_at)
         VALUES (?1, ?2, 'Importação IA', 'active', ?3, ?4)",
        params![id, course_id, ts, ts],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

fn find_subject_by_name(
    conn: &rusqlite::Connection,
    course_id: &str,
    name: &str,
) -> Option<String> {
    conn.query_row(
        "SELECT id FROM subjects WHERE course_id = ?1 AND name = ?2 LIMIT 1",
        params![course_id, name],
        |r| r.get(0),
    )
    .ok()
}

fn find_unit_by_name(
    conn: &rusqlite::Connection,
    subject_id: &str,
    name: &str,
) -> Option<String> {
    conn.query_row(
        "SELECT id FROM units WHERE subject_id = ?1 AND name = ?2 AND deleted_at IS NULL LIMIT 1",
        params![subject_id, name],
        |r| r.get(0),
    )
    .ok()
}

fn find_course_by_name(conn: &rusqlite::Connection, name: &str) -> Option<String> {
    conn.query_row(
        "SELECT id FROM courses WHERE lower(name) = lower(?1) AND archived = 0 LIMIT 1",
        params![name],
        |r| r.get(0),
    )
    .ok()
}

fn subject_name_by_id(conn: &rusqlite::Connection, id: &str) -> Option<String> {
    conn.query_row(
        "SELECT name FROM subjects WHERE id = ?1",
        params![id],
        |r| r.get(0),
    )
    .ok()
}

fn content_title_by_id(conn: &rusqlite::Connection, id: &str) -> Option<String> {
    conn.query_row(
        "SELECT title FROM contents WHERE id = ?1",
        params![id],
        |r| r.get(0),
    )
    .ok()
}

fn content_exists(conn: &rusqlite::Connection, id: &str) -> bool {
    conn.query_row(
        "SELECT 1 FROM contents WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
        |_| Ok(()),
    )
    .ok()
    .is_some()
}

fn merge_md_field(existing: Option<String>, incoming: Option<&str>, merge_mode: &str) -> Option<String> {
    match (existing, incoming) {
        (e, None) | (e, Some("")) => e,
        (None, Some(i)) => Some(i.to_string()),
        (Some(e), Some(i)) if e.trim().is_empty() => Some(i.to_string()),
        (Some(e), Some(_)) if merge_mode == "skip_existing" => Some(e),
        (_, Some(i)) if merge_mode == "replace" => Some(i.to_string()),
        (Some(e), Some(i)) => Some(format!("{}\n\n---\n\n{}", e.trim(), i.trim())),
    }
}

fn merge_content_materials(
    conn: &rusqlite::Connection,
    content_id: &str,
    c: &Value,
    ts: &str,
    created: &mut Value,
    content_by_title: &mut HashMap<String, String>,
    merge_mode: &str,
) -> Result<(), String> {
    let row: Result<(Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String), _> =
        conn.query_row(
            "SELECT notes_md, summary_md, formulas_md, examples_md,
                    notes_ai_md, summary_ai_md, formulas_ai_md, examples_ai_md, title
             FROM contents WHERE id = ?1",
            params![content_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                ))
            },
        );
    let (notes, summary, formulas, examples, notes_ai, summary_ai, formulas_ai, examples_ai, title) =
        row.map_err(|_| format!("Conteúdo destino {content_id} não encontrado"))?;

    let incoming_notes = c.get("notesMd").and_then(|v| v.as_str());
    let incoming_summary = c.get("summaryMd").and_then(|v| v.as_str());
    let incoming_formulas = c.get("formulasMd").and_then(|v| v.as_str());
    let incoming_examples = c.get("examplesMd").and_then(|v| v.as_str());

    conn.execute(
        "UPDATE contents SET
            notes_md = ?1, summary_md = ?2, formulas_md = ?3, examples_md = ?4,
            notes_ai_md = ?5, summary_ai_md = ?6, formulas_ai_md = ?7, examples_ai_md = ?8,
            updated_at = ?9
         WHERE id = ?10",
        params![
            merge_md_field(notes, incoming_notes, merge_mode),
            merge_md_field(summary, incoming_summary, merge_mode),
            merge_md_field(formulas, incoming_formulas, merge_mode),
            merge_md_field(examples, incoming_examples, merge_mode),
            merge_md_field(notes_ai, incoming_notes, merge_mode),
            merge_md_field(summary_ai, incoming_summary, merge_mode),
            merge_md_field(formulas_ai, incoming_formulas, merge_mode),
            merge_md_field(examples_ai, incoming_examples, merge_mode),
            ts,
            content_id
        ],
    )
    .map_err(|e| e.to_string())?;

    content_by_title.insert(title, content_id.to_string());
    if let Some(t) = c.get("title").and_then(|v| v.as_str()) {
        content_by_title.insert(t.to_string(), content_id.to_string());
    }
    super::import_relations::remember_content_ref(content_by_title, c, content_id);
    bump(created, "materialsMerged");
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn import_into_existing_subject(
    conn: &rusqlite::Connection,
    s: &Value,
    subject_id: &str,
    ts: &str,
    created: &mut Value,
    subject_by_name: &mut HashMap<String, String>,
    content_by_title: &mut HashMap<String, String>,
    dest: &AiImportDestination,
    merge_mode: &str,
) -> Result<(), String> {
    if let Some(name) = subject_name_by_id(conn, subject_id) {
        subject_by_name.insert(name, subject_id.to_string());
    }
    let mut unit_by_name: HashMap<String, String> = HashMap::new();
    if let Some(units) = s.get("units").and_then(|v| v.as_array()) {
        for (pos, u) in units.iter().enumerate() {
            let uname = u.get("name").and_then(|v| v.as_str()).unwrap_or("Unidade");
            let uid = if let Some(ref pinned) = dest.unit_id {
                pinned.clone()
            } else if let Some(existing) = find_unit_by_name(conn, subject_id, uname) {
                existing
            } else {
                let uid = new_id();
                conn.execute(
                    "INSERT INTO units (id, subject_id, name, description, objectives_md, position, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        uid,
                        subject_id,
                        uname,
                        u.get("description").and_then(|v| v.as_str()),
                        u.get("objectivesMd").and_then(|v| v.as_str()),
                        pos as i64,
                        ts,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
                bump(created, "units");
                uid
            };
            unit_by_name.insert(uname.to_string(), uid.clone());
            if let Some(contents) = u.get("contents").and_then(|v| v.as_array()) {
                for c in contents {
                    if let Some(ref cid) = dest.content_id {
                        merge_content_materials(
                            conn,
                            cid,
                            c,
                            ts,
                            created,
                            content_by_title,
                            merge_mode,
                        )?;
                    } else {
                        insert_content(
                            conn,
                            c,
                            subject_id,
                            Some(&uid),
                            ts,
                            created,
                            content_by_title,
                        )?;
                    }
                }
            }
        }
    }
    if let Some(contents) = s.get("contents").and_then(|v| v.as_array()) {
        for c in contents {
            if let Some(ref cid) = dest.content_id {
                merge_content_materials(conn, cid, c, ts, created, content_by_title, merge_mode)?;
                continue;
            }
            let unit_id = dest
                .unit_id
                .clone()
                .or_else(|| {
                    c.get("unitId")
                        .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                        .map(|s| s.to_string())
                })
                .or_else(|| {
                    c.get("unitName").and_then(|v| v.as_str()).and_then(|n| {
                        unit_by_name
                            .get(n)
                            .cloned()
                            .or_else(|| find_unit_by_name(conn, subject_id, n))
                    })
                });
            insert_content(
                conn,
                c,
                subject_id,
                unit_id.as_deref(),
                ts,
                created,
                content_by_title,
            )?;
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn import_subject(
    conn: &rusqlite::Connection,
    s: &Value,
    course_id: &str,
    semester_id: Option<&str>,
    ts: &str,
    created: &mut Value,
    subject_by_name: &mut HashMap<String, String>,
    content_by_title: &mut HashMap<String, String>,
    dest: &AiImportDestination,
    merge_mode: &str,
) -> Result<String, String> {
    let name = s
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Disciplina");

    let sid = if let Some(id) = s.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        id.to_string()
    } else if let Some(existing) = find_subject_by_name(conn, course_id, name) {
        existing
    } else {
        let sid = new_id();
        conn.execute(
            "INSERT INTO subjects (id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'active', ?9, ?10)",
            params![
                sid,
                course_id,
                semester_id,
                name,
                s.get("code").and_then(|v| v.as_str()),
                s.get("professor").and_then(|v| v.as_str()),
                s.get("syllabus").and_then(|v| v.as_str()),
                s.get("color").and_then(|v| v.as_str()),
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        bump(created, "subjects");
        sid
    };
    subject_by_name.insert(name.to_string(), sid.clone());

    let mut unit_by_name: HashMap<String, String> = HashMap::new();
    if let Some(units) = s.get("units").and_then(|v| v.as_array()) {
        for (pos, u) in units.iter().enumerate() {
            let uname = u.get("name").and_then(|v| v.as_str()).unwrap_or("Unidade");
            let uid = if let Some(ref pinned) = dest.unit_id {
                if dest.placement.as_deref() == Some("existing_unit") {
                    pinned.clone()
                } else if let Some(existing) = find_unit_by_name(conn, &sid, uname) {
                    existing
                } else {
                    create_unit_row(conn, &sid, u, uname, pos, ts, created)?
                }
            } else if let Some(existing) = find_unit_by_name(conn, &sid, uname) {
                existing
            } else {
                create_unit_row(conn, &sid, u, uname, pos, ts, created)?
            };
            unit_by_name.insert(uname.to_string(), uid.clone());

            if let Some(contents) = u.get("contents").and_then(|v| v.as_array()) {
                for c in contents {
                    if let Some(ref cid) = dest.content_id {
                        merge_content_materials(
                            conn,
                            cid,
                            c,
                            ts,
                            created,
                            content_by_title,
                            merge_mode,
                        )?;
                    } else {
                        insert_content(
                            conn,
                            c,
                            &sid,
                            Some(&uid),
                            ts,
                            created,
                            content_by_title,
                        )?;
                    }
                }
            }
        }
    }

    if let Some(contents) = s.get("contents").and_then(|v| v.as_array()) {
        for c in contents {
            if let Some(ref cid) = dest.content_id {
                merge_content_materials(conn, cid, c, ts, created, content_by_title, merge_mode)?;
                continue;
            }
            let unit_id = dest
                .unit_id
                .clone()
                .or_else(|| {
                    c.get("unitId")
                        .and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty())
                        .map(|s| s.to_string())
                })
                .or_else(|| {
                    c.get("unitName").and_then(|v| v.as_str()).and_then(|n| {
                        unit_by_name
                            .get(n)
                            .cloned()
                            .or_else(|| find_unit_by_name(conn, &sid, n))
                    })
                });
            insert_content(
                conn,
                c,
                &sid,
                unit_id.as_deref(),
                ts,
                created,
                content_by_title,
            )?;
        }
    }

    Ok(sid)
}

fn create_unit_row(
    conn: &rusqlite::Connection,
    subject_id: &str,
    u: &Value,
    uname: &str,
    pos: usize,
    ts: &str,
    created: &mut Value,
) -> Result<String, String> {
    let uid = new_id();
    conn.execute(
        "INSERT INTO units (id, subject_id, name, description, objectives_md, position, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            uid,
            subject_id,
            uname,
            u.get("description").and_then(|v| v.as_str()),
            u.get("objectivesMd").and_then(|v| v.as_str()),
            pos as i64,
            ts,
            ts
        ],
    )
    .map_err(|e| e.to_string())?;
    bump(created, "units");
    Ok(uid)
}

fn insert_content(
    conn: &rusqlite::Connection,
    c: &Value,
    subject_id: &str,
    unit_id: Option<&str>,
    ts: &str,
    created: &mut Value,
    content_by_title: &mut HashMap<String, String>,
) -> Result<String, String> {
    let title = c
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Conteúdo");
    if let Some(uid) = unit_id {
        super::academic::ensure_unit_in_subject(conn, uid, subject_id, title)?;
    }
    let notes = c.get("notesMd").and_then(|v| v.as_str());
    let summary = c.get("summaryMd").and_then(|v| v.as_str());
    let formulas = c.get("formulasMd").and_then(|v| v.as_str());
    let examples = c.get("examplesMd").and_then(|v| v.as_str());
    let cid = new_id();
    conn.execute(
        "INSERT INTO contents (
            id, subject_id, unit_id, title, description, difficulty, priority, mastery,
            notes_md, summary_md, formulas_md, examples_md,
            notes_ai_md, summary_ai_md, formulas_ai_md, examples_ai_md,
            created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            cid,
            subject_id,
            unit_id,
            title,
            c.get("description").and_then(|v| v.as_str()),
            c.get("difficulty").and_then(|v| v.as_i64()).unwrap_or(3),
            c.get("priority").and_then(|v| v.as_i64()).unwrap_or(3),
            c.get("mastery").and_then(|v| v.as_str()).unwrap_or("not_started"),
            notes,
            summary,
            formulas,
            examples,
            notes,
            summary,
            formulas,
            examples,
            ts,
            ts
        ],
    )
    .map_err(|e| e.to_string())?;
    content_by_title.insert(title.to_string(), cid.clone());
    super::import_relations::remember_content_ref(content_by_title, c, &cid);
    bump(created, "contents");
    Ok(cid)
}

fn resolve_subject_id_scoped(
    conn: &rusqlite::Connection,
    c: &Value,
    fallback: &str,
    subject_by_name: &HashMap<String, String>,
    course_id: Option<&str>,
) -> Result<String, String> {
    if let Some(id) = c.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        return Ok(id.to_string());
    }
    if let Some(name) = c.get("subjectName").and_then(|v| v.as_str()) {
        if let Some(id) = subject_by_name.get(name) {
            return Ok(id.clone());
        }
        if let Some(cid) = course_id {
            if let Some(id) = find_subject_by_name(conn, cid, name) {
                return Ok(id);
            }
        } else if let Some(id) = conn
            .query_row(
                "SELECT id FROM subjects WHERE name = ?1 LIMIT 1",
                params![name],
                |r| r.get::<_, String>(0),
            )
            .ok()
        {
            return Ok(id);
        }
    }
    Ok(fallback.to_string())
}

fn resolve_unit_for_content(
    conn: &rusqlite::Connection,
    c: &Value,
    subject_id: &str,
    ts: &str,
    created: &mut Value,
) -> Result<Option<String>, String> {
    if let Some(id) = c.get("unitId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        return Ok(Some(id.to_string()));
    }
    if let Some(name) = c.get("unitName").and_then(|v| v.as_str()) {
        if let Some(id) = find_unit_by_name(conn, subject_id, name) {
            return Ok(Some(id));
        }
        let uid = new_id();
        conn.execute(
            "INSERT INTO units (id, subject_id, name, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5)",
            params![uid, subject_id, name, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        bump(created, "units");
        return Ok(Some(uid));
    }
    Ok(None)
}

fn resolve_named_subject_scoped(
    conn: &rusqlite::Connection,
    item: &Value,
    subject_by_name: &HashMap<String, String>,
    course_id: Option<&str>,
) -> Result<Option<String>, String> {
    if let Some(id) = item.get("subjectId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        return Ok(Some(id.to_string()));
    }
    if let Some(name) = item.get("subjectName").and_then(|v| v.as_str()) {
        if let Some(id) = subject_by_name.get(name) {
            return Ok(Some(id.clone()));
        }
        if let Some(cid) = course_id {
            return Ok(find_subject_by_name(conn, cid, name));
        }
        return Ok(conn
            .query_row(
                "SELECT id FROM subjects WHERE name = ?1 LIMIT 1",
                params![name],
                |r| r.get(0),
            )
            .ok());
    }
    Ok(None)
}

fn resolve_named_content_scoped(
    conn: &rusqlite::Connection,
    item: &Value,
    content_by_title: &HashMap<String, String>,
    subject_id: Option<&str>,
) -> Result<Option<String>, String> {
    if let Some(id) = item.get("contentId").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()) {
        return Ok(Some(id.to_string()));
    }
    if let Some(title) = item.get("contentTitle").and_then(|v| v.as_str()) {
        return Ok(resolve_content_title_scoped(
            conn,
            title,
            content_by_title,
            subject_id,
        ));
    }
    Ok(None)
}

fn resolve_content_title_scoped(
    conn: &rusqlite::Connection,
    title: &str,
    content_by_title: &HashMap<String, String>,
    subject_id: Option<&str>,
) -> Option<String> {
    if let Some(id) = content_by_title.get(title) {
        return Some(id.clone());
    }
    if let Some(sid) = subject_id {
        return conn
            .query_row(
                "SELECT id FROM contents WHERE title = ?1 AND subject_id = ?2 AND deleted_at IS NULL LIMIT 1",
                params![title, sid],
                |r| r.get(0),
            )
            .ok();
    }
    conn.query_row(
        "SELECT id FROM contents WHERE title = ?1 AND deleted_at IS NULL LIMIT 1",
        params![title],
        |r| r.get(0),
    )
    .ok()
}

/// Extensões que a exportação de texto pode gravar.
const EXPORT_EXTENSIONS: &[&str] = &["json", "md", "csv", "txt"];

/// ATL-010: grava uma exportação no caminho que o **próprio host** obteve do diálogo do sistema.
/// Recusa extensões fora da lista e qualquer caminho dentro da pasta de dados do Atlas (bancos,
/// registro de perfis, cofres de reserva e backups de qualquer perfil).
pub(crate) fn write_export(data_root: &std::path::Path, path: &std::path::Path, contents: &str) -> Result<(), String> {
    let ext = path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).unwrap_or_default();
    if !EXPORT_EXTENSIONS.contains(&ext.as_str()) {
        return Err("Escolha um arquivo .json, .md, .csv ou .txt para exportar.".into());
    }
    let parent = path.parent().ok_or("Caminho de exportação inválido.")?;
    let canon_parent = parent.canonicalize().map_err(|e| format!("Pasta de destino indisponível: {e}"))?;
    let canon_root = data_root.canonicalize().unwrap_or_else(|_| data_root.to_path_buf());
    if canon_parent.starts_with(&canon_root) {
        return Err("Escolha uma pasta fora da pasta de dados do Atlas (por exemplo, Documentos).".into());
    }
    let target = canon_parent.join(path.file_name().ok_or("Caminho de exportação inválido.")?);
    if fs::symlink_metadata(&target).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
        return Err("O arquivo escolhido é um atalho; escolha outro nome.".into());
    }
    let mut file = fs::File::create(&target).map_err(|e| e.to_string())?;
    file.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

/// Abre o diálogo "Salvar como" no host e grava o texto. A WebView não informa caminho nenhum
/// (antes, `save_text_file` aceitava qualquer caminho vindo da interface). `Ok(None)` = cancelado.
#[tauri::command]
pub async fn save_text_file_as(
    app: tauri::AppHandle,
    default_name: String,
    contents: String,
    filter_name: String,
    extension: String,
) -> Result<Option<String>, String> {
    use tauri::Manager;
    use tauri_plugin_dialog::DialogExt;
    let ext = extension.trim_start_matches('.').to_ascii_lowercase();
    if !EXPORT_EXTENSIONS.contains(&ext.as_str()) {
        return Err("Tipo de arquivo de exportação não suportado.".into());
    }
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let safe_name: String = default_name
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .take(120)
        .collect();
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_file_name(safe_name)
            .add_filter(filter_name, &[ext.as_str()])
            .blocking_save_file();
        let Some(picked) = picked else { return Ok(None) };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        write_export(&root, &path, &contents)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod export_tests {
    use super::write_export;

    /// ATL-010: a exportação não grava na pasta de dados do Atlas nem com extensão arbitrária.
    #[test]
    fn atl010_export_refuses_app_data_and_unknown_extensions() {
        let base = std::env::temp_dir().join(format!("atlas-export-{}", uuid::Uuid::new_v4()));
        let data = base.join("com.atlas.pls.test");
        let profile = data.join("profiles").join("11111111-1111-4111-8111-111111111111");
        let outside = base.join("Documentos");
        std::fs::create_dir_all(&profile).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(data.join("atlas.db"), b"banco").unwrap();
        for p in [data.join("atlas.db.json"), profile.join("x.json"), data.join("profiles").join("registry.json")] {
            assert!(write_export(&data, &p, "{}").unwrap_err().contains("fora da pasta de dados"), "{}", p.display());
        }
        assert!(write_export(&data, &outside.join("atlas.db"), "x").unwrap_err().contains(".json"));
        assert!(write_export(&data, &outside.join("script.exe"), "x").is_err());
        assert_eq!(std::fs::read(data.join("atlas.db")).unwrap(), b"banco");
        write_export(&data, &outside.join("export.JSON"), "{\"ok\":1}").unwrap();
        assert_eq!(std::fs::read_to_string(outside.join("export.JSON")).unwrap(), "{\"ok\":1}");
        let _ = std::fs::remove_dir_all(base);
    }
}

#[cfg(test)]
mod backup_tests {
    use super::backup_into;
    use rusqlite::Connection;

    fn temp_dir() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-backup-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// CDX-010: o backup contém as gravações confirmadas ainda no WAL, sem checkpoint manual.
    #[test]
    fn cdx010_backup_includes_committed_wal_writes() {
        let dir = temp_dir();
        let conn = Connection::open(dir.join("atlas.db")).unwrap();
        conn.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE t(x INTEGER); INSERT INTO t VALUES (1),(2),(3);").unwrap();
        let path = backup_into(&conn, &dir.join("backups")).unwrap();
        let copy = Connection::open(&path).unwrap();
        let n: i64 = copy.query_row("SELECT COUNT(*) FROM t", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 3);
        drop(copy);
        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// CDX-010: dois backups no mesmo segundo não se sobrescrevem.
    #[test]
    fn cdx010_two_backups_in_the_same_second_get_distinct_files() {
        let dir = temp_dir();
        let conn = Connection::open(dir.join("atlas.db")).unwrap();
        conn.execute_batch("CREATE TABLE t(x INTEGER); INSERT INTO t VALUES (1);").unwrap();
        let a = backup_into(&conn, &dir.join("backups")).unwrap();
        conn.execute("INSERT INTO t VALUES (2)", []).unwrap();
        let b = backup_into(&conn, &dir.join("backups")).unwrap();
        assert_ne!(a, b);
        let count = |p: &std::path::Path| -> i64 {
            Connection::open(p).unwrap().query_row("SELECT COUNT(*) FROM t", [], |r| r.get(0)).unwrap()
        };
        assert_eq!(count(&a), 1);
        assert_eq!(count(&b), 2);
        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }
}
