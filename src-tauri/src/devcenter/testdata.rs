//! Test Data Generator: cria dados acadêmicos FICTÍCIOS no banco do Atlas Test para avaliar
//! desempenho e estabilidade.
//!
//! - Todo título começa com "[TESTE]" e todo ID gerado é registrado em `generated_records`
//!   (devcenter.db) ANTES de ser gravado no banco acadêmico.
//! - A remoção apaga somente IDs registrados. Se algum registro criado manualmente depender de
//!   um registro fictício (ex.: um conteúdo seu dentro de uma disciplina fictícia), a remoção é
//!   recusada e a interface mostra quais tabelas impedem — nada é apagado pela metade.
//! - Atividade feita SOBRE dados fictícios (tentativas, revisões, vínculos) sai junto pelas
//!   chaves estrangeiras `ON DELETE CASCADE` do próprio esquema.

use super::{logs, now, DevState};
use crate::db::DbState;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::BTreeMap;
use uuid::Uuid;

pub const PREFIX: &str = "[TESTE]";

#[derive(Debug, Clone, Copy)]
pub struct Volume {
    pub courses: usize,
    pub semesters_per_course: usize,
    pub subjects_per_course: usize,
    pub units_per_subject: usize,
    pub contents_per_unit: usize,
    pub exercises_per_content: usize,
    pub cards_per_deck: usize,
    pub simulados: usize,
    pub mind_maps: usize,
    pub doubts: usize,
    pub library: usize,
}

