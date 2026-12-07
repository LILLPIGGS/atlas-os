//! Importação atlas-ai-v1 com referências locais e relações (0.5.2.6), num banco migrado.
use super::*;
use crate::commands::backup::{import_atlas_payload_on, AiImportDestination, AiImportPayload};
use crate::commands::study::related_materials;
use crate::db::run_migrations;
use rusqlite::Connection;

fn db() -> Connection {
    let c = Connection::open_in_memory().unwrap();
    c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    run_migrations(&c).unwrap();
    c.execute_batch(
        "INSERT INTO courses (id, name, created_at, updated_at) VALUES ('co', 'Engenharia', '1', '1');
         INSERT INTO subjects (id, course_id, name, created_at, updated_at) VALUES ('quim', 'co', 'Química', '1', '1'),
                                                                                  ('fis', 'co', 'Física', '1', '1');
         INSERT INTO units (id, subject_id, name, position, created_at, updated_at) VALUES ('u1', 'quim', 'Polaridade', 0, '1', '1');
         INSERT INTO contents (id, subject_id, unit_id, title, position, created_at, updated_at)
           VALUES ('cx', 'quim', 'u1', 'Ligações', 0, '1', '1');",
    )
    .unwrap();
    c
}

fn unit_dest() -> AiImportDestination {
    AiImportDestination {
        course_id: Some("co".into()),
        subject_id: Some("quim".into()),
        unit_id: Some("u1".into()),
        placement: Some("existing_unit".into()),
        ..Default::default()
    }
}

fn run(c: &Connection, payload: Value, dest: AiImportDestination) -> Result<Value, String> {
    import_atlas_payload_on(
        c,
        &AiImportPayload {
            source: "claude".into(),
            prompt_template: Some("unit".into()),
            payload,
            apply: true,
            destination: Some(dest),
            merge_mode: Some("append".into()),
        },
    )
}

fn id_by(c: &Connection, table: &str, col: &str, val: &str) -> String {
    c.query_row(&format!("SELECT id FROM {table} WHERE {col} = ?1"), [val], |r| r.get(0)).unwrap()
}

fn count(c: &Connection, sql: &str) -> i64 {
    c.query_row(sql, [], |r| r.get(0)).unwrap()
}

fn related(c: &Connection, content: &str) -> Value {
    related_materials(c, content).unwrap()
}

fn pack() -> Value {
    json!({
        "format": "atlas-ai-v1",
        "version": 1,
        "contents": [
            { "ref": "c-eneg", "title": "Eletronegatividade", "notesMd": "# Eletronegatividade" },
            { "ref": "c-pol", "title": "Polaridade molecular", "notesMd": "# Polaridade" }
        ],
        "exercises": [
            { "ref": "e1", "title": "Q1", "stemMd": "?", "kind": "discursive", "contentRef": "c-pol" },
            { "ref": "e2", "title": "Q2", "stemMd": "?", "kind": "discursive", "contentRef": "c-eneg",
              "anchor": { "section": "notes", "text": "tendência periódica" } }
        ],
        "flashcards": [
            { "ref": "f1", "frontMd": "F", "backMd": "B", "contentRefs": ["c-eneg", "c-pol"] }
        ],
        "mindMaps": [
            { "ref": "m1", "title": "Mapa", "contentRef": "c-eneg",
              "branches": [ { "label": "Pauling", "children": [ { "label": "F = 4,0" } ] }, { "label": "Tendência" } ] }
        ],
        "relations": [
            { "from": "c-eneg", "to": "c-pol", "relation": "prerequisite" },
            { "from": "c-eneg", "to": "c-pol", "relation": "prerequisite" },
            { "from": "e1", "to": "f1" }
        ]
    })
}

