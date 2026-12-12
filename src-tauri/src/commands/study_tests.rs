//! Testes do fluxo de estudo 0.5.2.6 (domínio, sessões, relações, navegação).
use super::*;
use crate::db::run_migrations;
use rusqlite::Connection;

fn db() -> Connection {
    let c = Connection::open_in_memory().unwrap();
    c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    run_migrations(&c).unwrap();
    seed(&c);
    c
}

/// Química › Polaridade › [c1 Eletronegatividade (pos 0), c2 Polaridade molecular (pos 1), c3 Geometria (pos 2)]
fn seed(c: &Connection) {
    c.execute_batch(
        "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('co', 'Curso', '1', '1');
         INSERT INTO subjects (id, course_id, name, created_at, updated_at) VALUES ('quim', 'co', 'Química', '1', '1');
         INSERT INTO units (id, subject_id, name, position, created_at, updated_at) VALUES ('u1', 'quim', 'Polaridade', 0, '1', '1');
         INSERT INTO contents (id, subject_id, unit_id, title, position, created_at, updated_at)
           VALUES ('c3', 'quim', 'u1', 'Geometria', 2, '1', '1'),
                  ('c1', 'quim', 'u1', 'Eletronegatividade', 0, '3', '3'),
                  ('c2', 'quim', 'u1', 'Polaridade molecular', 1, '2', '2');
         INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, created_at, updated_at)
           VALUES ('e1', 'quim', 'c1', 'Q1', '?', 'discursive', '1', '1'),
                  ('e2', 'quim', 'c1', 'Q2', '?', 'discursive', '1', '1'),
                  ('e3', 'quim', 'c2', 'Q3', '?', 'discursive', '1', '1');
         INSERT INTO flashcard_decks (id, name, content_id, created_at, updated_at) VALUES ('d1', 'Eletro', 'c1', '1', '1');
         INSERT INTO flashcards (id, deck_id, front_md, back_md, created_at, updated_at)
           VALUES ('f1', 'd1', 'F1', 'B1', '1', '1'), ('f2', 'd1', 'F2', 'B2', '1', '1'), ('f3', 'd1', 'F3', 'B3', '1', '1');",
    )
    .unwrap();
}

fn mastery(c: &Connection, id: &str) -> String {
    c.query_row("SELECT mastery FROM contents WHERE id = ?1", [id], |r| r.get(0)).unwrap()
}

fn set(c: &Connection, id: &str, m: &str) {
    c.execute("UPDATE contents SET mastery = ?1 WHERE id = ?2", [m, id]).unwrap();
}

fn ids(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| s.to_string()).collect()
}

fn ex(c: &Connection, s: &str, item: &str, ok: bool) -> SessionAnswerResult {
    record_answer(
        c,
        SessionAnswerInput { session_id: s.into(), item_id: item.into(), rating: None, is_correct: Some(ok), answer_given: None },
    )
    .unwrap()
}

fn card(c: &Connection, s: &str, item: &str, rating: &str) -> SessionAnswerResult {
    record_answer(
        c,
        SessionAnswerInput { session_id: s.into(), item_id: item.into(), rating: Some(rating.into()), is_correct: None, answer_given: None },
    )
    .unwrap()
}

// ---- regras puras ---------------------------------------------------------

#[test]
fn pure_rules_cover_every_case() {
    let t = |total, correct, wrong| SessionTally { total, correct, wrong };
    assert!(session_grants_mastery(t(3, 3, 0), false, false));
    assert!(!session_grants_mastery(t(3, 3, 0), true, false), "encerrada antes: não concede");
    assert!(!session_grants_mastery(t(3, 2, 1), false, false), "com erro: não concede");
    assert!(!session_grants_mastery(t(3, 2, 0), false, false), "item pulado: não concede");
    assert!(!session_grants_mastery(t(3, 0, 0), false, false), "tudo pulado: não concede");
    assert!(!session_grants_mastery(t(0, 0, 0), false, false), "sessão vazia: não concede");
    assert!(!session_grants_mastery(t(3, 3, 0), false, true), "erro em outra sessão depois do início");
    assert_eq!(t(5, 2, 1).skipped(), 2);
}

