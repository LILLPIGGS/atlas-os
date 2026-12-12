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
    let r = run(&c, p.clone(), AiImportDestination { subject_id: Some("quim".into()), ..dest.clone() });
    assert!(r.is_err(), "id inventado não pode ser aceito: {r:?}");
    // sem meia importação: os conteúdos e relações criados antes da falha foram desfeitos
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0);
    // Pré-release 0.6.0: o ID inventado agora é recusado ANTES de gravar (nem o registro em
    // `ai_imports` é criado). Antes havia um registro 'failed' depois de uma escrita parcial
    // desfeita; a reversão no meio da gravação segue coberta pela falha provocada abaixo.
    assert_eq!(count(&c, "SELECT COUNT(*) FROM ai_imports"), 0);

    // Falha real no meio da gravação (o banco recusa o 2º exercício): tudo é desfeito.
    p["exercises"][1]["contentId"] = Value::Null;
    p["exercises"][1]["contentRef"] = json!("c-eneg");
    c.execute_batch(
        "CREATE TRIGGER falha_no_meio BEFORE INSERT ON exercises WHEN NEW.title = 'Q2'
         BEGIN SELECT RAISE(ABORT, 'falha simulada no meio'); END;",
    )
    .unwrap();
    let r = run(&c, p, AiImportDestination { subject_id: Some("quim".into()), ..dest });
    assert!(r.unwrap_err().contains("falha simulada"));
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), 1);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM mind_maps"), 0);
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

// ---- 0.6.0: exercícios a partir de vários conteúdos existentes -------------

fn seed_three(c: &Connection) {
    c.execute_batch(
        "INSERT INTO units (id, subject_id, name, position, created_at, updated_at) VALUES ('u2', 'quim', 'Soluções', 1, '1', '1');
         INSERT INTO contents (id, subject_id, unit_id, title, position, created_at, updated_at)
           VALUES ('cy', 'quim', 'u1', 'Polaridade', 1, '1', '1'),
                  ('cz', 'quim', 'u2', 'Concentração', 0, '1', '1'),
                  ('fx', 'fis', NULL, 'Cinemática', 0, '1', '1');",
    )
    .unwrap();
}

fn sel(r: &str, id: &str, title: &str) -> SelectedContent {
    SelectedContent { reference: r.into(), content_id: id.into(), title: Some(title.into()) }
}

fn multi_dest(selection: Vec<SelectedContent>) -> AiImportDestination {
    AiImportDestination {
        course_id: Some("co".into()),
        subject_id: Some("quim".into()),
        placement: Some("existing_subject".into()),
        contents: Some(selection),
        ..Default::default()
    }
}

fn three() -> Vec<SelectedContent> {
    vec![sel("sel-1", "cx", "Ligações"), sel("sel-2", "cy", "Polaridade"), sel("sel-3", "cz", "Concentração")]
}

fn multi_pack() -> Value {
    json!({
        "format": "atlas-ai-v1", "version": 1,
        "exercises": [
            { "title": "E1", "stemMd": "?", "kind": "discursive", "contentRef": "sel-1" },
            { "title": "E2", "stemMd": "?", "kind": "discursive", "contentRef": "sel-2" },
            { "title": "E3", "stemMd": "?", "kind": "discursive", "contentRef": "sel-3" },
            { "title": "Misto", "stemMd": "?", "kind": "discursive", "contentRef": "sel-1", "contentRefs": ["sel-1", "sel-3"] }
        ]
    })
}

fn contents_of_exercise(c: &Connection, title: &str) -> Vec<String> {
    let id = id_by(c, "exercises", "title", title);
    crate::commands::study::exercise_content_ids(c, &id).unwrap()
}

