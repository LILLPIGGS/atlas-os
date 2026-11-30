use crate::db::{db_path, new_id, now, with_db, DbState};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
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

#[tauri::command]
pub fn create_backup(app: AppHandle, state: State<DbState>) -> Result<String, String> {
    let source = db_path(&app)?;
    let backup_dir = source
        .parent()
        .ok_or_else(|| "Diretório de dados inválido".to_string())?
        .join("backups");
    fs::create_dir_all(&backup_dir).map_err(|e| e.to_string())?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dest = backup_dir.join(format!("atlas-backup-{stamp}.db"));

    // Checkpoint WAL before copy
    with_db(&state, |conn| {
        conn.execute_batch("PRAGMA wal_checkpoint(FULL);")
            .map_err(|e| e.to_string())
    })?;

    fs::copy(&source, &dest).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn restore_backup(app: AppHandle, state: State<DbState>, path: String) -> Result<(), String> {
    let dest = db_path(&app)?;
    // Close is not possible while held; copy over after checkpoint
    with_db(&state, |conn| {
        conn.execute_batch("PRAGMA wal_checkpoint(FULL);")
            .map_err(|e| e.to_string())
    })?;
    fs::copy(&path, &dest).map_err(|e| format!("Falha ao restaurar backup: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn get_data_path(app: AppHandle) -> Result<String, String> {
    Ok(db_path(&app)?.to_string_lossy().into_owned())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiImportPayload {
    pub source: String,
    pub prompt_template: Option<String>,
    pub payload: Value,
    pub apply: bool,
}

#[tauri::command]
pub fn import_atlas_payload(
    state: State<DbState>,
    input: AiImportPayload,
) -> Result<Value, String> {
    validate_atlas_format(&input.payload)?;

    with_db(&state, |conn| {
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
                "payload": input.payload
            }));
        }

        let mut created = json!({
            "subjects": 0,
            "contents": 0,
            "exercises": 0,
            "flashcards": 0,
            "tasks": 0
        });

        if let Some(subjects) = input.payload.get("subjects").and_then(|v| v.as_array()) {
            for s in subjects {
                let sid = new_id();
                let course_id = ensure_default_course(conn)?;
                conn.execute(
                    "INSERT INTO subjects (id, course_id, name, code, professor, syllabus, color, status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'active', ?8, ?9)",
                    params![
                        sid,
                        course_id,
                        s.get("name").and_then(|v| v.as_str()).unwrap_or("Disciplina"),
                        s.get("code").and_then(|v| v.as_str()),
                        s.get("professor").and_then(|v| v.as_str()),
                        s.get("syllabus").and_then(|v| v.as_str()),
                        s.get("color").and_then(|v| v.as_str()),
                        ts,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
                *created.get_mut("subjects").unwrap() =
                    json!(created["subjects"].as_i64().unwrap_or(0) + 1);

                if let Some(contents) = s.get("contents").and_then(|v| v.as_array()) {
                    for c in contents {
                        let cid = new_id();
                        conn.execute(
                            "INSERT INTO contents (id, subject_id, title, description, difficulty, priority, mastery, notes_md, summary_md, formulas_md, examples_md, created_at, updated_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                            params![
                                cid,
                                sid,
                                c.get("title").and_then(|v| v.as_str()).unwrap_or("Conteúdo"),
                                c.get("description").and_then(|v| v.as_str()),
                                c.get("difficulty").and_then(|v| v.as_i64()).unwrap_or(3),
                                c.get("priority").and_then(|v| v.as_i64()).unwrap_or(3),
                                c.get("mastery").and_then(|v| v.as_str()).unwrap_or("not_started"),
                                c.get("notesMd").and_then(|v| v.as_str()),
                                c.get("summaryMd").and_then(|v| v.as_str()),
                                c.get("formulasMd").and_then(|v| v.as_str()),
                                c.get("examplesMd").and_then(|v| v.as_str()),
                                ts,
                                ts
                            ],
                        )
                        .map_err(|e| e.to_string())?;
                        *created.get_mut("contents").unwrap() =
                            json!(created["contents"].as_i64().unwrap_or(0) + 1);
                    }
                }
            }
        }

        if let Some(contents) = input.payload.get("contents").and_then(|v| v.as_array()) {
            let course_id = ensure_default_course(conn)?;
            let subject_id = ensure_import_subject(conn, &course_id, &ts)?;
            for c in contents {
                let cid = new_id();
                let sid = c
                    .get("subjectId")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| subject_id.clone());
                conn.execute(
                    "INSERT INTO contents (id, subject_id, title, description, difficulty, priority, mastery, notes_md, summary_md, formulas_md, examples_md, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![
                        cid,
                        sid,
                        c.get("title").and_then(|v| v.as_str()).unwrap_or("Conteúdo"),
                        c.get("description").and_then(|v| v.as_str()),
                        c.get("difficulty").and_then(|v| v.as_i64()).unwrap_or(3),
                        c.get("priority").and_then(|v| v.as_i64()).unwrap_or(3),
                        c.get("mastery").and_then(|v| v.as_str()).unwrap_or("not_started"),
                        c.get("notesMd").and_then(|v| v.as_str()),
                        c.get("summaryMd").and_then(|v| v.as_str()),
                        c.get("formulasMd").and_then(|v| v.as_str()),
                        c.get("examplesMd").and_then(|v| v.as_str()),
                        ts,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
                *created.get_mut("contents").unwrap() =
                    json!(created["contents"].as_i64().unwrap_or(0) + 1);
            }
        }

        if let Some(exercises) = input.payload.get("exercises").and_then(|v| v.as_array()) {
            for e in exercises {
                let eid = new_id();
                let options = e.get("options").map(|v| v.to_string());
                conn.execute(
                    "INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, options_json, answer_md, solution_md, difficulty, tags, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![
                        eid,
                        e.get("subjectId").and_then(|v| v.as_str()),
                        e.get("contentId").and_then(|v| v.as_str()),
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
                *created.get_mut("exercises").unwrap() =
                    json!(created["exercises"].as_i64().unwrap_or(0) + 1);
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
                        t.get("subjectId").and_then(|v| v.as_str()),
                        t.get("contentId").and_then(|v| v.as_str()),
                        ts,
                        ts
                    ],
                )
                .map_err(|e| e.to_string())?;
                *created.get_mut("tasks").unwrap() =
                    json!(created["tasks"].as_i64().unwrap_or(0) + 1);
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
                    let front = fc
                        .get("frontMd")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let back = fc.get("backMd").and_then(|v| v.as_str()).unwrap_or("");
                    if front.is_empty() || back.is_empty() {
                        continue;
                    }
                    conn.execute(
                        "INSERT INTO flashcards (id, deck_id, front_md, back_md, extra_md, tags, subject_id, content_id,
                         ease_factor, interval_days, repetitions, lapses, due_at, last_reviewed_at, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, 2.5, 0, 0, 0, ?8, NULL, ?8, ?8)",
                        params![
                            new_id(),
                            deck_id,
                            front,
                            back,
                            fc.get("tags").and_then(|v| v.as_str()),
                            fc.get("subjectId").and_then(|v| v.as_str()),
                            fc.get("contentId").and_then(|v| v.as_str()),
                            ts
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    *created.get_mut("flashcards").unwrap() =
                        json!(created["flashcards"].as_i64().unwrap_or(0) + 1);
                }
            }
        }

        Ok(json!({
            "importId": import_id,
            "status": "applied",
            "created": created,
            "summary": summarize_payload(&input.payload)
        }))
    })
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

fn summarize_payload(payload: &Value) -> Value {
    json!({
        "subjects": payload.get("subjects").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "contents": payload.get("contents").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "exercises": payload.get("exercises").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "flashcards": payload.get("flashcards").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
        "tasks": payload.get("tasks").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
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

#[tauri::command]
pub fn save_text_file(path: String, contents: String) -> Result<(), String> {
    let mut file = fs::File::create(&path).map_err(|e| e.to_string())?;
    file.write_all(contents.as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(())
}