// ---- domínio por exercícios / flashcards ----------------------------------

#[test]
fn exercises_all_correct_grant_mastery_only_for_that_content() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    ex(&c, &s.id, "e1", true);
    ex(&c, &s.id, "e2", true);
    let sum = finish_session(&c, &s.id, false).unwrap();
    assert!(sum.granted_mastery);
    assert_eq!((sum.correct, sum.wrong, sum.skipped), (2, 0, 0));
    assert_eq!(mastery(&c, "c1"), "mastered");
    assert_eq!(mastery(&c, "c2"), "not_started", "outros conteúdos da unidade não mudam");
    let attempts: i64 = c.query_row("SELECT COUNT(*) FROM exercise_attempts", [], |r| r.get(0)).unwrap();
    assert_eq!(attempts, 2, "o histórico de desempenho é preservado");
}

#[test]
fn flashcards_all_correct_grant_mastery_with_any_positive_rating() {
    let c = db();
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    card(&c, &s.id, "f1", "hard");
    card(&c, &s.id, "f2", "good");
    card(&c, &s.id, "f3", "easy");
    assert!(finish_session(&c, &s.id, false).unwrap().granted_mastery);
    assert_eq!(mastery(&c, "c1"), "mastered");
    // SM-2 continua funcionando (as diferenças entre Difícil/Bom/Fácil são preservadas)
    let reps: i64 = c.query_row("SELECT SUM(repetitions) FROM flashcards", [], |r| r.get(0)).unwrap();
    assert_eq!(reps, 3);
}

#[test]
fn error_demotes_mastered_to_understood_immediately() {
    let c = db();
    set(&c, "c1", "mastered");
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    card(&c, &s.id, "f1", "good");
    let r = card(&c, &s.id, "f2", "again");
    assert_eq!(r.outcome, "wrong");
    assert_eq!(r.mastery_after.as_deref(), Some("understood"));
    // persistido antes mesmo de encerrar
    assert_eq!(mastery(&c, "c1"), "understood");
    let sum = finish_session(&c, &s.id, true).unwrap();
    assert!(!sum.granted_mastery);
    assert_eq!(mastery(&c, "c1"), "understood", "encerrar com erros não desfaz o rebaixamento");
}

#[test]
fn any_error_results_in_understood_even_from_lower_states() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1"])).unwrap();
    ex(&c, &s.id, "e1", false);
    assert_eq!(mastery(&c, "c1"), "understood");
}

#[test]
fn early_end_without_errors_keeps_existing_mastery_and_does_not_grant_new() {
    let c = db();
    // Exemplo do usuário: dominado por exercícios, revisão de 60 cartões, 10 certos, encerra.
    set(&c, "c1", "mastered");
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    card(&c, &s.id, "f1", "good");
    let sum = finish_session(&c, &s.id, true).unwrap();
    assert_eq!(sum.status, "ended_early");
    assert_eq!(mastery(&c, "c1"), "mastered");

    set(&c, "c2", "studying");
    let s2 = start_session(&c, "exercises", Some("c2"), &ids(&["e3"])).unwrap();
    let sum2 = finish_session(&c, &s2.id, true).unwrap();
    assert!(!sum2.granted_mastery);
    assert_eq!(mastery(&c, "c2"), "studying", "sessão incompleta não concede domínio");
}

#[test]
fn skipped_items_are_not_errors_and_all_skipped_is_not_success() {
    let c = db();
    set(&c, "c1", "studying");
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    card(&c, &s.id, "f1", "good"); // f2 e f3 pulados
    let sum = finish_session(&c, &s.id, false).unwrap();
    assert_eq!((sum.wrong, sum.skipped), (0, 2));
    assert!(!sum.granted_mastery);
    assert_eq!(mastery(&c, "c1"), "studying", "pular não rebaixa nem concede");

    let s2 = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2"])).unwrap();
    let sum2 = finish_session(&c, &s2.id, false).unwrap();
    assert_eq!(sum2.answered, 0);
    assert!(!sum2.granted_mastery, "pular tudo não é concluir com sucesso");
    let reviews: i64 = c.query_row("SELECT COUNT(*) FROM flashcard_reviews WHERE flashcard_id = 'f2'", [], |r| r.get(0)).unwrap();
    assert_eq!(reviews, 0, "cartão ignorado não recebe avaliação automática");
}