#[test]
fn several_selected_contents_get_their_exercises_without_new_contents() {
    let c = db();
    seed_three(&c);
    let before = count(&c, "SELECT COUNT(*) FROM contents");
    run(&c, multi_pack(), multi_dest(three())).unwrap();
    assert_eq!(count(&c, "SELECT COUNT(*) FROM contents"), before, "nenhum conteúdo novo");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 4, "sem exercício duplicado");
    assert_eq!(contents_of_exercise(&c, "E1"), vec!["cx"]);
    assert_eq!(contents_of_exercise(&c, "E2"), vec!["cy"]);
    assert_eq!(contents_of_exercise(&c, "E3"), vec!["cz"]);
    assert_eq!(contents_of_exercise(&c, "Misto"), vec!["cx", "cz"], "principal + vinculado");
    // Associação persistida: a página de cada conteúdo encontra o exercício misto.
    let misto = id_by(&c, "exercises", "title", "Misto");
    for content in ["cx", "cz"] {
        let rel = related(&c, content);
        assert!(rel["exerciseIds"].as_array().unwrap().iter().any(|e| e == misto.as_str()), "{content}");
    }
    assert!(!related(&c, "cy")["exerciseIds"].as_array().unwrap().iter().any(|e| e == misto.as_str()));
}

#[test]
fn selection_from_the_screen_wins_over_an_echoed_content_id() {
    let c = db();
    seed_three(&c);
    let mut pack = multi_pack();
    pack["destination"] = json!({ "contentId": "cx", "contents": [{ "ref": "sel-1", "contentId": "fx" }] });
    run(&c, pack, multi_dest(three())).unwrap();
    assert_eq!(contents_of_exercise(&c, "E2"), vec!["cy"], "contentId ecoado não fixa tudo em cx");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises WHERE content_id = 'fx'"), 0, "IDs do pacote ignorados");
}

#[test]
fn invalid_selections_are_refused_before_writing() {
    let c = db();
    seed_three(&c);
    let cases: Vec<(Vec<SelectedContent>, &str)> = vec![
        (vec![sel("sel-1", "cx", "Ligações"), sel("sel-2", "fx", "Cinemática"), sel("sel-3", "cz", "C")], "não pertence"),
        (vec![sel("sel-1", "cx", "L"), sel("sel-2", "nao-existe", "X"), sel("sel-3", "cz", "C")], "não existe"),
        (vec![sel("sel-1", "cx", "L"), sel("sel-2", "cx", "L"), sel("sel-3", "cz", "C")], "duas vezes"),
        (vec![sel("sel-1", "cx", "L"), sel("sel-1", "cy", "P"), sel("sel-3", "cz", "C")], "duplicada"),
    ];
    for (selection, msg) in cases {
        for apply in [false, true] {
            let err = import_atlas_payload_on(
                &c,
                &AiImportPayload {
                    source: "claude".into(),
                    prompt_template: Some("exercises_only".into()),
                    payload: multi_pack(),
                    apply,
                    destination: Some(multi_dest(selection.clone())),
                    merge_mode: Some("append".into()),
                },
            )
            .unwrap_err();
            assert!(err.contains(msg), "{msg}: {err}");
        }
    }
    c.execute("UPDATE contents SET deleted_at = '2' WHERE id = 'cy'", []).unwrap();
    assert!(run(&c, multi_pack(), multi_dest(three())).unwrap_err().contains("lixeira"));
    // Referência fora da seleção.
    let mut pack = multi_pack();
    pack["exercises"][0]["contentRef"] = json!("sel-9");
    c.execute("UPDATE contents SET deleted_at = NULL WHERE id = 'cy'", []).unwrap();
    assert!(run(&c, pack, multi_dest(three())).unwrap_err().contains("sel-9"));
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0, "nada gravado");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0);
}

#[test]
fn selection_in_the_package_works_without_the_screen_destination() {
    // Chamadas antigas (sem destination.contents na chamada) leem a seleção do pacote.
    let c = db();
    seed_three(&c);
    let mut pack = multi_pack();
    pack["destination"] = json!({ "contents": [
        { "ref": "sel-1", "contentId": "cx" }, { "ref": "sel-2", "contentId": "cy" }, { "ref": "sel-3", "contentId": "cz" } ] });
    let dest = AiImportDestination { contents: None, ..multi_dest(vec![]) };
    run(&c, pack, dest).unwrap();
    assert_eq!(contents_of_exercise(&c, "Misto"), vec!["cx", "cz"]);
}