#[test]
fn refs_resolve_to_ids_created_in_the_same_import() {
    let c = db();
    let out = run(&c, pack(), unit_dest()).unwrap();
    let eneg = id_by(&c, "contents", "title", "Eletronegatividade");
    let pol = id_by(&c, "contents", "title", "Polaridade molecular");
    // destino preservado: os dois conteúdos na unidade escolhida
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents WHERE unit_id = 'u1' AND subject_id = 'quim'"), 3);

    let e1 = id_by(&c, "exercises", "title", "Q1");
    let e2 = id_by(&c, "exercises", "title", "Q2");
    let e1_content: String = c.query_row("SELECT content_id FROM exercises WHERE id = ?1", [&e1], |r| r.get(0)).unwrap();
    assert_eq!(e1_content, pol, "contentRef vira o content_id real");

    let rel_eneg = related(&c, &eneg);
    let rel_pol = related(&c, &pol);
    assert_eq!(rel_eneg["exerciseIds"], json!([e2]));
    assert_eq!(rel_pol["exerciseIds"], json!([e1]));
    // flashcard N:N: aparece nos dois conteúdos
    assert_eq!(rel_eneg["flashcardIds"].as_array().unwrap().len(), 1);
    assert_eq!(rel_pol["flashcardIds"], rel_eneg["flashcardIds"]);
    assert_eq!(rel_eneg["mindMaps"][0]["title"], "Mapa");

    // âncora do exercício guardada na relação com o conteúdo principal
    let anchor: String = c
        .query_row(
            "SELECT anchor_json FROM material_links WHERE target_type = 'exercise' AND target_id = ?1",
            [&e2],
            |r| r.get(0),
        )
        .unwrap();
    assert!(anchor.contains("tendência periódica"));

    // relação explícita repetida no JSON é gravada uma vez
    assert_eq!(
        count(&c, "SELECT COUNT(*) FROM material_links WHERE relation = 'prerequisite'"),
        1
    );
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links WHERE source_type = 'exercise' AND target_type = 'flashcard'"), 1);
    assert_eq!(out["created"]["mindMaps"], 1);
}

#[test]
fn old_json_without_refs_imports_exactly_as_before() {
    let c = db();
    let payload = json!({
        "format": "atlas-ai-v1", "version": 1,
        "contents": [{ "title": "Geometria molecular", "notesMd": "x" }],
        "exercises": [{ "title": "Q", "stemMd": "?", "kind": "discursive", "contentTitle": "Geometria molecular" }],
        "flashcards": [{ "frontMd": "F", "backMd": "B", "contentTitle": "Geometria molecular" }]
    });
    let out = run(&c, payload, unit_dest()).unwrap();
    let geo = id_by(&c, "contents", "title", "Geometria molecular");
    let ex_content: String = c.query_row("SELECT content_id FROM exercises", [], |r| r.get(0)).unwrap();
    assert_eq!(ex_content, geo, "associação por nome continua funcionando");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0, "nenhuma relação extra");
    assert_eq!(out["created"]["relations"], 0);
    assert_eq!(out["created"]["mindMaps"], 0);
}

#[test]
fn pinned_destination_content_wins_over_refs() {
    let c = db();
    let dest = AiImportDestination {
        content_id: Some("cx".into()),
        placement: Some("existing_content".into()),
        ..unit_dest()
    };
    run(&c, pack(), dest).unwrap();
    // nada de conteúdo novo: tudo complementa "Ligações"
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises WHERE content_id = 'cx'"), 2);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM flashcards WHERE content_id = 'cx'"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM mind_maps WHERE content_id = 'cx'"), 1);
    // c-eneg e c-pol caíram no mesmo conteúdo: a relação entre eles não vira auto-relação
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links WHERE source_id = target_id"), 0);
    let rel = related(&c, "cx");
    assert_eq!(rel["exerciseIds"].as_array().unwrap().len(), 2);
}

#[test]
fn unknown_or_duplicate_refs_reject_the_whole_import_before_writing() {
    let c = db();
    let mut bad = pack();
    bad["exercises"][0]["contentRef"] = json!("nao-existe");
    let err = run(&c, bad, unit_dest()).unwrap_err();
    assert!(err.contains("nao-existe"), "{err}");

    let mut dup = pack();
    dup["flashcards"][0]["ref"] = json!("e1");
    assert!(run(&c, dup, unit_dest()).unwrap_err().contains("duplicada"));

    let mut kind = pack();
    kind["relations"][0]["relation"] = json!("inventada");
    assert!(run(&c, kind, unit_dest()).unwrap_err().contains("não é suportado"));

    let mut selfrel = pack();
    selfrel["relations"][0]["to"] = json!("c-eneg");
    assert!(run(&c, selfrel, unit_dest()).is_err());

    // nada foi gravado — nem o registro da importação
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM ai_imports"), 0);
}