#[test]
fn empty_sessions_cannot_be_started() {
    let c = db();
    assert!(start_session(&c, "flashcards", Some("c1"), &[]).is_err());
    assert!(start_session(&c, "exercises", Some("c1"), &ids(&["nao-existe"])).is_err());
    assert!(start_session(&c, "outro", Some("c1"), &ids(&["e1"])).is_err());
}

#[test]
fn content_session_rejects_an_item_from_another_content() {
    let c = db();
    assert!(start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e3"])).is_err());
    let count: i64 = c.query_row("SELECT COUNT(*) FROM study_sessions", [], |r| r.get(0)).unwrap();
    assert_eq!(count, 0);
}

#[test]
fn a_closed_session_keeps_its_result_after_a_manual_mastery_change() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    ex(&c, &s.id, "e1", true);
    ex(&c, &s.id, "e2", true);
    assert!(finish_session(&c, &s.id, false).unwrap().granted_mastery);
    set(&c, "c1", "needs_review");
    assert_eq!(summarize(&c, &s.id, false).unwrap().mastery_after.as_deref(), Some("mastered"));
    assert_eq!(mastery(&c, "c1"), "needs_review");
}

#[test]
fn later_complete_clean_session_recovers_mastery() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    ex(&c, &s.id, "e1", false);
    finish_session(&c, &s.id, false).unwrap();
    assert_eq!(mastery(&c, "c1"), "understood");
    let s2 = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    for f in ["f1", "f2", "f3"] {
        card(&c, &s2.id, f, "good");
    }
    assert!(finish_session(&c, &s2.id, false).unwrap().granted_mastery);
    assert_eq!(mastery(&c, "c1"), "mastered");
}

#[test]
fn duplicate_answers_are_not_recorded_twice() {
    let c = db();
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1"])).unwrap();
    card(&c, &s.id, "f1", "good");
    let again = card(&c, &s.id, "f1", "again");
    assert!(again.duplicate);
    assert_eq!(again.outcome, "correct", "a primeira avaliação vale");
    let reviews: i64 = c.query_row("SELECT COUNT(*) FROM flashcard_reviews", [], |r| r.get(0)).unwrap();
    assert_eq!(reviews, 1);
    assert_eq!(mastery(&c, "c1"), "not_started");
}

#[test]
fn concurrent_session_error_blocks_mastery_of_older_clean_session() {
    let c = db();
    let a = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    let b = start_session(&c, "flashcards", Some("c1"), &ids(&["f1"])).unwrap();
    card(&c, &b.id, "f1", "again");
    ex(&c, &a.id, "e1", true);
    ex(&c, &a.id, "e2", true);
    let sum = finish_session(&c, &a.id, false).unwrap();
    assert!(!sum.granted_mastery, "um erro registrado depois do início de A impede o domínio por A");
    assert_eq!(mastery(&c, "c1"), "understood");
}

#[test]
fn session_context_wins_for_material_in_multiple_contents() {
    let c = db();
    // e3 pertence a c2, mas a sessão é de c1 (relacionado por link).
    link(&c, &LinkInput {
        source_type: "content".into(), source_id: "c1".into(),
        target_type: "exercise".into(), target_id: "e3".into(), relation: None, anchor: None,
    })
    .unwrap();
    set(&c, "c2", "mastered");
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e3"])).unwrap();
    ex(&c, &s.id, "e3", false);
    assert_eq!(mastery(&c, "c1"), "understood");
    assert_eq!(mastery(&c, "c2"), "mastered", "o conteúdo fora do contexto da sessão não muda");
}