#[test]
fn a_pinned_single_content_still_receives_everything_like_before() {
    let c = db();
    seed_three(&c);
    let dest = AiImportDestination {
        content_id: Some("cy".into()),
        placement: Some("existing_content".into()),
        ..multi_dest(three())
    };
    run(&c, multi_pack(), dest).unwrap();
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises WHERE content_id = 'cy'"), 4);
    assert_eq!(count(&c, "SELECT COUNT(*) FROM material_links"), 0, "sem vínculos extras");
}

#[test]
fn old_packages_without_selection_import_exactly_as_before() {
    let c = db();
    seed_three(&c);
    let pack = json!({ "format": "atlas-ai-v1", "version": 1,
        "exercises": [ { "title": "Antigo", "stemMd": "?", "kind": "discursive", "contentTitle": "Polaridade" } ] });
    run(&c, pack, AiImportDestination { contents: None, ..multi_dest(vec![]) }).unwrap();
    assert_eq!(contents_of_exercise(&c, "Antigo"), vec!["cy"], "associação por nome, como antes");
}

/// Pré-release 0.6.0: ID real inventado pela IA (exercício, flashcard, tarefa, conteúdo ou destino)
/// é recusado com mensagem clara antes de gravar — nem `ai_imports`, nem itens parciais.
#[test]
fn rc060_unknown_ids_from_the_ai_are_refused_before_writing() {
    let c = db();
    seed_three(&c);
    let snapshot = |c: &Connection| {
        [
            "SELECT COUNT(*) FROM exercises",
            "SELECT COUNT(*) FROM flashcards",
            "SELECT COUNT(*) FROM tasks",
            "SELECT COUNT(*) FROM contents",
            "SELECT COUNT(*) FROM ai_imports",
            "SELECT COUNT(*) FROM material_links",
        ]
        .map(|q| count(c, q))
    };
    let before = snapshot(&c);
    let subject_dest = AiImportDestination { contents: None, ..multi_dest(vec![]) };
    let cases = [
        json!({ "format": "atlas-ai-v1", "version": 1,
            "exercises": [ { "title": "Q1", "stemMd": "?", "kind": "discursive", "contentId": "inventado-1" } ] }),
        json!({ "format": "atlas-ai-v1", "version": 1,
            "exercises": [ { "title": "Ok", "stemMd": "?", "kind": "discursive" },
                           { "title": "Q2", "stemMd": "?", "kind": "discursive", "subjectId": "nao-existe" } ] }),
        json!({ "format": "atlas-ai-v1", "version": 1,
            "flashcards": [ { "frontMd": "F", "backMd": "B", "contentId": "inventado-2" } ] }),
        json!({ "format": "atlas-ai-v1", "version": 1,
            "tasks": [ { "title": "T", "contentId": "inventado-3" } ] }),
        json!({ "format": "atlas-ai-v1", "version": 1,
            "contents": [ { "title": "Mescla", "contentId": "inventado-4", "notesMd": "x" } ] }),
        json!({ "format": "atlas-ai-v1", "version": 1,
            "exercises": [ { "title": "Q3", "stemMd": "?", "kind": "discursive", "contentId": 42 } ] }),
    ];
    for (i, payload) in cases.iter().enumerate() {
        for apply in [false, true] {
            let err = import_atlas_payload_on(
                &c,
                &AiImportPayload {
                    source: "claude".into(),
                    prompt_template: None,
                    payload: payload.clone(),
                    apply,
                    destination: Some(subject_dest.clone()),
                    merge_mode: None,
                },
            )
            .unwrap_err();
            assert!(err.contains("Nada foi importado"), "caso {i}: {err}");
            assert!(!err.contains("FOREIGN KEY"), "caso {i}: mensagem técnica: {err}");
        }
        assert_eq!(snapshot(&c), before, "caso {i}: algo foi gravado");
    }

    // Item de outra disciplina e conteúdo na lixeira também são recusados.
    let foreign = json!({ "format": "atlas-ai-v1", "version": 1,
        "exercises": [ { "title": "Q4", "stemMd": "?", "kind": "discursive", "contentId": "fx" } ] });
    assert!(run(&c, foreign, subject_dest.clone()).unwrap_err().contains("outra disciplina"));
    c.execute("UPDATE contents SET deleted_at = '2' WHERE id = 'cz'", []).unwrap();
    let trashed = json!({ "format": "atlas-ai-v1", "version": 1,
        "exercises": [ { "title": "Q5", "stemMd": "?", "kind": "discursive", "contentId": "cz" } ] });
    assert!(run(&c, trashed, subject_dest.clone()).unwrap_err().contains("lixeira"));
    assert_eq!(snapshot(&c), before);

    // IDs reais e campos vazios/nulos continuam aceitos (compatibilidade atlas-ai-v1).
    let ok = json!({ "format": "atlas-ai-v1", "version": 1,
        "exercises": [ { "title": "Real", "stemMd": "?", "kind": "discursive", "contentId": "cy" },
                       { "title": "Vazio", "stemMd": "?", "kind": "discursive", "contentId": "", "subjectId": null } ] });
    run(&c, ok, subject_dest).unwrap();
    assert_eq!(contents_of_exercise(&c, "Real"), vec!["cy"]);
}

