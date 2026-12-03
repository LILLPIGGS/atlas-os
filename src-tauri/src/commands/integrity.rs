//! ATL-038 — diagnóstico de integridade acadêmica (somente leitura).
//!
//! Encontra registros que existem no banco mas não aparecem na interface, ou que apontam para
//! lugares incoerentes (conteúdo numa unidade de outra disciplina, material ligado a conteúdo de
//! outra disciplina, relação com ponta inexistente). **Nunca altera o banco**: a verificação roda com
//! `PRAGMA query_only = ON`. Quando o destino correto não pode ser determinado com segurança, o item é
//! marcado como ambíguo e a decisão fica com o usuário. A recuperação (se for necessária) deve ser
//! feita depois, com backup, prévia e transação — ver `BUGS.md` (ATL-038).
use crate::db::{now, with_db, DbState};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityIssue {
    /// Código estável do problema (ex.: `content_in_other_subject_unit`).
    pub kind: String,
    /// `hidden` = não aparece na interface; `inconsistent` = aparece, mas com vínculo incoerente;
    /// `orphan` = aponta para algo que não existe.
    pub severity: String,
    pub entity_type: String,
    pub entity_id: String,
    pub title: String,
    pub detail: String,
    pub suggestion: String,
    /// true = há mais de um destino plausível; só o usuário pode decidir.
    pub ambiguous: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityReport {
    pub checked_at: String,
    pub active_contents: i64,
    pub active_units: i64,
    pub issues: Vec<IntegrityIssue>,
}

fn issue(kind: &str, severity: &str, entity_type: &str, id: String, title: String, detail: String, suggestion: String, ambiguous: bool) -> IntegrityIssue {
    IntegrityIssue {
        kind: kind.into(),
        severity: severity.into(),
        entity_type: entity_type.into(),
        entity_id: id,
        title,
        detail,
        suggestion,
        ambiguous,
    }
}

type Row4 = (String, String, Option<String>, Option<String>);

fn rows4(conn: &Connection, sql: &str) -> Result<Vec<Row4>, String> {
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let out = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    out
}

fn name_or(id: &Option<String>, fallback: &str) -> String {
    id.clone().unwrap_or_else(|| fallback.to_string())
}

fn scan(conn: &Connection) -> Result<IntegrityReport, String> {
    let mut issues = Vec::new();

    // 1. Conteúdo numa unidade ativa de OUTRA disciplina: a página da unidade lista pela disciplina
    //    dela, então o conteúdo some da unidade (mecanismo reproduzido do ATL-038).
    for (id, title, subj, unit_subj) in rows4(
        conn,
        "SELECT c.id, c.title,
                (SELECT name FROM subjects WHERE id = c.subject_id) || ' / ' || (SELECT name FROM units WHERE id = c.unit_id),
                (SELECT name FROM subjects WHERE id = u.subject_id)
         FROM contents c JOIN units u ON u.id = c.unit_id
         WHERE c.deleted_at IS NULL AND u.deleted_at IS NULL AND u.subject_id <> c.subject_id
         ORDER BY c.title",
    )? {
        issues.push(issue(
            "content_in_other_subject_unit",
            "hidden",
            "content",
            id,
            title,
            format!(
                "Disciplina / unidade gravadas: {}. A unidade pertence à disciplina {}, então o conteúdo não aparece nela.",
                name_or(&subj, "?"),
                name_or(&unit_subj, "?")
            ),
            "Decida: desvincular da unidade (o conteúdo fica na disciplina atual, sem unidade) ou movê-lo para a disciplina da unidade.".into(),
            true,
        ));
    }

    // 2. Conteúdo ativo numa unidade que está na Lixeira.
    for (id, title, unit, subj) in rows4(
        conn,
        "SELECT c.id, c.title, u.name, (SELECT name FROM subjects WHERE id = c.subject_id)
         FROM contents c JOIN units u ON u.id = c.unit_id
         WHERE c.deleted_at IS NULL AND u.deleted_at IS NOT NULL
         ORDER BY c.title",
    )? {
        issues.push(issue(
            "content_in_trashed_unit",
            "hidden",
            "content",
            id,
            title,
            format!("A unidade “{}” ({}) está na Lixeira.", name_or(&unit, "?"), name_or(&subj, "?")),
            "Restaurar a unidade pela Lixeira ou desvincular o conteúdo dela.".into(),
            true,
        ));
    }

    // 3. Conteúdo ativo apontando para unidade inexistente.
    for (id, title, unit_id, subj) in rows4(
        conn,
        "SELECT c.id, c.title, c.unit_id, (SELECT name FROM subjects WHERE id = c.subject_id)
         FROM contents c LEFT JOIN units u ON u.id = c.unit_id
         WHERE c.deleted_at IS NULL AND c.unit_id IS NOT NULL AND u.id IS NULL
         ORDER BY c.title",
    )? {
        issues.push(issue(
            "content_in_missing_unit",
            "hidden",
            "content",
            id,
            title,
            format!("A unidade {} não existe mais ({}).", name_or(&unit_id, "?"), name_or(&subj, "?")),
            "Desvincular da unidade: o conteúdo volta a aparecer na disciplina, sem unidade.".into(),
            false,
        ));
    }

    // 4. Conteúdo ativo sem disciplina existente.
    for (id, title, subject_id, _) in rows4(
        conn,
        "SELECT c.id, c.title, c.subject_id, NULL
         FROM contents c LEFT JOIN subjects s ON s.id = c.subject_id
         WHERE c.deleted_at IS NULL AND s.id IS NULL
         ORDER BY c.title",
    )? {
        issues.push(issue(
            "content_missing_subject",
            "hidden",
            "content",
            id,
            title,
            format!("A disciplina {} não existe.", name_or(&subject_id, "?")),
            "Escolher a disciplina correta antes de qualquer correção.".into(),
            true,
        ));
    }

    // 5. Unidade ativa sem disciplina existente.
    for (id, name, subject_id, _) in rows4(
        conn,
        "SELECT u.id, u.name, u.subject_id, NULL
         FROM units u LEFT JOIN subjects s ON s.id = u.subject_id
         WHERE u.deleted_at IS NULL AND s.id IS NULL
         ORDER BY u.name",
    )? {
        issues.push(issue(
            "unit_missing_subject",
            "hidden",
            "unit",
            id,
            name,
            format!("A disciplina {} não existe.", name_or(&subject_id, "?")),
            "Escolher a disciplina correta antes de qualquer correção.".into(),
            true,
        ));
    }

    // 6. Materiais ligados a conteúdo de outra disciplina, ou a conteúdo inexistente.
    for (table, kind, label, title_col) in [
        ("exercises", "exercise", "Exercício", "m.title"),
        ("flashcards", "flashcard", "Cartão", "m.front_md"),
        ("flashcard_decks", "flashcard_deck", "Baralho", "m.name"),
        ("mind_maps", "mind_map", "Mapa mental", "m.title"),
        ("study_doubts", "doubt", "Dúvida", "COALESCE(m.question, m.selected_text)"),
    ] {
        let sql = format!(
            "SELECT m.id, substr({title_col}, 1, 80), (SELECT name FROM subjects WHERE id = m.subject_id), c.title
             FROM {table} m JOIN contents c ON c.id = m.content_id
             WHERE m.deleted_at IS NULL AND m.subject_id IS NOT NULL AND c.subject_id <> m.subject_id"
        );
        for (id, title, subj, content) in rows4(conn, &sql)? {
            issues.push(issue(
                "material_content_other_subject",
                "inconsistent",
                kind,
                id,
                format!("{label}: {title}"),
                format!(
                    "Está na disciplina {}, mas ligado ao conteúdo “{}” de outra disciplina.",
                    name_or(&subj, "?"),
                    name_or(&content, "?")
                ),
                "Confirmar a qual conteúdo o material pertence.".into(),
                true,
            ));
        }
        let sql = format!(
            "SELECT m.id, substr({title_col}, 1, 80), m.content_id, NULL
             FROM {table} m LEFT JOIN contents c ON c.id = m.content_id
             WHERE m.deleted_at IS NULL AND m.content_id IS NOT NULL AND m.content_id <> '' AND c.id IS NULL"
        );
        for (id, title, content_id, _) in rows4(conn, &sql)? {
            issues.push(issue(
                "material_missing_content",
                "orphan",
                kind,
                id,
                format!("{label}: {title}"),
                format!("Aponta para o conteúdo {}, que não existe.", name_or(&content_id, "?")),
                "Desvincular do conteúdo (o material continua existindo) ou escolher outro conteúdo.".into(),
                true,
            ));
        }
    }

    // 7. Dúvida numa unidade diferente da unidade do seu conteúdo.
    for (id, title, du, cu) in rows4(
        conn,
        "SELECT d.id, substr(COALESCE(d.question, d.selected_text), 1, 80),
                (SELECT name FROM units WHERE id = d.unit_id), (SELECT name FROM units WHERE id = c.unit_id)
         FROM study_doubts d JOIN contents c ON c.id = d.content_id
         WHERE d.deleted_at IS NULL AND d.unit_id IS NOT NULL AND c.unit_id IS NOT NULL AND d.unit_id <> c.unit_id",
    )? {
        issues.push(issue(
            "doubt_unit_mismatch",
            "inconsistent",
            "doubt",
            id,
            format!("Dúvida: {title}"),
            format!(
                "Registrada na unidade {}, mas o conteúdo está na unidade {}.",
                name_or(&du, "?"),
                name_or(&cu, "?")
            ),
            "Normalmente basta alinhar a unidade da dúvida à do conteúdo; confirme antes.".into(),
            false,
        ));
    }

    // 8. Relações entre materiais com uma ponta que não existe (itens na Lixeira não contam: podem voltar).
    let mut stmt = conn
        .prepare("SELECT id, source_type, source_id, target_type, target_id, relation FROM material_links ORDER BY created_at")
        .map_err(|e| e.to_string())?;
    let links = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    drop(stmt);
    let table = |t: &str| match t {
        "content" => Some("contents"),
        "exercise" => Some("exercises"),
        "flashcard" => Some("flashcards"),
        "mind_map" => Some("mind_maps"),
        "doubt" => Some("study_doubts"),
        _ => None,
    };
    for (id, st, sid, tt, tid, rel) in links {
        let mut missing = Vec::new();
        for (t, i) in [(&st, &sid), (&tt, &tid)] {
            let exists = match table(t) {
                Some(tb) => conn
                    .query_row(&format!("SELECT COUNT(*) FROM {tb} WHERE id = ?1"), params![i], |r| r.get::<_, i64>(0))
                    .map_err(|e| e.to_string())?
                    > 0,
                None => false,
            };
            if !exists {
                missing.push(format!("{t} {i}"));
            }
        }
        if !missing.is_empty() {
            issues.push(issue(
                "link_missing_endpoint",
                "orphan",
                "material_link",
                id,
                format!("Relação “{rel}”: {st} → {tt}"),
                format!("Ponta inexistente: {}.", missing.join(", ")),
                "Remover só esta relação (nenhum material é apagado).".into(),
                false,
            ));
        }
    }

    let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).map_err(|e| e.to_string());
    Ok(IntegrityReport {
        checked_at: now(),
        active_contents: count("SELECT COUNT(*) FROM contents WHERE deleted_at IS NULL")?,
        active_units: count("SELECT COUNT(*) FROM units WHERE deleted_at IS NULL")?,
        issues,
    })
}