#[test]
fn finished_sessions_reject_answers_and_finishing_twice_is_harmless() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1"])).unwrap();
    ex(&c, &s.id, "e1", true);
    finish_session(&c, &s.id, false).unwrap();
    assert!(record_answer(&c, SessionAnswerInput {
        session_id: s.id.clone(), item_id: "e1".into(), rating: None, is_correct: Some(false), answer_given: None,
    })
    .is_err());
    let again = finish_session(&c, &s.id, true).unwrap();
    assert_eq!(again.status, "completed");
    assert_eq!(mastery(&c, "c1"), "mastered");
}

#[test]
fn manual_mastery_change_still_possible_and_logged_history_kept() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1"])).unwrap();
    ex(&c, &s.id, "e1", true);
    finish_session(&c, &s.id, false).unwrap();
    set(&c, "c1", "needs_review"); // alteração manual
    assert_eq!(mastery(&c, "c1"), "needs_review");
    let logs: i64 = c.query_row("SELECT COUNT(*) FROM review_logs WHERE content_id = 'c1'", [], |r| r.get(0)).unwrap();
    assert!(logs >= 1);
}

#[test]
fn state_survives_reopening_the_database_file() {
    let dir = std::env::temp_dir().join(format!("atlas-study-{}", new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("atlas.db");
    let session_id;
    {
        let c = Connection::open(&path).unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&c).unwrap();
        seed(&c);
        set(&c, "c1", "mastered");
        let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2"])).unwrap();
        card(&c, &s.id, "f1", "again"); // erro e "fechar o app" sem encerrar
        session_id = s.id;
    }
    {
        let c = Connection::open(&path).unwrap();
        run_migrations(&c).unwrap();
        assert_eq!(mastery(&c, "c1"), "understood", "o erro foi persistido");
        let sum = summarize(&c, &session_id, false).unwrap();
        assert_eq!((sum.wrong, sum.answered, sum.status.as_str()), (1, 1, "active"));
    }
    let _ = std::fs::remove_dir_all(&dir);
}

// ---- relações ---------------------------------------------------------------

#[test]
fn related_materials_union_direct_and_explicit_links() {
    let c = db();
    c.execute_batch(
        "INSERT INTO mind_maps (id, title, content_id, graph_json, created_at, updated_at) VALUES ('m1', 'Mapa', NULL, '{}', '1', '1');",
    )
    .unwrap();
    let l = LinkInput {
        source_type: "mind_map".into(), source_id: "m1".into(),
        target_type: "content".into(), target_id: "c1".into(),
        relation: Some("covers".into()), anchor: Some(json!({"field": "notes", "heading": "Escala de Pauling"})),
    };
    let id1 = link(&c, &l).unwrap();
    let id2 = link(&c, &l).unwrap();
    assert_eq!(id1, id2, "relação idempotente, sem duplicar");
    let r = related_materials(&c, "c1").unwrap();
    assert_eq!(r["exerciseIds"].as_array().unwrap().len(), 2);
    assert_eq!(r["flashcardIds"].as_array().unwrap().len(), 3, "cartões herdam o conteúdo do baralho");
    assert_eq!(r["mindMaps"][0]["title"], "Mapa");
    let r2 = related_materials(&c, "c2").unwrap();
    assert_eq!(r2["exerciseIds"], json!(["e3"]));
    assert!(r2["flashcardIds"].as_array().unwrap().is_empty());
}

#[test]
fn links_are_validated_and_removed_with_the_material() {
    let c = db();
    let bad = LinkInput {
        source_type: "content".into(), source_id: "c1".into(),
        target_type: "exercise".into(), target_id: "fantasma".into(), relation: None, anchor: None,
    };
    assert!(link(&c, &bad).is_err());
    let invalid_type = LinkInput { target_type: "planeta".into(), target_id: "e1".into(), ..bad };
    assert!(link(&c, &invalid_type).is_err());
    link(&c, &LinkInput {
        source_type: "content".into(), source_id: "c2".into(),
        target_type: "exercise".into(), target_id: "e1".into(), relation: None, anchor: None,
    })
    .unwrap();
    c.execute("UPDATE exercises SET deleted_at = '1' WHERE id = 'e1'", []).unwrap();
    let r = related_materials(&c, "c2").unwrap();
    assert_eq!(r["exerciseIds"], json!(["e3"]), "material na Lixeira não aparece");
    super::super::academic::purge_trash_entity(&c, "exercise", "e1").unwrap();
    let n: i64 = c.query_row("SELECT COUNT(*) FROM material_links", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0, "a exclusão definitiva remove as relações");
}

// ---- navegação --------------------------------------------------------------

#[test]
fn neighbors_follow_registered_position_not_title_or_id() {
    let c = db();
    let first = content_neighbors(&c, "c1").unwrap();
    assert_eq!(first["previous"], Value::Null, "primeiro conteúdo: sem anterior");
    assert_eq!(first["next"]["id"], "c2");
    let mid = content_neighbors(&c, "c2").unwrap();
    assert_eq!((mid["previous"]["id"].as_str(), mid["next"]["id"].as_str()), (Some("c1"), Some("c3")));
    let last = content_neighbors(&c, "c3").unwrap();
    assert_eq!(last["next"], Value::Null, "último conteúdo: sem próximo");
    assert_eq!(last["total"], 3);
    c.execute("UPDATE contents SET deleted_at = '1' WHERE id = 'c2'", []).unwrap();
    assert_eq!(content_neighbors(&c, "c1").unwrap()["next"]["id"], "c3", "conteúdo na Lixeira é pulado");
}

// ---- migração -----------------------------------------------------------------

#[test]
fn migration_010_is_additive_and_recorded() {
    let c = db();
    // 011 (ATL-051) veio depois; a 010 continua registrada uma única vez.
    let v: i64 = c.query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0)).unwrap();
    assert_eq!(v, 11);
    // Reexecutar não falha nem duplica
    run_migrations(&c).unwrap();
    let n: i64 = c.query_row("SELECT COUNT(*) FROM schema_migrations WHERE version = 10", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 1);
}