/// Destino ecoado pela IA (sem destino da tela) com IDs inexistentes ou incoerentes é recusado.
#[test]
fn rc060_destination_ids_must_exist_and_be_coherent() {
    let c = db();
    seed_three(&c);
    let before = count(&c, "SELECT COUNT(*) FROM ai_imports");
    let base = |dest: Value| json!({ "format": "atlas-ai-v1", "version": 1, "destination": dest,
        "exercises": [ { "title": "Q", "stemMd": "?", "kind": "discursive" } ] });
    for (dest, expect) in [
        (json!({ "subjectId": "fantasma" }), "não existe"),
        (json!({ "courseId": "co", "subjectId": "quim", "contentId": "fantasma" }), "não existe"),
        (json!({ "courseId": "co", "subjectId": "fis", "contentId": "cx" }), "não é coerente"),
        (json!({ "subjectId": "quim", "unitId": "u-fantasma" }), "não existe"),
    ] {
        let err = import_atlas_payload_on(
            &c,
            &AiImportPayload {
                source: "gpt".into(),
                prompt_template: None,
                payload: base(dest.clone()),
                apply: true,
                destination: None,
                merge_mode: None,
            },
        )
        .unwrap_err();
        assert!(err.contains(expect), "{dest}: {err}");
    }
    assert_eq!(count(&c, "SELECT COUNT(*) FROM ai_imports"), before);
}

/// Seleção `sel-N` vinda só do pacote: os conteúdos precisam ser da mesma disciplina, e os
/// exercícios ficam na disciplina deles.
#[test]
fn rc060_package_selection_without_subject_uses_one_subject_only() {
    let c = db();
    seed_three(&c);
    let mixed = {
        let mut p = multi_pack();
        p["destination"] = json!({ "contents": [
            { "ref": "sel-1", "contentId": "cx" }, { "ref": "sel-2", "contentId": "fx" }, { "ref": "sel-3", "contentId": "cz" } ] });
        p
    };
    let no_dest = AiImportDestination::default();
    let err = run(&c, mixed, no_dest.clone()).unwrap_err();
    assert!(err.contains("não pertence à disciplina"), "{err}");
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises"), 0);

    let mut same = multi_pack();
    same["destination"] = json!({ "contents": [
        { "ref": "sel-1", "contentId": "cx" }, { "ref": "sel-2", "contentId": "cy" }, { "ref": "sel-3", "contentId": "cz" } ] });
    run(&c, same, no_dest).unwrap();
    assert_eq!(count(&c, "SELECT COUNT(*) FROM exercises WHERE subject_id <> 'quim'"), 0);
    assert_eq!(contents_of_exercise(&c, "Misto"), vec!["cx", "cz"]);
}
