//! Busca textual nos trechos de PDFs processados (IATLAS 0.5.2.5, ATL-018).
//!
//! Antes: `LIKE` sobre `lower(content)` (que no SQLite só converte ASCII), no máximo 5 termos
//! em OR e resultado ordenado por **número da página**, não por relevância. Uma pergunta sem
//! acento ("moleculas") não encontrava "moléculas", e as primeiras páginas de qualquer
//! documento que contivesse uma palavra comum vinham antes do trecho realmente relevante.
//!
//! Agora: texto e termos são comparados sem acentos e sem diferenciar maiúsculas; os termos são
//! radicais enviados pelo frontend (prefixo de palavra); a ordenação usa BM25 calculado sobre
//! todos os trechos no escopo. Nada é gravado: a busca é somente leitura.

use rusqlite::{params, Connection};
use serde_json::{json, Value};

/// Máximo de termos considerados por consulta.
const MAX_TERMS: usize = 8;
/// Máximo de candidatos mantidos em memória com o texto completo.
const MAX_CANDIDATES: usize = 4_000;
const BM25_K1: f64 = 1.2;
const BM25_B: f64 = 0.75;

/// Minúsculas sem acentos (Latin-1 + Latin Extended-A comuns no português).
pub(crate) fn fold_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let mapped = match ch {
            'á' | 'à' | 'â' | 'ã' | 'ä' | 'å' | 'Á' | 'À' | 'Â' | 'Ã' | 'Ä' | 'Å' => 'a',
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' | 'Ó' | 'Ò' | 'Ô' | 'Õ' | 'Ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
            'ç' | 'Ç' => 'c',
            'ñ' | 'Ñ' => 'n',
            _ => {
                for lc in ch.to_lowercase() {
                    out.push(lc);
                }
                continue;
            }
        };
        out.push(mapped);
    }
    out
}

/// Termos da consulta: normalizados, com 3+ caracteres, sem repetição.
pub(crate) fn query_terms(query: &str) -> Vec<String> {
    let mut terms: Vec<String> = Vec::new();
    for raw in query.split(|c: char| !c.is_alphanumeric()) {
        let t = fold_text(raw);
        if t.chars().count() < 3 || terms.contains(&t) {
            continue;
        }
        terms.push(t);
        if terms.len() >= MAX_TERMS {
            break;
        }
    }
    terms
}

struct Candidate {
    id: String,
    library_item_id: String,
    page_number: i64,
    content: String,
    subject_id: Option<String>,
    title: String,
    tf: Vec<u32>,
    words: usize,
}

/// Conta, para cada termo, quantas palavras do texto começam com ele.
fn term_frequencies(folded: &str, terms: &[String]) -> (Vec<u32>, usize) {
    let mut tf = vec![0u32; terms.len()];
    let mut words = 0usize;
    for w in folded.split(|c: char| !c.is_alphanumeric()) {
        if w.is_empty() {
            continue;
        }
        words += 1;
        for (i, t) in terms.iter().enumerate() {
            if w.starts_with(t.as_str()) {
                tf[i] += 1;
            }
        }
    }
    (tf, words)
}