#[test]
fn migration_011_keeps_legacy_attempts_and_reviews() {
    // Banco no estado da 010 com histórico avulso; a 011 só acrescenta colunas anuláveis.
    let c = Connection::open_in_memory().unwrap();
    c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    run_migrations(&c).unwrap();
    seed(&c);
    // Volta ao formato da 010 (sem as colunas) e grava histórico avulso nesse formato.
    c.execute_batch(
        "ALTER TABLE exercise_attempts DROP COLUMN session_id;
         ALTER TABLE flashcard_reviews DROP COLUMN session_id;
         DELETE FROM schema_migrations WHERE version = 11;
         INSERT INTO exercise_attempts (id, exercise_id, is_correct, created_at) VALUES ('a-old', 'e1', 0, '2026-01-01T00:00:00Z');
         INSERT INTO flashcard_reviews (id, flashcard_id, rating, created_at) VALUES ('r-old', 'f1', 'again', '2026-01-01T00:00:00Z');",
    )
    .unwrap();
    run_migrations(&c).unwrap();
    let v: i64 = c.query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0)).unwrap();
    assert_eq!(v, 11);
    let s: Option<String> = c.query_row("SELECT session_id FROM exercise_attempts WHERE id = 'a-old'", [], |r| r.get(0)).unwrap();
    let r: Option<String> = c.query_row("SELECT session_id FROM flashcard_reviews WHERE id = 'r-old'", [], |r| r.get(0)).unwrap();
    assert_eq!((s, r), (None, None), "registros antigos ficam como histórico avulso");
}

// ---- retomar sessão / releitura do resultado ---------------------------------

#[test]
fn session_detail_lists_answers_for_resuming_after_reload() {
    let c = db();
    let s = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2", "f3"])).unwrap();
    card(&c, &s.id, "f2", "good");
    card(&c, &s.id, "f1", "again");
    let d = session_detail(&c, &s.id).unwrap();
    assert_eq!(d.session.item_ids, ids(&["f1", "f2", "f3"]));
    assert_eq!(d.session.status, "active");
    let mut got: Vec<(String, String, Option<String>)> =
        d.answers.into_iter().map(|a| (a.item_id, a.outcome, a.rating)).collect();
    got.sort();
    assert_eq!(
        got,
        vec![
            ("f1".into(), "wrong".into(), Some("again".into())),
            ("f2".into(), "correct".into(), Some("good".into())),
        ]
    );
    assert!(session_detail(&c, "nao-existe").is_err());
}