pub fn volume(name: &str) -> Result<Volume, String> {
    Ok(match name {
        "pequeno" => Volume {
            courses: 1, semesters_per_course: 2, subjects_per_course: 3, units_per_subject: 2,
            contents_per_unit: 3, exercises_per_content: 1, cards_per_deck: 5, simulados: 2,
            mind_maps: 2, doubts: 4, library: 3,
        },
        "medio" => Volume {
            courses: 2, semesters_per_course: 2, subjects_per_course: 5, units_per_subject: 4,
            contents_per_unit: 5, exercises_per_content: 2, cards_per_deck: 15, simulados: 6,
            mind_maps: 6, doubts: 15, library: 10,
        },
        "grande" => Volume {
            courses: 4, semesters_per_course: 2, subjects_per_course: 10, units_per_subject: 6,
            contents_per_unit: 8, exercises_per_content: 2, cards_per_deck: 30, simulados: 20,
            mind_maps: 20, doubts: 60, library: 40,
        },
        other => return Err(format!("Volume desconhecido: {other}")),
    })
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Batch {
    pub id: String,
    pub volume: String,
    pub created_at: String,
    pub counts: BTreeMap<String, usize>,
    pub duration_ms: Option<u128>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveOutcome {
    pub removed: BTreeMap<String, usize>,
    /// Tabelas com registros manuais que dependem dos fictícios (remoção recusada).
    pub blocked_by: BTreeMap<String, i64>,
}

type Rec = (&'static str, String);

/// Plano de inserção: só gera IDs e valores; nada é gravado aqui.
struct Plan {
    records: Vec<Rec>,
    sql: Vec<(String, Vec<rusqlite::types::Value>)>,
}

fn v<T: Into<rusqlite::types::Value>>(x: T) -> rusqlite::types::Value {
    x.into()
}

fn null() -> rusqlite::types::Value {
    rusqlite::types::Value::Null
}

fn plan(vol: Volume, seed: &str) -> Plan {
    let ts = now();
    let mut p = Plan { records: Vec::new(), sql: Vec::new() };
    let mut push = |table: &'static str, id: &str, sql: &str, args: Vec<rusqlite::types::Value>| {
        p.records.push((table, id.to_string()));
        p.sql.push((sql.to_string(), args));
    };
    let mut all_contents: Vec<(String, String, String, String, String)> = Vec::new(); // (course, subject, unit, content, title)
    let mut all_subjects: Vec<String> = Vec::new();
    for c in 0..vol.courses {
        let course = Uuid::new_v4().to_string();
        push(
            "courses",
            &course,
            "INSERT INTO courses (id, name, description, kind, archived, created_at, updated_at) VALUES (?1, ?2, ?3, 'formal', 0, ?4, ?4)",
            vec![v(course.clone()), v(format!("{PREFIX} Curso fictício {} ({seed})", c + 1)), v("Gerado pelo Developer Center.".to_string()), v(ts.clone())],
        );
        let mut semesters = Vec::new();
        for s in 0..vol.semesters_per_course {
            let sem = Uuid::new_v4().to_string();
            push(
                "semesters",
                &sem,
                "INSERT INTO semesters (id, course_id, name, archived, created_at, updated_at) VALUES (?1, ?2, ?3, 0, ?4, ?4)",
                vec![v(sem.clone()), v(course.clone()), v(format!("{PREFIX} Semestre {}", s + 1)), v(ts.clone())],
            );
            semesters.push(sem);
        }
        for s in 0..vol.subjects_per_course {
            let subject = Uuid::new_v4().to_string();
            let sem = semesters.get(s % semesters.len().max(1)).cloned();
            push(
                "subjects",
                &subject,
                "INSERT INTO subjects (id, course_id, semester_id, name, code, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 'active', ?6, ?6)",
                vec![v(subject.clone()), v(course.clone()), sem.map(v).unwrap_or_else(null), v(format!("{PREFIX} Disciplina {}.{}", c + 1, s + 1)), v(format!("TST{:03}", s + 1)), v(ts.clone())],
            );
            all_subjects.push(subject.clone());
            for u in 0..vol.units_per_subject {
                let unit = Uuid::new_v4().to_string();
                push(
                    "units",
                    &unit,
                    "INSERT INTO units (id, subject_id, name, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                    vec![v(unit.clone()), v(subject.clone()), v(format!("{PREFIX} Unidade {}", u + 1)), v(u as i64), v(ts.clone())],
                );
                for k in 0..vol.contents_per_unit {
                    let content = Uuid::new_v4().to_string();
                    let title = format!("{PREFIX} Conteúdo {}.{}.{}", s + 1, u + 1, k + 1);
                    let notes = format!(
                        "## {title}\n\nAnotação fictícia para teste de desempenho. Conceito central: a taxa de variação média entre dois pontos.\n\n- Item A\n- Item B\n\n$$f'(x) = \\lim_{{h \\to 0}} \\frac{{f(x+h)-f(x)}}{{h}}$$\n"
                    );
                    push(
                        "contents",
                        &content,
                        "INSERT INTO contents (id, subject_id, unit_id, title, difficulty, priority, mastery, notes_md, summary_md, position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'not_started', ?7, ?8, ?9, ?10, ?10)",
                        vec![v(content.clone()), v(subject.clone()), v(unit.clone()), v(title.clone()), v(((k % 5) + 1) as i64), v(((u % 5) + 1) as i64), v(notes), v("Resumo fictício.".to_string()), v(k as i64), v(ts.clone())],
                    );
                    for e in 0..vol.exercises_per_content {
                        let ex = Uuid::new_v4().to_string();
                        push(
                            "exercises",
                            &ex,
                            "INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, answer_md, difficulty, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 'discursive', ?6, 3, ?7, ?7)",
                            vec![v(ex.clone()), v(subject.clone()), v(content.clone()), v(format!("{PREFIX} Exercício {}", e + 1)), v("Explique o conceito central deste conteúdo fictício.".to_string()), v("Resposta fictícia.".to_string()), v(ts.clone())],
                        );
                    }
                    all_contents.push((course.clone(), subject.clone(), unit.clone(), content, title));
                }
            }
            let deck = Uuid::new_v4().to_string();
            push(
                "flashcard_decks",
                &deck,
                "INSERT INTO flashcard_decks (id, name, description, subject_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                vec![v(deck.clone()), v(format!("{PREFIX} Baralho {}.{}", c + 1, s + 1)), v("Fictício".to_string()), v(subject.clone()), v(ts.clone())],
            );
            for f in 0..vol.cards_per_deck {
                let card = Uuid::new_v4().to_string();
                push(
                    "flashcards",
                    &card,
                    "INSERT INTO flashcards (id, deck_id, front_md, back_md, subject_id, due_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?6)",
                    vec![v(card.clone()), v(deck.clone()), v(format!("{PREFIX} Pergunta {}", f + 1)), v(format!("Resposta fictícia {}", f + 1)), v(subject.clone()), v(ts.clone())],
                );
            }
        }
    }
    for i in 0..vol.simulados {
        let id = Uuid::new_v4().to_string();
        let total = 10 + (i % 5) as i64;
        let correct = total / 2 + (i % 3) as i64;
        push(
            "simulado_runs",
            &id,
            "INSERT INTO simulado_runs (id, title, config_json, result_json, score, total, correct, duration_sec, finished_at, created_at) VALUES (?1, ?2, '{\"source\":\"devcenter\"}', '{}', ?3, ?4, ?5, ?6, ?7, ?7)",
            vec![v(id.clone()), v(format!("{PREFIX} Simulado {}", i + 1)), v(correct as f64 / total as f64 * 10.0), v(total), v(correct), v(600 + i as i64 * 30), v(ts.clone())],
        );
    }
    for i in 0..vol.mind_maps {
        let id = Uuid::new_v4().to_string();
        let subject = all_subjects.get(i % all_subjects.len().max(1)).cloned();
        let graph = serde_json::json!({
            "nodes": [
                {"id": "n1", "x": 120, "y": 120, "label": "Ideia central", "color": "#5b8def"},
                {"id": "n2", "x": 360, "y": 60, "label": "Ramo A", "color": "#7c5cff"},
                {"id": "n3", "x": 360, "y": 200, "label": "Ramo B", "color": "#7c5cff"}
            ],
            "edges": [{"id": "e1", "from": "n1", "to": "n2"}, {"id": "e2", "from": "n1", "to": "n3"}]
        });
        push(
            "mind_maps",
            &id,
            "INSERT INTO mind_maps (id, title, subject_id, graph_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            vec![v(id.clone()), v(format!("{PREFIX} Mapa mental {}", i + 1)), subject.map(v).unwrap_or_else(null), v(graph.to_string()), v(ts.clone())],
        );
    }
    for i in 0..vol.doubts {
        if all_contents.is_empty() {
            break;
        }
        let (course, subject, unit, content, _) = &all_contents[i % all_contents.len()];
        let id = Uuid::new_v4().to_string();
        push(
            "study_doubts",
            &id,
            "INSERT INTO study_doubts (id, course_id, subject_id, unit_id, content_id, section, selected_text, question, priority, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 'notes', ?6, ?7, 3, 'pending', ?8, ?8)",
            vec![v(id.clone()), v(course.clone()), v(subject.clone()), v(unit.clone()), v(content.clone()), v("taxa de variação média".to_string()), v(format!("{PREFIX} Dúvida fictícia {}", i + 1)), v(ts.clone())],
        );
    }
    for i in 0..vol.library {
        let id = Uuid::new_v4().to_string();
        let subject = all_subjects.get(i % all_subjects.len().max(1)).cloned();
        push(
            "library_items",
            &id,
            "INSERT INTO library_items (id, title, kind, url, subject_id, category, created_at, updated_at) VALUES (?1, ?2, 'link', ?3, ?4, 'teste', ?5, ?5)",
            vec![v(id.clone()), v(format!("{PREFIX} Material {}", i + 1)), v(format!("https://example.com/atlas-teste/{}", i + 1)), subject.map(v).unwrap_or_else(null), v(ts.clone())],
        );
    }
    p
}

fn counts_of(records: &[Rec]) -> BTreeMap<String, usize> {
    let mut m = BTreeMap::new();
    for (t, _) in records {
        *m.entry(t.to_string()).or_insert(0) += 1;
    }
    m
}

/// Gera e grava. Ordem: registra os IDs no devcenter.db, depois grava o banco acadêmico numa
/// única transação. Se a gravação acadêmica falhar, o lote rastreado é desfeito.
pub fn generate(academic: &Connection, dev: &Connection, volume_name: &str) -> Result<Batch, String> {
    let vol = volume(volume_name)?;
    let t0 = std::time::Instant::now();
    let batch_id = Uuid::new_v4().to_string();
    let seed = batch_id[..6].to_string();
    let p = plan(vol, &seed);
    let counts = counts_of(&p.records);
    let created = now();
    {
        let tx = dev.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO generated_batches (id, volume, created_at, counts_json) VALUES (?1, ?2, ?3, ?4)",
            params![batch_id, volume_name, created, serde_json::to_string(&counts).unwrap_or_default()],
        )
        .map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare("INSERT INTO generated_records (batch_id, table_name, record_id) VALUES (?1, ?2, ?3)")
                .map_err(|e| e.to_string())?;
            for (t, id) in &p.records {
                stmt.execute(params![batch_id, t, id]).map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
    }
    let write = (|| -> Result<(), String> {
        let tx = academic.unchecked_transaction().map_err(|e| e.to_string())?;
        for (sql, args) in &p.sql {
            tx.execute(sql, rusqlite::params_from_iter(args.iter()))
                .map_err(|e| format!("Falha ao gerar dados fictícios: {e}"))?;
        }
        tx.commit().map_err(|e| e.to_string())
    })();
    if let Err(e) = write {
        let _ = dev.execute("DELETE FROM generated_batches WHERE id = ?1", params![batch_id]);
        return Err(e);
    }
    Ok(Batch { id: batch_id, volume: volume_name.into(), created_at: created, counts, duration_ms: Some(t0.elapsed().as_millis()) })
}

pub fn list_batches(dev: &Connection) -> Result<Vec<Batch>, String> {
    let mut stmt = dev
        .prepare("SELECT id, volume, created_at, counts_json FROM generated_batches ORDER BY created_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let counts: String = r.get(3)?;
            Ok(Batch {
                id: r.get(0)?,
                volume: r.get(1)?,
                created_at: r.get(2)?,
                counts: serde_json::from_str(&counts).unwrap_or_default(),
                duration_ms: None,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// Registros manuais que dependem de registros fictícios: (tabela, coluna id, [(coluna, tabela-pai)]).
const DEPENDENTS: &[(&str, &[(&str, &str)])] = &[
    ("semesters", &[("course_id", "courses")]),
    ("subjects", &[("course_id", "courses"), ("semester_id", "semesters")]),
    ("units", &[("subject_id", "subjects")]),
    ("contents", &[("subject_id", "subjects"), ("unit_id", "units")]),
    ("exercises", &[("subject_id", "subjects"), ("content_id", "contents")]),
    ("flashcard_decks", &[("subject_id", "subjects"), ("content_id", "contents")]),
    ("flashcards", &[("deck_id", "flashcard_decks"), ("subject_id", "subjects"), ("content_id", "contents")]),
    ("study_doubts", &[("course_id", "courses"), ("subject_id", "subjects"), ("unit_id", "units"), ("content_id", "contents")]),
    ("library_items", &[("course_id", "courses"), ("subject_id", "subjects"), ("unit_id", "units"), ("content_id", "contents")]),
    ("mind_maps", &[("subject_id", "subjects"), ("content_id", "contents")]),
    ("assessments", &[("subject_id", "subjects")]),
    ("grade_entries", &[("subject_id", "subjects")]),
    ("tasks", &[("subject_id", "subjects"), ("content_id", "contents")]),
];

/// Ordem de exclusão (folhas primeiro).
const DELETE_ORDER: &[&str] = &[
    "flashcards", "flashcard_decks", "exercises", "study_doubts", "mind_maps", "library_items",
    "simulado_runs", "contents", "units", "subjects", "semesters", "courses",
];

pub fn remove(academic: &Connection, dev: &Connection, batch_id: Option<&str>) -> Result<RemoveOutcome, String> {
    let mut stmt = dev
        .prepare(
            "SELECT table_name, record_id FROM generated_records WHERE (?1 IS NULL OR batch_id = ?1)",
        )
        .map_err(|e| e.to_string())?;
    let recs: Vec<(String, String)> = stmt
        .query_map(params![batch_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut out = RemoveOutcome { removed: BTreeMap::new(), blocked_by: BTreeMap::new() };
    if recs.is_empty() {
        return Ok(out);
    }
    let tx = academic.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute_batch(
        "CREATE TEMP TABLE IF NOT EXISTS _atlas_gen (table_name TEXT NOT NULL, record_id TEXT NOT NULL);
         DELETE FROM _atlas_gen;",
    )
    .map_err(|e| e.to_string())?;
    {
        let mut ins = tx
            .prepare("INSERT INTO _atlas_gen (table_name, record_id) VALUES (?1, ?2)")
            .map_err(|e| e.to_string())?;
        for (t, id) in &recs {
            ins.execute(params![t, id]).map_err(|e| e.to_string())?;
        }
    }
    for (table, fks) in DEPENDENTS {
        let cond = fks
            .iter()
            .map(|(col, parent)| {
                format!("{col} IN (SELECT record_id FROM _atlas_gen WHERE table_name = '{parent}')")
            })
            .collect::<Vec<_>>()
            .join(" OR ");
        let sql = format!(
            "SELECT COUNT(*) FROM {table} WHERE ({cond}) AND id NOT IN (SELECT record_id FROM _atlas_gen WHERE table_name = '{table}')"
        );
        let n: i64 = tx.query_row(&sql, [], |r| r.get(0)).map_err(|e| e.to_string())?;
        if n > 0 {
            out.blocked_by.insert(table.to_string(), n);
        }
    }
    if !out.blocked_by.is_empty() {
        let _ = tx.execute_batch("DELETE FROM _atlas_gen;");
        drop(tx); // rollback: nada apagado
        return Ok(out);
    }
    for table in DELETE_ORDER {
        let n = tx
            .execute(
                &format!("DELETE FROM {table} WHERE id IN (SELECT record_id FROM _atlas_gen WHERE table_name = '{table}')"),
                [],
            )
            .map_err(|e| e.to_string())?;
        if n > 0 {
            out.removed.insert(table.to_string(), n);
        }
    }
    tx.execute_batch("DELETE FROM _atlas_gen;").map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    match batch_id {
        Some(b) => dev.execute("DELETE FROM generated_batches WHERE id = ?1", params![b]),
        None => dev.execute("DELETE FROM generated_batches", []),
    }
    .map_err(|e| e.to_string())?;
    Ok(out)
}

fn academic_guard(app: &tauri::AppHandle) -> Result<(), String> {
    let p = crate::db::db_path(app)?;
    let base = tauri::Manager::path(app).app_data_dir().map_err(|e| e.to_string())?;
    super::guard_test_db_dir(&base, p.parent().ok_or("Diretório inválido")?, &app.config().identifier)
}

#[tauri::command]
pub fn dev_testdata_generate(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbState>,
    dev: tauri::State<'_, DevState>,
    volume: String,
) -> Result<Batch, String> {
    academic_guard(&app)?;
    let devc = dev.conn();
    let b = crate::db::with_db(&db, |academic| generate(academic, &devc, &volume))?;
    let total: usize = b.counts.values().sum();
    logs::insert(
        &devc,
        "INFO",
        "testdata",
        "devcenter",
        &format!("Dados fictícios gerados ({}): {total} registros em {} ms", b.volume, b.duration_ms.unwrap_or(0)),
        None,
    );
    Ok(b)
}

#[tauri::command]
pub fn dev_testdata_batches(dev: tauri::State<'_, DevState>) -> Result<Vec<Batch>, String> {
    list_batches(&dev.conn())
}

#[tauri::command]
pub fn dev_testdata_remove(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbState>,
    dev: tauri::State<'_, DevState>,
    batch_id: Option<String>,
    confirm: bool,
) -> Result<RemoveOutcome, String> {
    if !confirm {
        return Err("Confirme a remoção dos dados fictícios.".into());
    }
    academic_guard(&app)?;
    let devc = dev.conn();
    let out = crate::db::with_db(&db, |academic| remove(academic, &devc, batch_id.as_deref()))?;
    if out.blocked_by.is_empty() {
        let total: usize = out.removed.values().sum();
        logs::insert(&devc, "INFO", "testdata", "devcenter", &format!("{total} registros fictícios removidos"), None);
    } else {
        logs::insert(
            &devc,
            "WARNING",
            "testdata",
            "devcenter",
            &format!("Remoção de dados fictícios recusada: registros manuais dependem deles ({:?})", out.blocked_by),
            None,
        );
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (Connection, Connection) {
        let academic = Connection::open_in_memory().unwrap();
        academic.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        crate::db::run_migrations(&academic).unwrap();
        let dev = Connection::open_in_memory().unwrap();
        dev.execute_batch(super::super::SCHEMA).unwrap();
        (academic, dev)
    }

    fn count(c: &Connection, table: &str) -> i64 {
        c.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn generate_then_remove_only_generated_records() {
        let (a, d) = setup();
        // Registro manual pré-existente.
        a.execute("INSERT INTO courses (id, name, kind, archived, created_at, updated_at) VALUES ('manual', 'Meu curso', 'formal', 0, 'x', 'x')", []).unwrap();
        let b = generate(&a, &d, "pequeno").unwrap();
        assert_eq!(b.counts["courses"], 1);
        assert_eq!(b.counts["contents"], 3 * 2 * 3);
        assert_eq!(count(&a, "courses"), 2);
        let names: Vec<String> = a
            .prepare("SELECT title FROM contents").unwrap()
            .query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        assert!(names.iter().all(|n| n.starts_with(PREFIX)));
        let out = remove(&a, &d, Some(&b.id)).unwrap();
        assert!(out.blocked_by.is_empty());
        assert_eq!(out.removed["contents"], 18);
        assert_eq!(count(&a, "courses"), 1, "curso manual preservado");
        assert_eq!(count(&a, "contents"), 0);
        assert_eq!(count(&a, "flashcards"), 0);
        assert_eq!(list_batches(&d).unwrap().len(), 0);
    }

    #[test]
    fn removal_is_refused_when_manual_records_depend_on_fake_ones() {
        let (a, d) = setup();
        let b = generate(&a, &d, "pequeno").unwrap();
        let subject: String = a.query_row("SELECT id FROM subjects LIMIT 1", [], |r| r.get(0)).unwrap();
        a.execute(
            "INSERT INTO contents (id, subject_id, title, created_at, updated_at) VALUES ('meu', ?1, 'Meu conteúdo real', 'x', 'x')",
            [&subject],
        )
        .unwrap();
        let before = count(&a, "contents");
        let out = remove(&a, &d, Some(&b.id)).unwrap();
        assert_eq!(out.blocked_by.get("contents"), Some(&1));
        assert!(out.removed.is_empty());
        assert_eq!(count(&a, "contents"), before, "nada apagado");
        assert_eq!(list_batches(&d).unwrap().len(), 1, "lote continua rastreado");
    }

    #[test]
    fn activity_on_fake_data_goes_with_it() {
        let (a, d) = setup();
        let b = generate(&a, &d, "pequeno").unwrap();
        let ex: String = a.query_row("SELECT id FROM exercises LIMIT 1", [], |r| r.get(0)).unwrap();
        a.execute(
            "INSERT INTO exercise_attempts (id, exercise_id, is_correct, created_at) VALUES ('t1', ?1, 0, 'x')",
            [&ex],
        )
        .unwrap();
        let out = remove(&a, &d, Some(&b.id)).unwrap();
        assert!(out.blocked_by.is_empty());
        assert_eq!(count(&a, "exercise_attempts"), 0);
    }

    #[test]
    fn unknown_volume_is_rejected() {
        let (a, d) = setup();
        assert!(generate(&a, &d, "gigante").is_err());
        assert_eq!(count(&a, "courses"), 0);
    }
}
