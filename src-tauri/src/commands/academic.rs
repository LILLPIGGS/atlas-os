use crate::db::{
    log_activity, new_id, now, with_db, Assessment, Content, Course, DbState, Semester, Subject,
    Unit,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

const UNIT_COLS: &str = "id, subject_id, name, description, objectives_md, position, created_at, updated_at, deleted_at";
const CONTENT_COLS: &str = "id, subject_id, unit_id, title, description, difficulty, priority, position, mastery, confidence,
                    notes_md, summary_md, formulas_md, examples_md,
                    notes_ai_md, summary_ai_md, formulas_ai_md, examples_ai_md,
                    last_reviewed_at, created_at, updated_at, deleted_at";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CourseInput {
    pub name: String,
    pub description: Option<String>,
    pub kind: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SemesterInput {
    pub course_id: String,
    pub name: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectInput {
    pub course_id: String,
    pub semester_id: Option<String>,
    pub name: String,
    pub code: Option<String>,
    pub professor: Option<String>,
    pub syllabus: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnitInput {
    pub subject_id: String,
    pub name: String,
    pub description: Option<String>,
    pub objectives_md: Option<String>,
    pub position: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentInput {
    pub subject_id: String,
    pub unit_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub difficulty: Option<i64>,
    pub priority: Option<i64>,
    pub mastery: Option<String>,
    pub confidence: Option<i64>,
    pub notes_md: Option<String>,
    pub summary_md: Option<String>,
    pub formulas_md: Option<String>,
    pub examples_md: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssessmentInput {
    pub subject_id: String,
    pub title: String,
    pub kind: String,
    pub due_date: Option<String>,
    pub weight: Option<f64>,
    pub max_score: Option<f64>,
    pub score: Option<f64>,
    pub notes: Option<String>,
}

fn map_course(row: &rusqlite::Row<'_>) -> rusqlite::Result<Course> {
    Ok(Course {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        kind: row.get(3)?,
        archived: row.get::<_, i64>(4)? != 0,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn map_semester(row: &rusqlite::Row<'_>) -> rusqlite::Result<Semester> {
    Ok(Semester {
        id: row.get(0)?,
        course_id: row.get(1)?,
        name: row.get(2)?,
        start_date: row.get(3)?,
        end_date: row.get(4)?,
        archived: row.get::<_, i64>(5)? != 0,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

fn map_subject(row: &rusqlite::Row<'_>) -> rusqlite::Result<Subject> {
    Ok(Subject {
        id: row.get(0)?,
        course_id: row.get(1)?,
        semester_id: row.get(2)?,
        name: row.get(3)?,
        code: row.get(4)?,
        professor: row.get(5)?,
        syllabus: row.get(6)?,
        color: row.get(7)?,
        status: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn map_unit(row: &rusqlite::Row<'_>) -> rusqlite::Result<Unit> {
    Ok(Unit {
        id: row.get(0)?,
        subject_id: row.get(1)?,
        name: row.get(2)?,
        description: row.get(3)?,
        objectives_md: row.get(4)?,
        position: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
        deleted_at: row.get(8)?,
    })
}

fn map_content(row: &rusqlite::Row<'_>) -> rusqlite::Result<Content> {
    Ok(Content {
        id: row.get(0)?,
        subject_id: row.get(1)?,
        unit_id: row.get(2)?,
        title: row.get(3)?,
        description: row.get(4)?,
        difficulty: row.get(5)?,
        priority: row.get(6)?,
        position: row.get(7)?,
        mastery: row.get(8)?,
        confidence: row.get(9)?,
        notes_md: row.get(10)?,
        summary_md: row.get(11)?,
        formulas_md: row.get(12)?,
        examples_md: row.get(13)?,
        notes_ai_md: row.get(14)?,
        summary_ai_md: row.get(15)?,
        formulas_ai_md: row.get(16)?,
        examples_ai_md: row.get(17)?,
        last_reviewed_at: row.get(18)?,
        created_at: row.get(19)?,
        updated_at: row.get(20)?,
        deleted_at: row.get(21)?,
    })
}

fn map_assessment(row: &rusqlite::Row<'_>) -> rusqlite::Result<Assessment> {
    Ok(Assessment {
        id: row.get(0)?,
        subject_id: row.get(1)?,
        title: row.get(2)?,
        kind: row.get(3)?,
        due_date: row.get(4)?,
        weight: row.get(5)?,
        max_score: row.get(6)?,
        score: row.get(7)?,
        notes: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

#[tauri::command]
pub fn list_courses(state: State<DbState>, include_archived: Option<bool>) -> Result<Vec<Course>, String> {
    with_db(&state, |conn| {
        let include = include_archived.unwrap_or(false);
        let sql = if include {
            "SELECT id, name, description, kind, archived, created_at, updated_at FROM courses ORDER BY name"
        } else {
            "SELECT id, name, description, kind, archived, created_at, updated_at FROM courses WHERE archived = 0 ORDER BY name"
        };
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], map_course)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_course(state: State<DbState>, input: CourseInput) -> Result<Course, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let kind = input.kind.unwrap_or_else(|| "formal".into());
        conn.execute(
            "INSERT INTO courses (id, name, description, kind, archived, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)",
            params![id, input.name, input.description, kind, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        log_activity(conn, "create", &format!("Curso criado: {}", input.name), Some("course"), Some(&id), None)?;
        conn.query_row(
            "SELECT id, name, description, kind, archived, created_at, updated_at FROM courses WHERE id = ?1",
            params![id],
            map_course,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_course(state: State<DbState>, id: String, input: CourseInput) -> Result<Course, String> {
    with_db(&state, |conn| {
        let ts = now();
        let kind = input.kind.unwrap_or_else(|| "formal".into());
        conn.execute(
            "UPDATE courses SET name = ?1, description = ?2, kind = ?3, updated_at = ?4 WHERE id = ?5",
            params![input.name, input.description, kind, ts, id],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, name, description, kind, archived, created_at, updated_at FROM courses WHERE id = ?1",
            params![id],
            map_course,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_course(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM courses WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn archive_course(state: State<DbState>, id: String, archived: bool) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "UPDATE courses SET archived = ?1, updated_at = ?2 WHERE id = ?3",
            params![archived as i64, now(), id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_semesters(state: State<DbState>, course_id: String) -> Result<Vec<Semester>, String> {
    with_db(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, course_id, name, start_date, end_date, archived, created_at, updated_at
                 FROM semesters WHERE course_id = ?1 ORDER BY start_date DESC, name",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![course_id], map_semester)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_semester(state: State<DbState>, input: SemesterInput) -> Result<Semester, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO semesters (id, course_id, name, start_date, end_date, archived, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
            params![id, input.course_id, input.name, input.start_date, input.end_date, ts, ts],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, course_id, name, start_date, end_date, archived, created_at, updated_at FROM semesters WHERE id = ?1",
            params![id],
            map_semester,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn archive_semester(state: State<DbState>, id: String, archived: bool) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute(
            "UPDATE semesters SET archived = ?1, updated_at = ?2 WHERE id = ?3",
            params![archived as i64, now(), id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_subjects(
    state: State<DbState>,
    course_id: Option<String>,
    status: Option<String>,
) -> Result<Vec<Subject>, String> {
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at FROM subjects WHERE 1=1",
        );
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(cid) = course_id {
            sql.push_str(" AND course_id = ?");
            values.push(Box::new(cid));
        }
        if let Some(st) = status {
            sql.push_str(" AND status = ?");
            values.push(Box::new(st));
        } else {
            sql.push_str(" AND status != 'archived'");
        }
        sql.push_str(" ORDER BY name");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_subject)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_subject(state: State<DbState>, id: String) -> Result<Option<Subject>, String> {
    with_db(&state, |conn| {
        conn.query_row(
            "SELECT id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at FROM subjects WHERE id = ?1",
            params![id],
            map_subject,
        )
        .optional()
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn create_subject(state: State<DbState>, input: SubjectInput) -> Result<Subject, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO subjects (id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'active', ?9, ?10)",
            params![
                id,
                input.course_id,
                input.semester_id,
                input.name,
                input.code,
                input.professor,
                input.syllabus,
                input.color,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "create",
            &format!("Disciplina criada: {}", input.name),
            Some("subject"),
            Some(&id),
            None,
        )?;
        conn.query_row(
            "SELECT id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at FROM subjects WHERE id = ?1",
            params![id],
            map_subject,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_subject(state: State<DbState>, id: String, input: SubjectInput) -> Result<Subject, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE subjects SET course_id = ?1, semester_id = ?2, name = ?3, code = ?4, professor = ?5, syllabus = ?6, color = ?7, updated_at = ?8 WHERE id = ?9",
            params![
                input.course_id,
                input.semester_id,
                input.name,
                input.code,
                input.professor,
                input.syllabus,
                input.color,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, course_id, semester_id, name, code, professor, syllabus, color, status, created_at, updated_at FROM subjects WHERE id = ?1",
            params![id],
            map_subject,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_subject(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM subjects WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_units(state: State<DbState>, subject_id: String) -> Result<Vec<Unit>, String> {
    with_db(&state, |conn| {
        let sql = format!(
            "SELECT {UNIT_COLS} FROM units WHERE subject_id = ?1 AND deleted_at IS NULL ORDER BY position, name"
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![subject_id], map_unit)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_unit(state: State<DbState>, id: String) -> Result<Option<Unit>, String> {
    with_db(&state, |conn| {
        let sql = format!("SELECT {UNIT_COLS} FROM units WHERE id = ?1 AND deleted_at IS NULL");
        conn.query_row(&sql, params![id], map_unit)
            .optional()
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn create_unit(state: State<DbState>, input: UnitInput) -> Result<Unit, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        let position = input.position.unwrap_or(0);
        conn.execute(
            "INSERT INTO units (id, subject_id, name, description, objectives_md, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                input.subject_id,
                input.name,
                input.description,
                input.objectives_md,
                position,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {UNIT_COLS} FROM units WHERE id = ?1");
        conn.query_row(&sql, params![id], map_unit)
            .map_err(|e| e.to_string())
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnitUpdateInput {
    name: String,
    description: Option<String>,
    objectives_md: Option<String>,
    position: Option<i64>,
}

fn update_unit_row(conn: &rusqlite::Connection, id: &str, input: UnitUpdateInput) -> Result<Unit, String> {
    conn.execute(
        "UPDATE units SET name = ?1, description = ?2, objectives_md = ?3,
         position = COALESCE(?4, position), updated_at = ?5
         WHERE id = ?6 AND deleted_at IS NULL",
        params![input.name, input.description, input.objectives_md, input.position, now(), id],
    )
    .map_err(|e| e.to_string())?;
    let sql = format!("SELECT {UNIT_COLS} FROM units WHERE id = ?1 AND deleted_at IS NULL");
    conn.query_row(&sql, params![id], map_unit).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_unit(state: State<DbState>, id: String, input: UnitUpdateInput) -> Result<Unit, String> {
    with_db(&state, |conn| update_unit_row(conn, &id, input))
}

#[tauri::command]
pub fn delete_unit(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE units SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_contents(
    state: State<DbState>,
    subject_id: Option<String>,
    mastery: Option<String>,
) -> Result<Vec<Content>, String> {
    with_db(&state, |conn| {
        let mut sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE deleted_at IS NULL");
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(sid) = subject_id {
            sql.push_str(" AND subject_id = ?");
            values.push(Box::new(sid));
        }
        if let Some(m) = mastery {
            sql.push_str(" AND mastery = ?");
            values.push(Box::new(m));
        }
        sql.push_str(" ORDER BY position ASC, priority DESC, title");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_content)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_content(state: State<DbState>, id: String) -> Result<Option<Content>, String> {
    with_db(&state, |conn| {
        let sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE id = ?1 AND deleted_at IS NULL");
        conn.query_row(&sql, params![id], map_content)
            .optional()
            .map_err(|e| e.to_string())
    })
}

/// Conteúdos novos ou movidos precisam pertencer a uma unidade ativa da mesma disciplina.
pub(crate) fn ensure_unit_in_subject(
    conn: &rusqlite::Connection,
    unit_id: &str,
    subject_id: &str,
    title: &str,
) -> Result<(), String> {
    let owner: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT subject_id, deleted_at FROM units WHERE id = ?1",
            params![unit_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    match owner {
        None => Err(format!("O conteúdo \"{title}\" aponta para uma unidade que não existe.")),
        Some((_, Some(_))) => Err(format!("O conteúdo \"{title}\" aponta para uma unidade que está na Lixeira.")),
        Some((owner, None)) if owner != subject_id => Err(format!(
            "O conteúdo \"{title}\" aponta para uma unidade de outra disciplina. Escolha uma unidade da disciplina de destino."
        )),
        Some(_) => Ok(()),
    }
}

#[tauri::command]
pub fn create_content(state: State<DbState>, input: ContentInput) -> Result<Content, String> {
    with_db(&state, |conn| {
        if let Some(uid) = &input.unit_id {
            ensure_unit_in_subject(conn, uid, &input.subject_id, &input.title)?;
        }
        let id = new_id();
        let ts = now();
        let next_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM contents WHERE subject_id = ?1 AND deleted_at IS NULL",
                params![input.subject_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        conn.execute(
            "INSERT INTO contents (id, subject_id, unit_id, title, description, difficulty, priority, position, mastery, confidence,
             notes_md, summary_md, formulas_md, examples_md, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![
                id,
                input.subject_id,
                input.unit_id,
                input.title,
                input.description,
                input.difficulty.unwrap_or(3),
                input.priority.unwrap_or(3),
                next_pos,
                input.mastery.unwrap_or_else(|| "not_started".into()),
                input.confidence,
                input.notes_md,
                input.summary_md,
                input.formulas_md,
                input.examples_md,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "create",
            &format!("Conteúdo criado: {}", input.title),
            Some("content"),
            Some(&id),
            None,
        )?;
        let sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE id = ?1");
        conn.query_row(&sql, params![id], map_content)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_content(state: State<DbState>, id: String, input: ContentInput) -> Result<Content, String> {
    with_db(&state, |conn| {
        if let Some(uid) = &input.unit_id {
            let unchanged: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM contents WHERE id = ?1 AND subject_id = ?2 AND unit_id = ?3)",
                    params![id, input.subject_id, uid],
                    |row| row.get(0),
                )
                .map_err(|e| e.to_string())?;
            if !unchanged {
                ensure_unit_in_subject(conn, uid, &input.subject_id, &input.title)?;
            }
        }
        let ts = now();
        conn.execute(
            "UPDATE contents SET subject_id = ?1, unit_id = ?2, title = ?3, description = ?4, difficulty = ?5,
             priority = ?6, mastery = ?7, confidence = ?8, notes_md = ?9, summary_md = ?10, formulas_md = ?11,
             examples_md = ?12, updated_at = ?13 WHERE id = ?14 AND deleted_at IS NULL",
            params![
                input.subject_id,
                input.unit_id,
                input.title,
                input.description,
                input.difficulty.unwrap_or(3),
                input.priority.unwrap_or(3),
                input.mastery.unwrap_or_else(|| "not_started".into()),
                input.confidence,
                input.notes_md,
                input.summary_md,
                input.formulas_md,
                input.examples_md,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        let sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE id = ?1");
        conn.query_row(&sql, params![id], map_content)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn save_content_notes(
    state: State<DbState>,
    id: String,
    notes_md: Option<String>,
    summary_md: Option<String>,
    formulas_md: Option<String>,
    examples_md: Option<String>,
) -> Result<Content, String> {
    with_db(&state, |conn| {
        save_content_notes_row(conn, &id, [notes_md, summary_md, formulas_md, examples_md])
    })
}

/// ATL-050: só confirma a gravação se uma linha ativa foi de fato alterada. Antes, um conteúdo na
/// Lixeira (ou inexistente) não era gravado, mas o comando devolvia o conteúdo como se tivesse salvo.
pub(crate) fn save_content_notes_row(
    conn: &rusqlite::Connection,
    id: &str,
    [notes_md, summary_md, formulas_md, examples_md]: [Option<String>; 4],
) -> Result<Content, String> {
    let ts = now();
    let changed = conn
        .execute(
            "UPDATE contents SET notes_md = COALESCE(?1, notes_md), summary_md = COALESCE(?2, summary_md),
             formulas_md = COALESCE(?3, formulas_md), examples_md = COALESCE(?4, examples_md), updated_at = ?5
             WHERE id = ?6 AND deleted_at IS NULL",
            params![notes_md, summary_md, formulas_md, examples_md, ts, id],
        )
        .map_err(|e| e.to_string())?;
    if changed == 0 {
        return Err(
            "As anotações não foram salvas: o conteúdo não existe mais ou está na Lixeira.".to_string(),
        );
    }
    let sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE id = ?1");
    conn.query_row(&sql, params![id], map_content)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_content_priority(state: State<DbState>, id: String, priority: i64) -> Result<Content, String> {
    with_db(&state, |conn| update_content_priority_row(conn, &id, priority))
}

fn update_content_priority_row(
    conn: &rusqlite::Connection,
    id: &str,
    priority: i64,
) -> Result<Content, String> {
    if !(1..=5).contains(&priority) {
        return Err("A prioridade precisa estar entre 1 e 5.".into());
    }
    // ATL-050: a alteração de prioridade nunca regrava um retrato antigo das anotações.
    let sql = format!(
        "UPDATE contents SET priority = ?1, updated_at = ?2
         WHERE id = ?3 AND deleted_at IS NULL RETURNING {CONTENT_COLS}"
    );
    conn.query_row(&sql, params![priority, now(), id], map_content)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_content_mastery(
    state: State<DbState>,
    id: String,
    mastery: String,
    confidence: Option<i64>,
) -> Result<Content, String> {
    with_db(&state, |conn| {
        let before: String = conn
            .query_row(
                "SELECT mastery FROM contents WHERE id = ?1 AND deleted_at IS NULL",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let ts = now();
        conn.execute(
            "UPDATE contents SET mastery = ?1, confidence = COALESCE(?2, confidence), last_reviewed_at = ?3, updated_at = ?4 WHERE id = ?5",
            params![mastery, confidence, ts, ts, id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO review_logs (id, content_id, mastery_before, mastery_after, confidence, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![new_id(), id, before, mastery, confidence, ts],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "review",
            &format!("Domínio atualizado: {mastery}"),
            Some("content"),
            Some(&id),
            None,
        )?;
        let sql = format!("SELECT {CONTENT_COLS} FROM contents WHERE id = ?1");
        conn.query_row(&sql, params![id], map_content)
            .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_content(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE contents SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

/// Reorders contents by id list (persists `position`).
#[tauri::command]
pub fn reorder_contents(state: State<DbState>, content_ids: Vec<String>) -> Result<(), String> {
    with_db(&state, |conn| {
        let ts = now();
        for (i, cid) in content_ids.iter().enumerate() {
            conn.execute(
                "UPDATE contents SET position = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                params![i as i64, ts, cid],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub entity_type: String,
    /// ATL-031: o frontend usa `entityId`. Antes o comando devolvia um objeto agrupado
    /// com `id`, e a Lixeira do desktop aparecia sempre vazia.
    pub entity_id: String,
    pub title: String,
    pub deleted_at: String,
    pub subject_id: Option<String>,
}

/// (tipo, tabela, coluna de título)
const TRASH_SOURCES: [(&str, &str, &str); 4] = [
    ("content", "contents", "title"),
    ("unit", "units", "name"),
    ("exercise", "exercises", "title"),
    ("library", "library_items", "title"),
];

pub(crate) fn list_trash_items(conn: &rusqlite::Connection) -> Result<Vec<TrashItem>, String> {
    let mut out = Vec::new();
    for (kind, table, title_col) in TRASH_SOURCES {
        let sql = format!(
            "SELECT id, {title_col}, deleted_at, subject_id FROM {table} WHERE deleted_at IS NOT NULL"
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(TrashItem {
                    entity_type: kind.into(),
                    entity_id: r.get(0)?,
                    title: r.get(1)?,
                    deleted_at: r.get(2)?,
                    subject_id: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
    }
    out.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    Ok(out)
}

#[tauri::command]
pub fn list_trash(state: State<DbState>) -> Result<Vec<TrashItem>, String> {
    with_db(&state, list_trash_items)
}

fn normalize_trash_entity(entity_type: &str) -> Result<&'static str, String> {
    match entity_type {
        "content" | "contents" => Ok("content"),
        "unit" | "units" => Ok("unit"),
        "exercise" | "exercises" => Ok("exercise"),
        "library" | "library_item" | "library_items" => Ok("library"),
        other => Err(format!("Tipo de lixeira não suportado: {other}")),
    }
}

fn trash_table(kind: &str) -> Result<&'static str, String> {
    TRASH_SOURCES
        .iter()
        .find(|(k, _, _)| *k == kind)
        .map(|(_, t, _)| *t)
        .ok_or_else(|| format!("Tipo de lixeira não suportado: {kind}"))
}

pub(crate) fn restore_trash_entity(
    conn: &rusqlite::Connection,
    entity_type: &str,
    id: &str,
) -> Result<(), String> {
    let kind = normalize_trash_entity(entity_type)?;
    let sql = format!(
        "UPDATE {} SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NOT NULL",
        trash_table(kind)?
    );
    let n = conn
        .execute(&sql, params![now(), id])
        .map_err(|e| e.to_string())?;
    if n == 0 {
        return Err("Item não encontrado na lixeira".into());
    }
    Ok(())
}

/// Exclusão definitiva — só a pedido explícito do usuário na Lixeira.
/// Materiais da biblioteca: o arquivo PDF em disco é preservado nesta fase.
pub(crate) fn purge_trash_entity(
    conn: &rusqlite::Connection,
    entity_type: &str,
    id: &str,
) -> Result<(), String> {
    let kind = normalize_trash_entity(entity_type)?;
    let table = trash_table(kind)?;
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    if kind == "library" {
        // knowledge_vectors não tem FK; páginas/segmentos/jobs saem por ON DELETE CASCADE.
        tx.execute(
            "DELETE FROM knowledge_vectors WHERE library_item_id = ?1
               AND EXISTS (SELECT 1 FROM library_items WHERE id = ?1 AND deleted_at IS NOT NULL)",
            params![id],
        )
        .map_err(|e| e.to_string())?;
    }
    let sql = format!("DELETE FROM {table} WHERE id = ?1 AND deleted_at IS NOT NULL");
    let n = tx.execute(&sql, params![id]).map_err(|e| e.to_string())?;
    if n == 0 {
        return Err("Item não encontrado na lixeira".into());
    }
    // 0.5.2.6: relações explícitas não têm FK (são polimórficas); somem junto com o material.
    if matches!(kind, "content" | "exercise") {
        super::study::unlink_all(&tx, kind, id)?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_trash_item(
    state: State<DbState>,
    entity_type: String,
    entity_id: String,
) -> Result<(), String> {
    with_db(&state, |conn| restore_trash_entity(conn, &entity_type, &entity_id))
}

#[tauri::command]
pub fn purge_trash_item(
    state: State<DbState>,
    entity_type: String,
    entity_id: String,
) -> Result<(), String> {
    with_db(&state, |conn| purge_trash_entity(conn, &entity_type, &entity_id))
}

#[cfg(test)]
mod trash_tests {
    use super::*;
    use crate::db::run_migrations;
    use rusqlite::Connection;

    fn db() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&c).unwrap();
        c
    }

    #[test]
    fn unit_edit_uses_the_frontend_shape_and_preserves_its_subject() {
        let c = db();
        c.execute_batch(
            "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('course', 'Curso', '1', '1');
             INSERT INTO subjects (id, course_id, name, created_at, updated_at)
               VALUES ('a', 'course', 'Química', '1', '1'), ('b', 'course', 'Física', '1', '1');
             INSERT INTO units (id, subject_id, name, created_at, updated_at)
               VALUES ('unit', 'a', 'Antiga', '1', '1');
             INSERT INTO contents (id, subject_id, unit_id, title, created_at, updated_at)
               VALUES ('legacy', 'b', 'unit', 'Legado', '1', '1');",
        )
        .unwrap();
        let input = serde_json::from_value(serde_json::json!({"name": "Nova", "objectivesMd": "Teste"})).unwrap();
        let unit = update_unit_row(&c, "unit", input).unwrap();
        assert_eq!((unit.subject_id.as_str(), unit.name.as_str()), ("a", "Nova"));
        assert!(ensure_unit_in_subject(&c, "unit", "a", "Válido").is_ok());
        assert!(ensure_unit_in_subject(&c, "unit", "b", "Inválido").unwrap_err().contains("outra disciplina"));
        let legacy: String = c.query_row("SELECT title FROM contents WHERE id = 'legacy'", [], |r| r.get(0)).unwrap();
        assert_eq!(legacy, "Legado");
    }

    #[test]
    fn atl050_notes_are_never_reported_saved_when_nothing_was_written() {
        let c = db();
        c.execute_batch(
            "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('course', 'Curso', '1', '1');
             INSERT INTO subjects (id, course_id, name, created_at, updated_at)
               VALUES ('a', 'course', 'Química', '1', '1');
             INSERT INTO contents (id, subject_id, title, notes_md, created_at, updated_at)
               VALUES ('vivo', 'a', 'Ativo', '<p>antes</p>', '1', '1'),
                      ('lixo', 'a', 'Na Lixeira', '<p>antes</p>', '1', '1');
             UPDATE contents SET deleted_at = '2026-12-03T10:00:00Z' WHERE id = 'lixo';",
        )
        .unwrap();
        let saved = save_content_notes_row(&c, "vivo", [Some("<p>novo</p>".into()), None, None, None]).unwrap();
        assert_eq!(saved.notes_md.as_deref(), Some("<p>novo</p>"));
        let err = save_content_notes_row(&c, "lixo", [Some("<p>novo</p>".into()), None, None, None]).unwrap_err();
        assert!(err.contains("Lixeira"), "{err}");
        let kept: String = c.query_row("SELECT notes_md FROM contents WHERE id = 'lixo'", [], |r| r.get(0)).unwrap();
        assert_eq!(kept, "<p>antes</p>");
        assert!(save_content_notes_row(&c, "nao-existe", [Some("x".into()), None, None, None]).is_err());

        let prioritized = update_content_priority_row(&c, "vivo", 5).unwrap();
        assert_eq!(prioritized.priority, 5);
        assert_eq!(prioritized.notes_md.as_deref(), Some("<p>novo</p>"));
        assert!(update_content_priority_row(&c, "vivo", 6).is_err());
        assert!(update_content_priority_row(&c, "lixo", 5).is_err());
    }

    #[test]
    fn atl031_library_item_goes_to_trash_and_restores_with_index() {
        let c = db();
        c.execute(
            "INSERT INTO library_items (id, title, kind, path, created_at, updated_at)
             VALUES ('lib-1', 'Apostila — Ligações químicas', 'pdf', 'x.pdf', '1', '1')",
            [],
        )
        .unwrap();
        c.execute(
            "INSERT INTO document_pages (id, library_item_id, page_number, text_content, char_count, extraction_method, processed_at)
             VALUES ('p1', 'lib-1', 1, 'ação e reação', 13, 'native', '1')",
            [],
        )
        .unwrap();
        c.execute(
            "UPDATE library_items SET deleted_at = '2026-12-02T10:00:00Z' WHERE id = 'lib-1'",
            [],
        )
        .unwrap();

        let items = list_trash_items(&c).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].entity_type, "library");
        assert_eq!(items[0].entity_id, "lib-1");
        let json = serde_json::to_value(&items).unwrap();
        assert!(json.is_array(), "contrato: lista de TrashItem");
        assert!(json[0].get("entityId").is_some() && json[0].get("deletedAt").is_some());

        restore_trash_entity(&c, "library", "lib-1").unwrap();
        assert!(list_trash_items(&c).unwrap().is_empty());
        let pages: i64 = c
            .query_row(
                "SELECT COUNT(*) FROM document_pages WHERE library_item_id = 'lib-1'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(pages, 1, "índice preservado após restaurar");
    }

    #[test]
    fn atl031_purge_only_affects_items_already_in_trash() {
        let c = db();
        c.execute(
            "INSERT INTO library_items (id, title, kind, created_at, updated_at) VALUES ('lib-2', 'Ativo', 'pdf', '1', '1')",
            [],
        )
        .unwrap();
        assert!(purge_trash_entity(&c, "library", "lib-2").is_err());
        let still: i64 = c
            .query_row("SELECT COUNT(*) FROM library_items", [], |r| r.get(0))
            .unwrap();
        assert_eq!(still, 1, "item ativo não pode ser excluído");
        assert!(c.is_autocommit());
    }

    #[test]
    fn atl031_unknown_types_are_rejected() {
        let c = db();
        assert!(restore_trash_entity(&c, "study_plan", "x").is_err());
        assert!(purge_trash_entity(&c, "drop table", "x").is_err());
    }
}

#[tauri::command]
pub fn list_assessments(
    state: State<DbState>,
    subject_id: Option<String>,
    upcoming_only: Option<bool>,
) -> Result<Vec<Assessment>, String> {
    with_db(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, subject_id, title, kind, due_date, weight, max_score, score, notes, created_at, updated_at
             FROM assessments WHERE 1=1",
        );
        let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
        if let Some(sid) = subject_id {
            sql.push_str(" AND subject_id = ?");
            values.push(Box::new(sid));
        }
        if upcoming_only.unwrap_or(false) {
            sql.push_str(" AND due_date IS NOT NULL AND date(due_date) >= date('now')");
        }
        sql.push_str(" ORDER BY due_date ASC NULLS LAST, title");
        let params_refs: Vec<&dyn rusqlite::ToSql> = values.iter().map(|v| v.as_ref()).collect();
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_refs.as_slice(), map_assessment)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_assessment(state: State<DbState>, input: AssessmentInput) -> Result<Assessment, String> {
    with_db(&state, |conn| {
        let id = new_id();
        let ts = now();
        conn.execute(
            "INSERT INTO assessments (id, subject_id, title, kind, due_date, weight, max_score, score, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                id,
                input.subject_id,
                input.title,
                input.kind,
                input.due_date,
                input.weight.unwrap_or(1.0),
                input.max_score.unwrap_or(10.0),
                input.score,
                input.notes,
                ts,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        log_activity(
            conn,
            "create",
            &format!("Avaliação criada: {}", input.title),
            Some("assessment"),
            Some(&id),
            None,
        )?;
        conn.query_row(
            "SELECT id, subject_id, title, kind, due_date, weight, max_score, score, notes, created_at, updated_at FROM assessments WHERE id = ?1",
            params![id],
            map_assessment,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn update_assessment(
    state: State<DbState>,
    id: String,
    input: AssessmentInput,
) -> Result<Assessment, String> {
    with_db(&state, |conn| {
        let ts = now();
        conn.execute(
            "UPDATE assessments SET subject_id = ?1, title = ?2, kind = ?3, due_date = ?4, weight = ?5,
             max_score = ?6, score = ?7, notes = ?8, updated_at = ?9 WHERE id = ?10",
            params![
                input.subject_id,
                input.title,
                input.kind,
                input.due_date,
                input.weight.unwrap_or(1.0),
                input.max_score.unwrap_or(10.0),
                input.score,
                input.notes,
                ts,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, subject_id, title, kind, due_date, weight, max_score, score, notes, created_at, updated_at FROM assessments WHERE id = ?1",
            params![id],
            map_assessment,
        )
        .map_err(|e| e.to_string())
    })
}

#[tauri::command]
pub fn delete_assessment(state: State<DbState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| {
        conn.execute("DELETE FROM assessments WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    })
}

#[tauri::command]
pub fn search_global(state: State<DbState>, query: String) -> Result<serde_json::Value, String> {
    with_db(&state, |conn| {
        let q = format!("%{}%", query.trim());
        let mut subjects = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, name FROM subjects WHERE name LIKE ?1 OR code LIKE ?1 LIMIT 10",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![q], |r| {
                    Ok(serde_json::json!({"id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "type": "subject"}))
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                subjects.push(row.map_err(|e| e.to_string())?);
            }
        }
        let mut contents = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title FROM contents WHERE deleted_at IS NULL AND (title LIKE ?1 OR description LIKE ?1 OR notes_md LIKE ?1) LIMIT 15",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![q], |r| {
                    Ok(serde_json::json!({"id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "type": "content"}))
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                contents.push(row.map_err(|e| e.to_string())?);
            }
        }
        let mut exercises = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, title FROM exercises WHERE deleted_at IS NULL AND (title LIKE ?1 OR stem_md LIKE ?1) LIMIT 10")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![q], |r| {
                    Ok(serde_json::json!({"id": r.get::<_, String>(0)?, "name": r.get::<_, String>(1)?, "type": "exercise"}))
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                exercises.push(row.map_err(|e| e.to_string())?);
            }
        }
        Ok(serde_json::json!({
            "subjects": subjects,
            "contents": contents,
            "exercises": exercises
        }))
    })
}