#[test]
fn reread_summary_reports_granted_mastery_from_persisted_state() {
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    ex(&c, &s.id, "e1", true);
    ex(&c, &s.id, "e2", true);
    assert!(finish_session(&c, &s.id, false).unwrap().granted_mastery);
    // Reabrir a tela de resultado (ou o app) não pode dizer que o domínio não foi concedido.
    let again = summarize(&c, &s.id, false).unwrap();
    assert!(again.granted_mastery);
    assert_eq!(again.status, "completed");

    // Sessão encerrada antes do fim continua sem conceder na releitura.
    let s2 = start_session(&c, "exercises", Some("c2"), &ids(&["e3"])).unwrap();
    finish_session(&c, &s2.id, true).unwrap();
    assert!(!summarize(&c, &s2.id, false).unwrap().granted_mastery);
}

// ---- ATL-051: sessões simultâneas com material compartilhado ---------------

fn link_to(c: &Connection, content: &str, kind: &str, id: &str) {
    link(c, &LinkInput {
        source_type: "content".into(), source_id: content.into(),
        target_type: kind.into(), target_id: id.into(), relation: None, anchor: None,
    })
    .unwrap();
}

#[test]
fn atl051_error_in_other_context_does_not_block_mastery_of_direct_content() {
    // e3 pertence diretamente a c2 e também está associado a c1.
    let c = db();
    link_to(&c, "c1", "exercise", "e3");
    let s2 = start_session(&c, "exercises", Some("c2"), &ids(&["e3"])).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    let s1 = start_session(&c, "exercises", Some("c1"), &ids(&["e3"])).unwrap();
    // Na sessão de c1, e3 errado: o erro é de c1 (contexto da sessão).
    ex(&c, &s1.id, "e3", false);
    assert_eq!(mastery(&c, "c1"), "understood");
    // Na sessão de c2, tudo certo: c2 pode ser promovido.
    ex(&c, &s2.id, "e3", true);
    let sum2 = finish_session(&c, &s2.id, false).unwrap();
    assert!(sum2.granted_mastery, "erro atribuído a c1 não pode bloquear o domínio de c2");
    assert_eq!(mastery(&c, "c2"), "mastered");
    let sum1 = finish_session(&c, &s1.id, false).unwrap();
    assert!(!sum1.granted_mastery);
    assert_eq!(mastery(&c, "c1"), "understood");
}

#[test]
fn atl051_shared_flashcard_error_stays_in_its_session_context() {
    // f1 é do baralho de c1 e também está associado a c2.
    let c = db();
    link_to(&c, "c2", "flashcard", "f1");
    let s1 = start_session(&c, "flashcards", Some("c1"), &ids(&["f1", "f2"])).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    let s2 = start_session(&c, "flashcards", Some("c2"), &ids(&["f1"])).unwrap();
    card(&c, &s2.id, "f1", "again");
    assert_eq!(mastery(&c, "c2"), "understood");
    card(&c, &s1.id, "f1", "good");
    card(&c, &s1.id, "f2", "easy");
    // Ordem de encerramento invertida: a sessão mais nova termina primeiro.
    let sum2 = finish_session(&c, &s2.id, false).unwrap();
    assert!(!sum2.granted_mastery);
    let sum1 = finish_session(&c, &s1.id, false).unwrap();
    assert!(sum1.granted_mastery, "erro do cartão na sessão de c2 não bloqueia c1");
    assert_eq!((mastery(&c, "c1").as_str(), mastery(&c, "c2").as_str()), ("mastered", "understood"));
}

#[test]
fn atl051_standalone_error_still_blocks_the_direct_content() {
    // Fora de sessão o erro vale para o vínculo direto (regra do histórico avulso, inalterada).
    let c = db();
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e1", "e2"])).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    crate::commands::exercises::insert_attempt(
        &c,
        crate::commands::exercises::AttemptInput {
            exercise_id: "e1".into(),
            answer_given: None,
            is_correct: Some(false),
            time_spent_sec: None,
        },
    )
    .unwrap();
    ex(&c, &s.id, "e1", true);
    ex(&c, &s.id, "e2", true);
    let sum = finish_session(&c, &s.id, false).unwrap();
    assert!(!sum.granted_mastery, "erro avulso depois do início continua bloqueando");
}