/// Roda a verificação com o banco em modo somente leitura (qualquer escrita falharia).
pub(crate) fn academic_integrity_report(conn: &Connection) -> Result<IntegrityReport, String> {
    let already_read_only = conn
        .pragma_query_value(None, "query_only", |row| row.get::<_, bool>(0))
        .map_err(|error| error.to_string())?;
    if already_read_only {
        return scan(conn);
    }

    struct RestoreWriteMode<'a> {
        conn: &'a Connection,
        armed: bool,
    }
    impl Drop for RestoreWriteMode<'_> {
        fn drop(&mut self) {
            if self.armed {
                let _ = self.conn.pragma_update(None, "query_only", false);
            }
        }
    }

    conn.pragma_update(None, "query_only", true).map_err(|error| error.to_string())?;
    let mut restore = RestoreWriteMode { conn, armed: true };
    let result = scan(conn);
    conn.pragma_update(None, "query_only", false).map_err(|error| error.to_string())?;
    restore.armed = false;
    result
}

#[tauri::command]
pub fn get_academic_integrity_report(state: State<DbState>) -> Result<IntegrityReport, String> {
    with_db(&state, academic_integrity_report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::run_migrations;

    #[test]
    fn atl038_preserves_existing_read_only_mode() {
        let c = db();
        c.execute_batch("PRAGMA query_only = ON;").unwrap();
        academic_integrity_report(&c).unwrap();
        assert!(c.execute("DELETE FROM contents", []).is_err());
    }

    fn db() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&c).unwrap();
        c.execute_batch(
            "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('co', 'Curso', '1', '1');
             INSERT INTO subjects (id, course_id, name, created_at, updated_at)
               VALUES ('quim', 'co', 'Química', '1', '1'), ('fis', 'co', 'Física', '1', '1');
             INSERT INTO units (id, subject_id, name, created_at, updated_at)
               VALUES ('uq', 'quim', 'Polaridade', '1', '1'), ('uf', 'fis', 'Cinemática', '1', '1'),
                      ('ulixo', 'quim', 'Antiga', '1', '1');
             UPDATE units SET deleted_at = '2026-12-01' WHERE id = 'ulixo';
             INSERT INTO contents (id, subject_id, unit_id, title, notes_md, created_at, updated_at)
               VALUES ('ok', 'quim', 'uq', 'Eletronegatividade', '<p>a</p>', '1', '1'),
                      ('cruzado', 'quim', 'uf', 'Geometria molecular', '<p>anotação</p>', '1', '1'),
                      ('na-lixeira', 'quim', 'ulixo', 'Ligações', NULL, '1', '1');
             INSERT INTO exercises (id, subject_id, content_id, title, stem_md, kind, created_at, updated_at)
               VALUES ('e-ok', 'quim', 'ok', 'Q1', '?', 'discursive', '1', '1'),
                      ('e-cruz', 'fis', 'ok', 'Q2', '?', 'discursive', '1', '1');",
        )
        .unwrap();
        c
    }

    fn kinds(r: &IntegrityReport) -> Vec<(String, String)> {
        let mut v: Vec<_> = r.issues.iter().map(|i| (i.kind.clone(), i.entity_id.clone())).collect();
        v.sort();
        v
    }

    #[test]
    fn atl038_reports_hidden_and_inconsistent_records_without_writing() {
        let c = db();
        // Relação com ponta inexistente (FK não cobre material_links).
        c.execute(
            "INSERT INTO material_links (id, source_type, source_id, target_type, target_id, relation, created_at)
             VALUES ('l1', 'content', 'ok', 'exercise', 'sumiu', 'practice', '1')",
            [],
        )
        .unwrap();
        let before = c.total_changes();
        let r = academic_integrity_report(&c).unwrap();
        assert_eq!(c.total_changes(), before, "o diagnóstico não escreve nada");
        assert_eq!(
            kinds(&r),
            vec![
                ("content_in_other_subject_unit".to_string(), "cruzado".to_string()),
                ("content_in_trashed_unit".to_string(), "na-lixeira".to_string()),
                ("link_missing_endpoint".to_string(), "l1".to_string()),
                ("material_content_other_subject".to_string(), "e-cruz".to_string()),
            ]
        );
        let cross = r.issues.iter().find(|i| i.entity_id == "cruzado").unwrap();
        assert!(cross.ambiguous, "destino incerto: decisão do usuário");
        assert!(cross.detail.contains("Física"), "{}", cross.detail);
        assert_eq!((r.active_contents, r.active_units), (3, 2));
        // Nada foi movido: o conteúdo e a anotação continuam como estavam.
        let (unit, notes): (String, String) = c
            .query_row("SELECT unit_id, notes_md FROM contents WHERE id = 'cruzado'", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert_eq!((unit.as_str(), notes.as_str()), ("uf", "<p>anotação</p>"));
    }

    #[test]
    fn atl038_clean_database_has_no_issues_and_writes_still_work_afterwards() {
        let c = db();
        c.execute_batch(
            "UPDATE contents SET unit_id = 'uq' WHERE id = 'cruzado';
             UPDATE contents SET unit_id = NULL WHERE id = 'na-lixeira';
             UPDATE exercises SET subject_id = 'quim' WHERE id = 'e-cruz';",
        )
        .unwrap();
        let r = academic_integrity_report(&c).unwrap();
        assert!(r.issues.is_empty(), "{:?}", r.issues);
        // O modo somente leitura é desligado ao final.
        c.execute("UPDATE contents SET title = 'X' WHERE id = 'ok'", []).unwrap();
    }

    #[test]
    fn atl038_query_only_blocks_writes_during_the_scan() {
        let c = db();
        c.execute_batch("PRAGMA query_only = ON;").unwrap();
        assert!(c.execute("UPDATE contents SET title = 'X' WHERE id = 'ok'", []).is_err());
        c.execute_batch("PRAGMA query_only = OFF;").unwrap();
    }
}