/// Busca ranqueada (BM25) nos trechos de documentos ativos (fora da Lixeira).
pub(crate) fn search_segments(
    conn: &Connection,
    query: &str,
    subject_id: Option<&str>,
    limit: i64,
) -> Result<Vec<Value>, String> {
    let lim = limit.clamp(1, 40) as usize;
    let terms = query_terms(query);
    if terms.is_empty() {
        return Ok(vec![]);
    }

    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.library_item_id, s.page_number, s.content, s.subject_id,
                    COALESCE(l.title, 'Documento')
             FROM document_segments s
             LEFT JOIN library_items l ON l.id = s.library_item_id
             WHERE l.deleted_at IS NULL
               AND (?1 IS NULL OR s.subject_id = ?1)",
        )
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![subject_id]).map_err(|e| e.to_string())?;

    let mut total_docs = 0usize;
    let mut total_words = 0usize;
    let mut df = vec![0usize; terms.len()];
    let mut candidates: Vec<Candidate> = Vec::new();

    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let content: String = row.get(3).map_err(|e| e.to_string())?;
        let folded = fold_text(&content);
        let (tf, words) = term_frequencies(&folded, &terms);
        total_docs += 1;
        total_words += words;
        let mut any = false;
        for (i, n) in tf.iter().enumerate() {
            if *n > 0 {
                df[i] += 1;
                any = true;
            }
        }
        if !any || candidates.len() >= MAX_CANDIDATES {
            continue;
        }
        candidates.push(Candidate {
            id: row.get(0).map_err(|e| e.to_string())?,
            library_item_id: row.get(1).map_err(|e| e.to_string())?,
            page_number: row.get(2).map_err(|e| e.to_string())?,
            content,
            subject_id: row.get::<_, Option<String>>(4).ok().flatten(),
            title: row.get(5).map_err(|e| e.to_string())?,
            tf,
            words,
        });
    }
    if candidates.is_empty() {
        return Ok(vec![]);
    }

    let n = total_docs.max(1) as f64;
    let avg_len = (total_words as f64 / n).max(1.0);
    let idf: Vec<f64> = df
        .iter()
        .map(|&d| (1.0 + (n - d as f64 + 0.5) / (d as f64 + 0.5)).ln())
        .collect();

    let mut scored: Vec<(f64, usize, Candidate)> = candidates
        .into_iter()
        .map(|c| {
            let len_norm = 1.0 - BM25_B + BM25_B * (c.words as f64 / avg_len);
            let mut score = 0.0;
            let mut matched = 0usize;
            for (i, &f) in c.tf.iter().enumerate() {
                if f == 0 {
                    continue;
                }
                matched += 1;
                let f = f as f64;
                score += idf[i] * (f * (BM25_K1 + 1.0)) / (f + BM25_K1 * len_norm);
            }
            (score, matched, c)
        })
        .collect();

    scored.sort_by(|a, b| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.2.page_number.cmp(&b.2.page_number))
    });

    Ok(scored
        .into_iter()
        .take(lim)
        .map(|(score, matched, c)| {
            json!({
                "id": c.id,
                "libraryItemId": c.library_item_id,
                "pageNumber": c.page_number,
                "content": c.content,
                "subjectId": c.subject_id,
                "documentTitle": c.title,
                "score": score,
                "matchedTerms": matched,
            })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::run_migrations;

    fn db() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        run_migrations(&c).unwrap();
        c
    }

    fn item(c: &Connection, id: &str, title: &str) {
        c.execute(
            "INSERT INTO library_items (id, title, kind, path, created_at, updated_at)
             VALUES (?1, ?2, 'pdf', 'x.pdf', '1', '1')",
            params![id, title],
        )
        .unwrap();
    }

    fn seg(c: &Connection, id: &str, item: &str, page: i64, text: &str, subject: Option<&str>) {
        c.execute(
            "INSERT INTO document_segments (id, library_item_id, page_number, position, content, subject_id, created_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5, '1')",
            params![id, item, page, text, subject],
        )
        .unwrap();
    }

    #[test]
    fn atl018_fold_text_removes_portuguese_accents() {
        assert_eq!(fold_text("Moléculas, ÁGUA, ligação, pôr, Über"), "moleculas, agua, ligacao, por, uber");
        assert_eq!(query_terms("Eletronegatividade das moléculas"), vec!["eletronegatividade", "das", "moleculas"]);
    }

    #[test]
    fn atl018_accentless_query_finds_accented_text() {
        let c = db();
        item(&c, "lib", "Apostila de Química");
        seg(&c, "s1", "lib", 3, "As moléculas polares têm momento dipolar.", None);
        let hits = search_segments(&c, "molecul", None, 5).unwrap();
        assert_eq!(hits.len(), 1, "sem acento na consulta ainda encontra 'moléculas'");
        assert_eq!(hits[0]["pageNumber"], 3);
    }

    #[test]
    fn atl018_results_are_ranked_by_relevance_not_page_order() {
        let c = db();
        item(&c, "lib", "Apostila");
        // Página 1 só tem uma palavra genérica; a página 9 trata do tema.
        seg(&c, "s1", "lib", 1, "Introdução geral sobre moléculas e o estudo da matéria.", None);
        seg(&c, "s2", "lib", 9, "Eletronegatividade é a tendência de um átomo atrair elétrons. A eletronegatividade cresce no período.", None);
        seg(&c, "s3", "lib", 2, "Tabela de conteúdo e moléculas do cotidiano.", None);
        let hits = search_segments(&c, "eletronegativ molecul", None, 3).unwrap();
        assert_eq!(hits[0]["pageNumber"], 9, "trecho com o termo específico vem primeiro");
        assert!(hits[0]["score"].as_f64().unwrap() > hits[1]["score"].as_f64().unwrap());
    }

    #[test]
    fn atl018_trashed_documents_and_other_subjects_are_excluded() {
        let c = db();
        item(&c, "a", "Química");
        item(&c, "b", "Química antiga");
        seg(&c, "s1", "a", 1, "polaridade das ligações", Some("quim"));
        seg(&c, "s2", "b", 1, "polaridade das ligações", Some("quim"));
        seg(&c, "s3", "a", 2, "polaridade em outro contexto", Some("port"));
        c.execute("UPDATE library_items SET deleted_at = '2026-12-02' WHERE id = 'b'", []).unwrap();
        let hits = search_segments(&c, "polar", Some("quim"), 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0]["id"], "s1");
    }

    #[test]
    fn atl018_empty_or_short_queries_return_nothing() {
        let c = db();
        item(&c, "lib", "Doc");
        seg(&c, "s1", "lib", 1, "texto qualquer", None);
        assert!(search_segments(&c, "", None, 5).unwrap().is_empty());
        assert!(search_segments(&c, "a é", None, 5).unwrap().is_empty());
        assert!(search_segments(&c, "inexistente", None, 5).unwrap().is_empty());
    }

    #[test]
    fn atl018_unicode_text_does_not_panic() {
        let c = db();
        item(&c, "lib", "Doc");
        seg(&c, "s1", "lib", 1, "Fórmula: ΔH = −286 kJ/mol 🧪 — 化学 e\u{301} combinado", None);
        let hits = search_segments(&c, "formula 化学", None, 5).unwrap();
        assert_eq!(hits.len(), 1);
    }
}