#[test]
fn atl051_history_of_closed_sessions_is_preserved() {
    let c = db();
    link_to(&c, "c1", "exercise", "e3");
    let s2 = start_session(&c, "exercises", Some("c2"), &ids(&["e3"])).unwrap();
    ex(&c, &s2.id, "e3", true);
    let before = finish_session(&c, &s2.id, false).unwrap();
    // Outra sessão, de outro conteúdo, erra o mesmo exercício depois.
    let s1 = start_session(&c, "exercises", Some("c1"), &ids(&["e3"])).unwrap();
    ex(&c, &s1.id, "e3", false);
    finish_session(&c, &s1.id, true).unwrap();
    let reread = summarize(&c, &s2.id, false).unwrap();
    assert_eq!(
        (reread.granted_mastery, reread.mastery_after.clone(), reread.correct),
        (before.granted_mastery, before.mastery_after.clone(), before.correct),
        "o resultado registrado da sessão encerrada não muda"
    );
    assert_eq!(mastery(&c, "c2"), "mastered");
}

// ---- 0.6.0: exercícios com vários conteúdos ---------------------------------

fn attempt(c: &Connection, exercise: &str, ok: bool, at: &str) {
    c.execute(
        "INSERT INTO exercise_attempts (id, exercise_id, is_correct, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![new_id(), exercise, ok as i64, at],
    )
    .unwrap();
}

fn perf(c: &Connection, content: &str) -> ContentPerformance {
    content_performance(c, Some("quim"), None).unwrap().into_iter().find(|p| p.content_id == content).unwrap()
}

#[test]
fn multi_content_exercise_counts_once_for_each_of_its_contents() {
    let c = db();
    // e3 (principal c2) também aborda c1 e c3; o vínculo com c1 existe nos dois sentidos.
    link_to(&c, "c1", "exercise", "e3");
    link_to(&c, "c3", "exercise", "e3");
    link(&c, &LinkInput {
        source_type: "exercise".into(), source_id: "e3".into(),
        target_type: "content".into(), target_id: "c1".into(), relation: Some("practice".into()), anchor: None,
    })
    .unwrap();
    attempt(&c, "e3", false, "2026-01-01T10:00:00Z");
    attempt(&c, "e3", true, "2026-01-02T10:00:00Z");
    attempt(&c, "e1", false, "2026-01-03T10:00:00Z");

    let c1 = perf(&c, "c1");
    assert_eq!((c1.exercises, c1.attempts, c1.correct, c1.wrong), (3, 3, 1, 2), "e1, e2 e e3; e3 contado uma vez");
    assert!(c1.needs_review, "última tentativa de c1 foi errada");
    let c2 = perf(&c, "c2");
    assert_eq!((c2.exercises, c2.attempts, c2.correct, c2.wrong), (1, 2, 1, 1));
    assert!(!c2.needs_review, "última tentativa de c2 foi certa");
    let c3 = perf(&c, "c3");
    assert_eq!((c3.exercises, c3.attempts, c3.wrong), (1, 2, 1));

    // Total geral de tentativas continua 3 (nenhuma duplicada pelo vínculo múltiplo).
    let total: i64 = c.query_row("SELECT COUNT(*) FROM exercise_attempts", [], |r| r.get(0)).unwrap();
    assert_eq!(total, 3);
    assert_eq!(exercise_content_ids(&c, "e3").unwrap(), ids(&["c2", "c1", "c3"]), "principal primeiro");
}

#[test]
fn old_single_content_exercises_keep_the_same_performance() {
    let c = db();
    attempt(&c, "e1", true, "2026-01-01T10:00:00Z");
    attempt(&c, "e2", false, "2026-01-02T10:00:00Z");
    let c1 = perf(&c, "c1");
    assert_eq!((c1.exercises, c1.attempts, c1.correct, c1.wrong), (2, 2, 1, 1));
    assert_eq!(exercise_content_ids(&c, "e1").unwrap(), ids(&["c1"]));
    let c3 = perf(&c, "c3");
    assert_eq!((c3.exercises, c3.attempts), (0, 0), "conteúdo sem exercícios");
}