#[test]
fn failure_midway_rolls_back_everything() {
    let c = db();
    let mut p = pack();
    // contentId inventado pela IA (id real inexistente) quebra a chave estrangeira no meio
    p["exercises"][1]["contentRef"] = Value::Null;
    p["exercises"][1]["contentId"] = json!("id-inventado");
    let dest = AiImportDestination { unit_id: Some("u1".into()), ..Default::default() };
    let r = run(&c, p, AiImportDestination { subject_id: Some("quim".into()), ..dest });
    assert!(r.is_err(), "id inventado não pode ser aceito: {r:?}");
    // sem meia importação: os conteúdos e relações criados antes da falha foram desfeitos
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM ai_imports WHERE status = 'failed'"), 1);
}

#[test]
fn mind_map_tree_becomes_editor_graph_deterministically() {
    let m = json!({ "title": "T", "branches": [
        { "label": "A", "children": [ { "label": "A1" }, { "label": "A2" } ] },
        { "label": "B" }
    ]});
    let g = mind_map_graph(&m);
    let nodes = g["nodes"].as_array().unwrap();
    assert_eq!(nodes.len(), 5);
    assert_eq!(g["edges"].as_array().unwrap().len(), 4);
    assert_eq!(nodes[0]["label"], "T");
    // folhas espaçadas; o pai fica centralizado entre os filhos
    let y = |label: &str| nodes.iter().find(|n| n["label"] == label).unwrap()["y"].as_f64().unwrap();
    assert_eq!(y("A"), (y("A1") + y("A2")) / 2.0);
    assert!(y("B") > y("A2"));
    assert_eq!(mind_map_graph(&m), g, "mesma entrada, mesmo grafo");

    let deep = json!({ "title": "x", "branches": [ { "label": "1", "children": [ { "label": "2", "children": [ { "label": "3", "children": [ { "label": "4", "children": [ { "label": "5", "children": [ { "label": "6" } ] } ] } ] } ] } ] } ] });
    let payload = json!({ "format": "atlas-ai-v1", "version": 1, "mindMaps": [deep] });
    assert!(validate_refs(&payload).unwrap_err().contains("profundidade"));
}

#[test]
fn documented_example_imports_end_to_end() {
    let c = db();
    let example: Value =
        serde_json::from_str(include_str!("../../../docs/examples/atlas-ai-v1-relacoes.json")).unwrap();
    let out = run(&c, example, unit_dest()).unwrap();
    assert_eq!(out["created"]["contents"], 2);
    assert_eq!(out["created"]["exercises"], 2);
    assert_eq!(out["created"]["flashcards"], 1);
    assert_eq!(out["created"]["mindMaps"], 1);
    let eneg = id_by(&c, "contents", "title", "Eletronegatividade");
    let rel = related(&c, &eneg);
    assert_eq!(rel["exerciseIds"].as_array().unwrap().len(), 1);
    assert_eq!(rel["flashcardIds"].as_array().unwrap().len(), 1);
    assert_eq!(rel["mindMaps"].as_array().unwrap().len(), 1);
    // o destino do usuário (unidade Polaridade de Química) prevaleceu sobre os nomes do JSON
    assert_eq!(count(&c, "SELECT COUNT(*) FROM subjects"), 2, "nenhuma disciplina nova");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents WHERE unit_id = 'u1'"), 3);
}

