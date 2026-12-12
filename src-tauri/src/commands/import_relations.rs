//! atlas-ai-v1 — referências locais e relações entre materiais (0.5.2.6).
//!
//! A IA externa nunca recebe nem inventa IDs do banco. Ela identifica o que cria com
//! referências locais (`"ref": "c-eletroneg"`), válidas só dentro do mesmo JSON:
//!
//! - conteúdos: `ref`
//! - exercícios / flashcards / mapas mentais: `ref`, `contentRef` (principal) e/ou
//!   `contentRefs` (N:N), `anchor` opcional (`{ "section": "notes", "text": "trecho" }`)
//! - `relations: [{ "from": ref, "to": ref, "relation"?: "...", "anchor"?: {...} }]`
//!
//! O importador resolve as referências para os IDs reais criados na mesma transação e grava
//! as relações em `material_links`. Referência desconhecida ou repetida recusa a importação
//! inteira antes de gravar qualquer coisa. O destino escolhido pelo usuário continua tendo
//! precedência: com um conteúdo de destino fixado, tudo é associado a ele.
//!
//! Pacotes antigos (sem nenhum desses campos) são importados exatamente como antes.
//!
//! 0.6.0 — exercícios a partir de vários conteúdos existentes: a tela envia a seleção em
//! `destination.contents = [{ "ref": "sel-1", "contentId": "<id real>", "title": "..." }]`. Essas
//! referências valem como referências de conteúdo; o importador confere que cada conteúdo existe,
//! não está na lixeira e pertence à disciplina de destino, e só então as troca pelos IDs reais.

use super::study::{link, LinkInput};
use crate::db::new_id;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// Prefixo das referências no mapa título→id do importador. O NUL nunca aparece num título
/// real, então uma referência não colide com a busca por nome.
const REF_PREFIX: &str = "\u{0}ref:";
const MAX_REF_LEN: usize = 64;
pub(crate) const RELATION_KINDS: [&str; 5] = ["related", "prerequisite", "practice", "review", "explains"];
const MAX_MAP_NODES: usize = 150;
const MAX_MAP_DEPTH: usize = 5;

/// Limite de conteúdos selecionados num único pedido (o mesmo da tela).
pub(crate) const MAX_SELECTED_CONTENTS: usize = 40;

/// Conteúdo existente escolhido na tela para receber exercícios (0.6.0).
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SelectedContent {
    #[serde(rename = "ref")]
    pub reference: String,
    pub content_id: String,
    #[serde(default)]
    pub title: Option<String>,
}

/// `destination.contents` do pacote (quando a chamada não traz a seleção à parte).
pub(crate) fn selection_from_payload(payload: &Value) -> Result<Vec<SelectedContent>, String> {
    match payload.get("destination").and_then(|d| d.get("contents")) {
        None | Some(Value::Null) => Ok(Vec::new()),
        Some(v) => serde_json::from_value::<Vec<SelectedContent>>(v.clone())
            .map_err(|_| "destination.contents: lista de conteúdos selecionados inválida".to_string()),
    }
}