#[test]
fn deleted_exercises_and_contents_are_left_out_of_performance() {
    let c = db();
    attempt(&c, "e3", false, "2026-01-01T10:00:00Z");
    c.execute("UPDATE exercises SET deleted_at = '2' WHERE id = 'e3'", []).unwrap();
    assert_eq!(perf(&c, "c2").attempts, 0);
    c.execute("UPDATE contents SET deleted_at = '2' WHERE id = 'c3'", []).unwrap();
    assert!(content_performance(&c, Some("quim"), None).unwrap().iter().all(|p| p.content_id != "c3"));
}

#[test]
fn multi_content_exercise_error_in_a_content_session_changes_only_that_content() {
    // Regra 6 / ATL-051 preservadas: o erro vale para o conteúdo da sessão, não para os outros.
    let c = db();
    set(&c, "c1", MASTERED);
    set(&c, "c2", MASTERED);
    link_to(&c, "c1", "exercise", "e3");
    let s = start_session(&c, "exercises", Some("c1"), &ids(&["e3"])).unwrap();
    ex(&c, &s.id, "e3", false);
    assert_eq!(mastery(&c, "c1"), UNDERSTOOD);
    assert_eq!(mastery(&c, "c2"), MASTERED, "o conteúdo principal do exercício não muda");
    let s2 = start_session(&c, "exercises", Some("c2"), &ids(&["e3"])).unwrap();
    ex(&c, &s2.id, "e3", true);
    finish_session(&c, &s2.id, false).unwrap();
    assert_eq!(mastery(&c, "c2"), MASTERED, "erro em outra sessão de outro conteúdo não bloqueia c2");
}

/// CDX-012: um exercício de c1 ligado também a c2 aparece no filtro de c2 (lista e sessão),
/// como já conta no desempenho por conteúdo de c2.
#[test]
fn cdx012_content_filter_includes_linked_exercises() {
    let c = db();
    c.execute_batch(
        "INSERT INTO material_links (id, source_type, source_id, target_type, target_id, relation, created_at)
           VALUES ('l1', 'exercise', 'e1', 'content', 'c2', 'covers', '1');",
    )
    .unwrap();
    let ids = |r: Result<Vec<_>, String>| {
        let mut out: Vec<String> = r.unwrap().into_iter().map(|e: crate::db::Exercise| e.id).collect();
        out.sort();
        out
    };
    let q = crate::commands::exercises::query_exercises;
    assert_eq!(ids(q(&c, None, Some("c2".into()), None, None)), vec!["e1".to_string(), "e3".to_string()]);
    assert_eq!(ids(q(&c, None, Some("c2".into()), None, Some(100))), vec!["e1".to_string(), "e3".to_string()]);
    // O conteúdo principal continua valendo.
    assert_eq!(ids(q(&c, None, Some("c1".into()), None, None)), vec!["e1".to_string(), "e2".to_string()]);
}

/// CDX-017 / CUR-004: o desempenho por conteúdo segue o período da tela (tentativas antigas saem).
#[test]
fn cdx017_content_performance_respects_the_period() {
    let c = db();
    c.execute_batch(
        "INSERT INTO exercise_attempts (id, exercise_id, is_correct, created_at)
           VALUES ('old', 'e1', 1, datetime('now', '-60 days')),
                  ('new', 'e1', 0, datetime('now', '-1 days'));",
    )
    .unwrap();
    let c1 = |days: Option<i64>| {
        content_performance(&c, Some("quim"), days).unwrap().into_iter().find(|p| p.content_id == "c1").unwrap()
    };
    assert_eq!(c1(None).attempts, 2);
    assert_eq!(c1(Some(0)).attempts, 2);
    let recent = c1(Some(30));
    assert_eq!((recent.attempts, recent.correct, recent.wrong), (1, 0, 1));
    assert_eq!(recent.exercises, 2, "a contagem de exercícios não depende do período");
}