/// ATL-038: conteúdo gravado com a disciplina de um lado e a unidade de outra ficava invisível na
/// página da unidade (que lista pela disciplina dela). Agora a importação recusa e desfaz tudo.
#[test]
fn content_never_lands_in_a_unit_of_another_subject() {
    let c = db();
    let before = count(&c, "SELECT COUNT(*) FROM contents");
    let payload = json!({ "format": "atlas-ai-v1", "version": 1,
        "contents": [ { "title": "Vetores", "notesMd": "x" } ] });

    // destino: disciplina Física, mas unidade u1 (de Química)
    let mismatch = AiImportDestination { subject_id: Some("fis".into()), ..unit_dest() };
    let err = run(&c, payload.clone(), mismatch).unwrap_err();
    assert!(err.contains("outra disciplina"), "{err}");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), before, "nada gravado");

    // unitId vindo do JSON também é conferido (destino só com a disciplina)
    let only_subject = AiImportDestination {
        course_id: Some("co".into()),
        subject_id: Some("fis".into()),
        placement: Some("existing_subject".into()),
        ..Default::default()
    };
    let foreign = json!({ "format": "atlas-ai-v1", "version": 1,
        "contents": [ { "title": "Vetores", "unitId": "u1" } ] });
    let err = run(&c, foreign, only_subject.clone()).unwrap_err();
    assert!(err.contains("outra disciplina"), "{err}");
    let ghost = json!({ "format": "atlas-ai-v1", "version": 1,
        "contents": [ { "title": "Vetores", "unitId": "inventado-123" } ] });
    assert!(run(&c, ghost, only_subject.clone()).unwrap_err().contains("não existe"));
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), before);

    // o caminho válido continua funcionando e o conteúdo aparece na unidade certa
    run(&c, payload, unit_dest()).unwrap();
    assert_eq!(
        count(&c, "SELECT COUNT(*) FROM contents WHERE title = 'Vetores' AND unit_id = 'u1' AND subject_id = 'quim'"),
        1
    );
    assert_eq!(
        count(&c, "SELECT COUNT(*) FROM contents c JOIN units u ON u.id = c.unit_id WHERE u.subject_id <> c.subject_id"),
        0
    );
}

/// 0.5.3 — o LaTeX do atlas-ai-v1 chega ao banco e volta byte a byte: nenhuma barra invertida é
/// duplicada nem removida, cifrões de dinheiro e blocos de código ficam como vieram.
#[test]
fn latex_survives_import_storage_and_reload_byte_for_byte() {
    let c = db();
    // Texto JSON exatamente como a WebView envia (barras escapadas como `\\`).
    let payload: Value = serde_json::from_str(
        r#"{ "format": "atlas-ai-v1", "version": 1,
            "contents": [ { "title": "Limites", "notesMd": "Seja $\\lim_{h \\to 0} \\frac{f(x+h)-f(x)}{h}$ e\n\n$$\n\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}\n$$\n\nCusta R$ 10,00.\n\n```js\nconst s = `$${x}`;\n```" } ],
            "exercises": [ { "title": "Q", "stemMd": "Calcule $\\int_0^1 x^2\\,dx$", "kind": "multiple_choice",
                             "contentTitle": "Limites",
                             "options": [ { "text": "$\\frac{1}{3}$", "correct": true }, { "text": "R$ 3,00" } ] } ],
            "flashcards": [ { "frontMd": "$\\vec{F} = m\\vec{a}$", "backMd": "$220\\,\\Omega$", "contentTitle": "Limites" } ] }"#,
    )
    .unwrap();
    run(&c, payload, unit_dest()).unwrap();

    let expected_notes = "Seja $\\lim_{h \\to 0} \\frac{f(x+h)-f(x)}{h}$ e\n\n$$\n\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}\n$$\n\nCusta R$ 10,00.\n\n```js\nconst s = `$${x}`;\n```";
    let (notes, notes_ai): (String, String) = c
        .query_row("SELECT notes_md, notes_ai_md FROM contents WHERE title = 'Limites'", [], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .unwrap();
    assert_eq!(notes, expected_notes);
    assert_eq!(notes_ai, expected_notes, "cópia original da IA idêntica");
    assert!(notes.contains(r"\frac{f(x+h)-f(x)}{h}"), "barra única no banco");
    assert!(!notes.contains(r"\\frac"), "sem escape duplo");

    let (stem, options): (String, String) =
        c.query_row("SELECT stem_md, options_json FROM exercises", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    assert_eq!(stem, r"Calcule $\int_0^1 x^2\,dx$");
    let opts: Value = serde_json::from_str(&options).unwrap();
    assert_eq!(opts[0]["text"], r"$\frac{1}{3}$");
    assert_eq!(opts[1]["text"], "R$ 3,00");

    let (front, back): (String, String) =
        c.query_row("SELECT front_md, back_md FROM flashcards", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    assert_eq!(front, r"$\vec{F} = m\vec{a}$");
    assert_eq!(back, r"$220\,\Omega$");
}