/// Confere a seleção sem gravar: cada conteúdo existe, não está na lixeira e é da disciplina.
pub(crate) fn check_selection(
    conn: &Connection,
    selection: &[SelectedContent],
    subject_id: Option<&str>,
) -> Result<(), String> {
    for s in selection {
        let label = s.title.clone().unwrap_or_else(|| s.reference.clone());
        let owner: Option<String> = conn
            .query_row(
                "SELECT subject_id FROM contents WHERE id = ?1 AND deleted_at IS NULL",
                params![s.content_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(owner) = owner else {
            return Err(format!("O conteúdo selecionado \"{label}\" não existe mais (ou está na lixeira). Refaça a seleção."));
        };
        if let Some(sid) = subject_id {
            if owner != sid {
                return Err(format!("O conteúdo selecionado \"{label}\" não pertence à disciplina de destino."));
            }
        }
    }
    Ok(())
}

/// Sem disciplina de destino, a seleção define a disciplina: todos os conteúdos precisam ser da
/// mesma (senão um exercício ficaria numa disciplina e o conteúdo noutra).
pub(crate) fn subject_of_selection(conn: &Connection, selection: &[SelectedContent]) -> Result<Option<String>, String> {
    let Some(first) = selection.first() else { return Ok(None) };
    conn.query_row(
        "SELECT subject_id FROM contents WHERE id = ?1 AND deleted_at IS NULL",
        params![first.content_id],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

/// IDs reais do destino já resolvido (tela ou eco do pacote).
#[derive(Debug, Default, Clone, Copy)]
pub(crate) struct DestinationIds<'a> {
    pub course_id: Option<&'a str>,
    pub subject_id: Option<&'a str>,
    pub unit_id: Option<&'a str>,
    pub content_id: Option<&'a str>,
}

/// (tabela, rótulo no singular, a tabela tem lixeira)
fn id_table(key: &str) -> Option<(&'static str, &'static str, bool)> {
    match key {
        "courseId" => Some(("courses", "um curso", false)),
        "subjectId" => Some(("subjects", "uma disciplina", false)),
        "unitId" => Some(("units", "uma unidade", true)),
        "contentId" => Some(("contents", "um conteúdo", true)),
        _ => None,
    }
}

/// Dono de uma linha: `Some(Some(pai))` existe (fora da lixeira); `Some(None)` existe sem pai;
/// `None` não existe. Pai: curso da disciplina, disciplina da unidade/do conteúdo.
fn lookup(conn: &Connection, key: &str, id: &str) -> Result<Option<Option<String>>, String> {
    let sql = match key {
        "courseId" => "SELECT NULL FROM courses WHERE id = ?1",
        "subjectId" => "SELECT course_id FROM subjects WHERE id = ?1",
        "unitId" => "SELECT subject_id FROM units WHERE id = ?1 AND deleted_at IS NULL",
        "contentId" => "SELECT subject_id FROM contents WHERE id = ?1 AND deleted_at IS NULL",
        _ => return Ok(None),
    };
    conn.query_row(sql, params![id], |r| r.get::<_, Option<String>>(0))
        .optional()
        .map_err(|e| e.to_string())
}

fn item_label(v: &Value) -> Option<String> {
    ["title", "name", "front", "label"]
        .iter()
        .find_map(|k| v.get(*k).and_then(|x| x.as_str()))
        .map(|s| s.chars().take(60).collect())
}

fn missing(key: &str, id: &str, place: &str) -> String {
    let (_, what, trash) = id_table(key).unwrap_or(("", "um item", false));
    let lixeira = if trash { " (ou que está na lixeira)" } else { "" };
    format!(
        "O pacote aponta para {what} que não existe neste Atlas{lixeira}: {key} \"{id}\" {place}. \
         Nada foi importado. Gere o pacote de novo a partir da tela (a IA não deve inventar IDs) \
         ou remova esse campo."
    )
}

/// 0.6.0 (pré-release): todo ID real citado no pacote — destino e itens — precisa existir neste
/// Atlas, fora da lixeira, e ser coerente com o destino. Roda antes de gravar qualquer coisa,
/// na prévia e na aplicação; antes, um `contentId` inventado pela IA só falhava no meio da
/// gravação (chave estrangeira, mensagem técnica) ou criava um conteúdo novo sem aviso.
pub(crate) fn validate_existing_ids(conn: &Connection, payload: &Value, dest: DestinationIds) -> Result<(), String> {
    // 1. Destino resolvido.
    let mut parent: Option<String> = None;
    for (key, id) in [
        ("courseId", dest.course_id),
        ("subjectId", dest.subject_id),
        ("unitId", dest.unit_id),
        ("contentId", dest.content_id),
    ] {
        let Some(id) = id.map(str::trim) else { continue };
        if id.is_empty() {
            continue;
        }
        let owner = lookup(conn, key, id)?.ok_or_else(|| missing(key, id, "no destino"))?;
        let expected = match key {
            "subjectId" => dest.course_id,
            "unitId" | "contentId" => dest.subject_id,
            _ => None,
        };
        if let (Some(exp), Some(own)) = (expected, owner.as_deref()) {
            if exp != own {
                return Err(format!(
                    "O destino não é coerente: {key} \"{id}\" pertence a outra disciplina (ou curso) que não a escolhida. \
                     Escolha o destino de novo na tela. Nada foi importado."
                ));
            }
        }
        parent = owner.or(parent);
    }
    let _ = parent;

    // 2. IDs citados pelos itens do pacote (o bloco `destination` já foi tratado acima).
    fn walk(
        conn: &Connection,
        v: &Value,
        label: Option<String>,
        dest_subject: Option<&str>,
        top: bool,
    ) -> Result<(), String> {
        match v {
            Value::Object(map) => {
                let here = item_label(v).or(label);
                let place = here.as_deref().map(|l| format!("em \"{l}\"")).unwrap_or_else(|| "no pacote".into());
                for (k, child) in map {
                    if top && k == "destination" {
                        continue;
                    }
                    if id_table(k).is_some() {
                        match child {
                            Value::Null => {}
                            Value::String(id) if id.trim().is_empty() => {}
                            Value::String(id) => {
                                let id = id.trim();
                                let owner = lookup(conn, k, id)?.ok_or_else(|| missing(k, id, &place))?;
                                if let (true, Some(ds), Some(own)) =
                                    (matches!(k.as_str(), "unitId" | "contentId"), dest_subject, owner.as_deref())
                                {
                                    if ds != own {
                                        return Err(format!(
                                            "{k} \"{id}\" {place} pertence a outra disciplina, não à disciplina de destino. \
                                             Nada foi importado."
                                        ));
                                    }
                                }
                            }
                            _ => return Err(format!("{k} {place} precisa ser um texto (ID do Atlas). Nada foi importado.")),
                        }
                        continue;
                    }
                    walk(conn, child, here.clone(), dest_subject, false)?;
                }
                Ok(())
            }
            Value::Array(items) => {
                for it in items {
                    walk(conn, it, label.clone(), dest_subject, false)?;
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }
    walk(conn, payload, None, dest.subject_id, true)
}

/// Liga as referências `sel-N` aos IDs reais (depois de `check_selection`).
pub(crate) fn bind_selection(
    conn: &Connection,
    selection: &[SelectedContent],
    subject_id: Option<&str>,
    map: &mut HashMap<String, String>,
) -> Result<(), String> {
    check_selection(conn, selection, subject_id)?;
    for s in selection {
        map.insert(format!("{REF_PREFIX}{}", s.reference.trim()), s.content_id.clone());
    }
    Ok(())
}

fn ref_of(v: &Value) -> Option<&str> {
    v.get("ref").and_then(|r| r.as_str())
}

/// Registra a referência de um conteúdo criado ou complementado.
pub(crate) fn remember_content_ref(map: &mut HashMap<String, String>, c: &Value, content_id: &str) {
    if let Some(r) = ref_of(c) {
        map.insert(format!("{REF_PREFIX}{r}"), content_id.to_string());
    }
}

pub(crate) fn content_by_ref(map: &HashMap<String, String>, r: &str) -> Option<String> {
    map.get(&format!("{REF_PREFIX}{r}")).cloned()
}

/// `contentRef` primeiro, depois `contentRefs`, sem repetição.
pub(crate) fn content_refs_of(v: &Value) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    if let Some(r) = v.get("contentRef").and_then(|x| x.as_str()) {
        out.push(r.to_string());
    }
    if let Some(arr) = v.get("contentRefs").and_then(|x| x.as_array()) {
        for r in arr.iter().filter_map(|x| x.as_str()) {
            if !out.iter().any(|o| o == r) {
                out.push(r.to_string());
            }
        }
    }
    out
}

/// Conteúdo principal de um material: destino fixado > referência local > (nome, resolvido fora).
pub(crate) fn primary_content(
    dest_content: Option<&str>,
    material: &Value,
    content_map: &HashMap<String, String>,
) -> Option<String> {
    if let Some(c) = dest_content {
        return Some(c.to_string());
    }
    content_refs_of(material)
        .first()
        .and_then(|r| content_by_ref(content_map, r))
}

// ---------------------------------------------------------------------------
// Validação (antes de abrir a transação)
// ---------------------------------------------------------------------------

fn each_content<'a>(payload: &'a Value, out: &mut Vec<(String, &'a Value)>) {
    fn contents_of<'a>(v: &'a Value, path: &str, out: &mut Vec<(String, &'a Value)>) {
        if let Some(arr) = v.get("contents").and_then(|x| x.as_array()) {
            for (i, c) in arr.iter().enumerate() {
                out.push((format!("{path}contents[{i}]"), c));
            }
        }
    }
    fn subject<'a>(s: &'a Value, path: &str, out: &mut Vec<(String, &'a Value)>) {
        contents_of(s, path, out);
        if let Some(units) = s.get("units").and_then(|x| x.as_array()) {
            for (i, u) in units.iter().enumerate() {
                contents_of(u, &format!("{path}units[{i}]."), out);
            }
        }
    }
    if let Some(courses) = payload.get("courses").and_then(|x| x.as_array()) {
        for (ci, c) in courses.iter().enumerate() {
            if let Some(subs) = c.get("subjects").and_then(|x| x.as_array()) {
                for (si, s) in subs.iter().enumerate() {
                    subject(s, &format!("courses[{ci}].subjects[{si}]."), out);
                }
            }
        }
    }
    if let Some(subs) = payload.get("subjects").and_then(|x| x.as_array()) {
        for (si, s) in subs.iter().enumerate() {
            subject(s, &format!("subjects[{si}]."), out);
        }
    }
    contents_of(payload, "", out);
}

fn check_ref(r: &Value, path: &str) -> Result<String, String> {
    let s = r
        .as_str()
        .ok_or_else(|| format!("{path}: a referência local deve ser texto"))?;
    let t = s.trim();
    if t.is_empty() || t.len() > MAX_REF_LEN {
        return Err(format!("{path}: referência local vazia ou longa demais (até {MAX_REF_LEN} caracteres)"));
    }
    Ok(t.to_string())
}

/// Verifica referências: únicas, conhecidas, tipos de relação válidos, mapas mentais razoáveis.
#[cfg(test)]
pub(crate) fn validate_refs(payload: &Value) -> Result<(), String> {
    validate_refs_with(payload, &selection_from_payload(payload)?)
}

/// Como `validate_refs`, com a seleção de conteúdos existentes vinda da tela (0.6.0).
pub(crate) fn validate_refs_with(payload: &Value, selection: &[SelectedContent]) -> Result<(), String> {
    let mut contents: Vec<(String, &Value)> = Vec::new();
    each_content(payload, &mut contents);
    if selection.len() > MAX_SELECTED_CONTENTS {
        return Err(format!("Selecione no máximo {MAX_SELECTED_CONTENTS} conteúdos por pedido."));
    }

    let mut content_refs: HashSet<String> = HashSet::new();
    let mut all_refs: HashMap<String, String> = HashMap::new(); // ref -> caminho
    let add = |r: String, path: String, all: &mut HashMap<String, String>| -> Result<(), String> {
        if let Some(prev) = all.get(&r) {
            return Err(format!("Referência local duplicada \"{r}\" em {prev} e {path}"));
        }
        all.insert(r, path);
        Ok(())
    };
    let mut selected_ids: HashSet<&str> = HashSet::new();
    for (i, s) in selection.iter().enumerate() {
        let path = format!("destination.contents[{i}]");
        let r = check_ref(&Value::String(s.reference.clone()), &format!("{path}.ref"))?;
        if s.content_id.trim().is_empty() {
            return Err(format!("{path}: conteúdo selecionado sem identificador"));
        }
        if !selected_ids.insert(s.content_id.as_str()) {
            return Err(format!("{path}: o mesmo conteúdo foi selecionado duas vezes"));
        }
        content_refs.insert(r.clone());
        add(r, format!("{path}.ref"), &mut all_refs)?;
    }
    for (path, c) in &contents {
        if let Some(r) = c.get("ref") {
            let r = check_ref(r, &format!("{path}.ref"))?;
            content_refs.insert(r.clone());
            add(r, format!("{path}.ref"), &mut all_refs)?;
        }
    }
    let materials = [("exercises", "exercício"), ("flashcards", "flashcard"), ("mindMaps", "mapa mental")];
    for (key, _) in materials {
        if let Some(arr) = payload.get(key).and_then(|x| x.as_array()) {
            for (i, m) in arr.iter().enumerate() {
                let path = format!("{key}[{i}]");
                if let Some(r) = m.get("ref") {
                    let r = check_ref(r, &format!("{path}.ref"))?;
                    add(r, format!("{path}.ref"), &mut all_refs)?;
                }
                if let Some(v) = m.get("contentRefs") {
                    if !v.is_array() {
                        return Err(format!("{path}.contentRefs: deve ser uma lista de referências"));
                    }
                }
                for r in content_refs_of(m) {
                    if !content_refs.contains(&r) {
                        return Err(format!(
                            "{path}: contentRef \"{r}\" não corresponde a nenhum conteúdo deste JSON"
                        ));
                    }
                }
            }
        }
    }
    if let Some(maps) = payload.get("mindMaps").and_then(|x| x.as_array()) {
        for (i, m) in maps.iter().enumerate() {
            let n = count_map_nodes(m.get("branches"), 1)
                .map_err(|e| format!("mindMaps[{i}]: {e}"))?;
            if n + 1 > MAX_MAP_NODES {
                return Err(format!("mindMaps[{i}]: mapa grande demais (máximo {MAX_MAP_NODES} nós)"));
            }
        }
    }
    if let Some(rels) = payload.get("relations") {
        let arr = rels
            .as_array()
            .ok_or_else(|| "relations: deve ser uma lista".to_string())?;
        for (i, rel) in arr.iter().enumerate() {
            let path = format!("relations[{i}]");
            let from = check_ref(rel.get("from").unwrap_or(&Value::Null), &format!("{path}.from"))?;
            let to = check_ref(rel.get("to").unwrap_or(&Value::Null), &format!("{path}.to"))?;
            for r in [&from, &to] {
                if !all_refs.contains_key(r) {
                    return Err(format!("{path}: referência \"{r}\" não existe neste JSON"));
                }
            }
            if from == to {
                return Err(format!("{path}: um material não pode ser relacionado a ele mesmo"));
            }
            if let Some(k) = rel.get("relation").and_then(|x| x.as_str()) {
                if !RELATION_KINDS.contains(&k) {
                    return Err(format!(
                        "{path}.relation: \"{k}\" não é suportado (use {})",
                        RELATION_KINDS.join(", ")
                    ));
                }
            }
        }
    }
    Ok(())
}

fn count_map_nodes(branches: Option<&Value>, depth: usize) -> Result<usize, String> {
    let Some(b) = branches else { return Ok(0) };
    let arr = b.as_array().ok_or_else(|| "branches deve ser uma lista".to_string())?;
    if depth > MAX_MAP_DEPTH {
        return Err(format!("profundidade máxima de {MAX_MAP_DEPTH} níveis"));
    }
    let mut n = 0;
    for x in arr {
        if x.get("label").and_then(|l| l.as_str()).map(str::trim).unwrap_or("").is_empty() {
            return Err("todo ramo precisa de \"label\"".into());
        }
        n += 1 + count_map_nodes(x.get("children"), depth + 1)?;
    }
    Ok(n)
}

// ---------------------------------------------------------------------------
// Gravação (dentro da transação do importador)
// ---------------------------------------------------------------------------

/// Índice das referências já resolvidas nesta importação (materiais além de conteúdos).
#[derive(Default)]
pub(crate) struct MaterialRefs {
    by_ref: HashMap<String, (&'static str, String)>,
}

impl MaterialRefs {
    pub fn remember(&mut self, v: &Value, kind: &'static str, id: &str) {
        if let Some(r) = ref_of(v) {
            self.by_ref.insert(r.to_string(), (kind, id.to_string()));
        }
    }
    fn resolve(&self, r: &str, content_map: &HashMap<String, String>) -> Option<(&'static str, String)> {
        self.by_ref
            .get(r)
            .cloned()
            .or_else(|| content_by_ref(content_map, r).map(|id| ("content", id)))
    }
}

fn anchor_of(v: &Value) -> Option<Value> {
    v.get("anchor").filter(|a| a.is_object()).cloned()
}

/// Relações conteúdo→material além do vínculo direto (`content_id`): conteúdos extras de
/// `contentRefs` e a âncora (trecho das anotações) do conteúdo principal.
#[allow(clippy::too_many_arguments)]
pub(crate) fn link_material_to_contents(
    conn: &Connection,
    material: &Value,
    kind: &str,
    material_id: &str,
    primary: Option<&str>,
    dest_content: Option<&str>,
    content_map: &HashMap<String, String>,
    created: &mut Value,
) -> Result<(), String> {
    let anchor = anchor_of(material);
    let mut targets: Vec<String> = Vec::new();
    if dest_content.is_some() {
        // Destino fixado: tudo pertence a ele; não há outros conteúdos a vincular.
        if let (Some(p), Some(_)) = (primary, anchor.as_ref()) {
            targets.push(p.to_string());
        }
    } else {
        for r in content_refs_of(material) {
            if let Some(cid) = content_by_ref(content_map, &r) {
                let is_primary = primary == Some(cid.as_str());
                if (!is_primary || anchor.is_some()) && !targets.contains(&cid) {
                    targets.push(cid);
                }
            }
        }
    }
    for cid in targets {
        link(
            conn,
            &LinkInput {
                source_type: "content".into(),
                source_id: cid.clone(),
                target_type: kind.into(),
                target_id: material_id.into(),
                relation: Some(if kind == "exercise" { "practice" } else if kind == "flashcard" { "review" } else { "related" }.into()),
                anchor: if primary == Some(cid.as_str()) { anchor.clone() } else { None },
            },
        )?;
        bump(created, "relations");
    }
    Ok(())
}

fn bump(created: &mut Value, key: &str) {
    if let Some(obj) = created.as_object_mut() {
        let n = obj.get(key).and_then(|v| v.as_i64()).unwrap_or(0) + 1;
        obj.insert(key.to_string(), json!(n));
    }
}

/// Mapa mental em árvore (`root` + `branches[{label, children}]`) → grafo do editor,
/// com layout determinístico em camadas (raiz à esquerda).
pub(crate) fn mind_map_graph(m: &Value) -> Value {
    let root_label = m
        .get("root")
        .and_then(|v| v.as_str())
        .or_else(|| m.get("title").and_then(|v| v.as_str()))
        .unwrap_or("Mapa mental");
    let mut nodes: Vec<Value> = Vec::new();
    let mut edges: Vec<Value> = Vec::new();
    let mut next_leaf_y = 0.0_f64;
    const DX: f64 = 260.0;
    const DY: f64 = 80.0;
    const COLORS: [&str; 4] = ["#5b8def", "#3ecf8e", "#e6b84d", "#a78bfa"];

    fn walk(
        branches: Option<&Value>,
        parent: &str,
        depth: usize,
        nodes: &mut Vec<Value>,
        edges: &mut Vec<Value>,
        next_leaf_y: &mut f64,
    ) -> Vec<f64> {
        let mut ys = Vec::new();
        let Some(arr) = branches.and_then(|b| b.as_array()) else { return ys };
        for b in arr {
            let id = format!("n{}", nodes.len() + 1);
            let label = b.get("label").and_then(|l| l.as_str()).unwrap_or("").trim().to_string();
            let idx = nodes.len();
            nodes.push(json!({}));
            let child_ys = walk(b.get("children"), &id, depth + 1, nodes, edges, next_leaf_y);
            let y = if child_ys.is_empty() {
                let y = *next_leaf_y;
                *next_leaf_y += DY;
                y
            } else {
                (child_ys[0] + child_ys[child_ys.len() - 1]) / 2.0
            };
            nodes[idx] = json!({
                "id": id,
                "x": 40.0 + DX * depth as f64,
                "y": 40.0 + y,
                "label": label,
                "color": COLORS[(depth - 1) % COLORS.len()],
                "shape": "rounded",
            });
            edges.push(json!({ "id": format!("e{}", edges.len() + 1), "from": parent, "to": id }));
            ys.push(y);
        }
        ys
    }

    nodes.push(json!({}));
    let ys = walk(m.get("branches"), "n0", 1, &mut nodes, &mut edges, &mut next_leaf_y);
    let root_y = if ys.is_empty() { 0.0 } else { (ys[0] + ys[ys.len() - 1]) / 2.0 };
    nodes[0] = json!({ "id": "n0", "x": 40.0, "y": 40.0 + root_y, "label": root_label, "color": "#1e3a5f", "shape": "oval" });
    json!({
        "nodes": nodes,
        "edges": edges,
        "meta": { "defaultEdgeStyle": "orthogonal", "grid": true, "snap": true, "gridSize": 20 }
    })
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn import_mind_maps(
    conn: &Connection,
    payload: &Value,
    dest_subject: Option<&str>,
    dest_content: Option<&str>,
    content_map: &HashMap<String, String>,
    refs: &mut MaterialRefs,
    ts: &str,
    created: &mut Value,
) -> Result<(), String> {
    let Some(maps) = payload.get("mindMaps").and_then(|v| v.as_array()) else { return Ok(()) };
    for m in maps {
        let title = m.get("title").and_then(|v| v.as_str()).unwrap_or("Mapa mental");
        let cid = primary_content(dest_content, m, content_map);
        let sid: Option<String> = match (&cid, dest_subject) {
            (_, Some(s)) => Some(s.to_string()),
            (Some(c), None) => conn
                .query_row("SELECT subject_id FROM contents WHERE id = ?1", params![c], |r| r.get(0))
                .ok(),
            _ => None,
        };
        let id = new_id();
        conn.execute(
            "INSERT INTO mind_maps (id, title, subject_id, content_id, graph_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![id, title, sid, cid, mind_map_graph(m).to_string(), ts],
        )
        .map_err(|e| e.to_string())?;
        bump(created, "mindMaps");
        refs.remember(m, "mind_map", &id);
        link_material_to_contents(conn, m, "mind_map", &id, cid.as_deref(), dest_content, content_map, created)?;
    }
    Ok(())
}

/// `relations[]` explícitas entre quaisquer materiais criados nesta importação.
pub(crate) fn apply_relations(
    conn: &Connection,
    payload: &Value,
    refs: &MaterialRefs,
    content_map: &HashMap<String, String>,
    created: &mut Value,
) -> Result<(), String> {
    let Some(rels) = payload.get("relations").and_then(|v| v.as_array()) else { return Ok(()) };
    for rel in rels {
        let from = rel.get("from").and_then(|v| v.as_str()).unwrap_or("").trim();
        let to = rel.get("to").and_then(|v| v.as_str()).unwrap_or("").trim();
        let (Some((ft, fid)), Some((tt, tid))) = (refs.resolve(from, content_map), refs.resolve(to, content_map)) else {
            // A validação garante que existem no JSON; se não foram criados é porque a seção
            // foi desmarcada na prévia — a relação é ignorada, nunca apontada para outro item.
            continue;
        };
        if ft == tt && fid == tid {
            continue; // dois refs que caíram no mesmo conteúdo de destino
        }
        link(
            conn,
            &LinkInput {
                source_type: ft.into(),
                source_id: fid,
                target_type: tt.into(),
                target_id: tid,
                relation: rel.get("relation").and_then(|v| v.as_str()).map(str::to_string),
                anchor: anchor_of(rel),
            },
        )?;
        bump(created, "relations");
    }
    Ok(())
}

#[cfg(test)]
#[path = "import_relations_tests.rs"]
mod tests;
