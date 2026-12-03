//! Testes de regressão — ATL-001 / ATL-004 / ATL-007.
//! PDFs são gerados aqui mesmo (sem documentos pessoais versionados).
use super::*;
use crate::db::{run_migrations, with_conn};
use std::sync::Mutex;
use std::time::Instant;

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/// Escapa texto para string PDF com WinAnsiEncoding (Latin-1 via escapes octais).
fn pdf_string(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            c if (c as u32) < 0x80 => out.push(c),
            c if (c as u32) <= 0xFF => out.push_str(&format!("\\{:03o}", c as u32)),
            _ => out.push('?'),
        }
    }
    out
}

/// Gera um PDF mínimo válido, uma linha de texto por página (Helvetica, WinAnsi).
pub(crate) fn build_pdf(pages: &[&str]) -> Vec<u8> {
    let n = pages.len();
    let mut objs: Vec<String> = Vec::new();
    objs.push("<< /Type /Catalog /Pages 2 0 R >>".into());
    let kids: Vec<String> = (0..n).map(|i| format!("{} 0 R", 4 + i * 2)).collect();
    objs.push(format!("<< /Type /Pages /Kids [{}] /Count {n} >>", kids.join(" ")));
    objs.push(
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".into(),
    );
    for (i, text) in pages.iter().enumerate() {
        let content_id = 5 + i * 2;
        objs.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"
        ));
        let stream = format!("BT /F1 12 Tf 72 760 Td ({}) Tj ET", pdf_string(text));
        objs.push(format!(
            "<< /Length {} >>\nstream\n{}\nendstream",
            stream.len(),
            stream
        ));
    }
    let mut out = b"%PDF-1.4\n".to_vec();
    let mut offsets = Vec::new();
    for (i, body) in objs.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n{}\nendobj\n", i + 1, body).as_bytes());
    }
    let xref = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", objs.len() + 1).as_bytes());
    for off in offsets {
        out.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objs.len() + 1
        )
        .as_bytes(),
    );
    out
}

fn test_db() -> Mutex<Connection> {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    run_migrations(&conn).unwrap();
    Mutex::new(conn)
}

fn add_item(db: &Mutex<Connection>, id: &str) {
    with_conn(db, |c| {
        c.execute(
            "INSERT INTO library_items (id, title, kind, path, created_at, updated_at)
             VALUES (?1, 'Apostila de Química', 'pdf', 'C:\\lib\\x.pdf', '2026-12-02', '2026-12-02')",
            params![id],
        )
        .map_err(|e| e.to_string())
    })
    .unwrap();
}

fn pages_text(db: &Mutex<Connection>, id: &str) -> Vec<(i64, String)> {
    with_conn(db, |c| {
        let mut st = c
            .prepare("SELECT page_number, text_content FROM document_pages WHERE library_item_id = ?1 ORDER BY page_number")
            .map_err(|e| e.to_string())?;
        let rows = st
            .query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    })
    .unwrap()
}

fn count(db: &Mutex<Connection>, sql: &str, id: &str) -> i64 {
    with_conn(db, |c| c.query_row(sql, params![id], |r| r.get(0)).map_err(|e| e.to_string())).unwrap()
}

fn job_status(db: &Mutex<Connection>, id: &str) -> Option<(String, String)> {
    with_conn(db, |c| {
        c.query_row(
            "SELECT status, COALESCE(message,'') FROM document_process_jobs WHERE library_item_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())
    })
    .unwrap()
}

fn doc(pages: &[(i64, &str)]) -> ExtractedDoc {
    ExtractedDoc {
        pages: pages
            .iter()
            .map(|(n, t)| ExtractedPage { page_number: *n, text: t.to_string() })
            .collect(),
        truncation: vec![],
    }
}

const PT: &str = "Ligação química: na molécula de água (H₂O) o ângulo é de 104,5°. Reação, ação e coração — ✓ 💧 水.";

// ---------------------------------------------------------------------------
// Extração
// ---------------------------------------------------------------------------

#[test]
fn valid_pdf_with_portuguese_text_is_extracted() {
    let bytes = build_pdf(&["Ligação química e reação", "Página dois: coração e ângulo"]);
    let doc = extract_pages_from_bytes(&bytes).expect("PDF válido deve extrair");
    let all: String = doc.pages.iter().map(|p| p.text.as_str()).collect::<Vec<_>>().join("\n");
    assert!(all.contains("Ligação química"), "texto extraído: {all:?}");
    assert!(all.contains("coração"), "texto extraído: {all:?}");
    assert!(doc.truncation.is_empty());
}

#[test]
fn invalid_pdfs_return_errors_without_panic() {
    let valid = build_pdf(&["Texto qualquer"]);
    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("vazio", vec![]),
        ("bytes aleatórios", (0..4096u32).map(|i| (i.wrapping_mul(2654435761) >> 13) as u8).collect()),
        ("só cabeçalho", b"%PDF-1.7\n%%EOF".to_vec()),
        ("html renomeado", b"<!doctype html><html><body>n\xc3\xa3o \xc3\xa9 pdf</body></html>".to_vec()),
        ("truncado", valid[..valid.len() / 2].to_vec()),
        ("xref corrompido", {
            let mut v = valid.clone();
            let n = v.len();
            for b in &mut v[n - 60..n - 10] {
                *b = b'#';
            }
            v
        }),
    ];
    for (name, bytes) in cases {
        let r = std::panic::catch_unwind(|| extract_pages_from_bytes(&bytes));
        let r = r.unwrap_or_else(|_| panic!("caso '{name}' entrou em panic"));
        if let Ok(d) = &r {
            // Alguns extratores toleram corrupção parcial; o importante é não derrubar o app.
            assert!(d.pages.iter().all(|p| !p.text.is_empty()), "caso {name}");
        }
    }
}

#[test]
fn segments_respect_char_boundaries_and_cover_all_text() {
    let text = PT.repeat(40); // ~4 mil caracteres com multibyte
    let segs = segment_text(&text);
    assert!(segs.len() > 1);
    for s in &segs {
        assert!(s.chars().count() <= 700);
    }
    // Cobertura: o primeiro e o último caractere aparecem; nada se perde entre trechos
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    assert!(clean.starts_with(segs.first().unwrap().as_str()));
    assert!(clean.ends_with(segs.last().unwrap().as_str()));
    let covered: usize = 650 * (segs.len() - 1) + segs.last().unwrap().chars().count();
    assert_eq!(covered, clean.chars().count());
}

#[test]
fn split_pages_large_single_block_is_char_safe() {
    let big = "ção💧".repeat(5_000); // 20 mil caracteres, 1 bloco
    let pages = split_pages(&big);
    assert!(pages.len() > 1);
    let total: usize = pages.iter().map(|(_, t)| t.chars().count()).sum();
    assert_eq!(total, big.chars().count(), "nenhum caractere pode ser perdido");
}

// ---------------------------------------------------------------------------
// Indexação atômica
// ---------------------------------------------------------------------------

#[test]
fn academic_text_is_stored_byte_for_byte() {
    let db = test_db();
    add_item(&db, "doc-1");
    let long = PT.repeat(500); // ~50 mil caracteres numa página
    let d = doc(&[(1, PT), (2, &long)]);
    let s = with_conn(&db, |c| index_document_atomic(c, "doc-1", None, None, &d)).unwrap();
    assert_eq!(s.status, "completed");
    let stored = pages_text(&db, "doc-1");
    assert_eq!(stored, vec![(1, PT.to_string()), (2, long.clone())]);
    assert!(s.segments >= long.chars().count() / 700);
    assert_eq!(job_status(&db, "doc-1").unwrap().0, "completed");
}

#[test]
fn reindex_replaces_previous_index() {
    let db = test_db();
    add_item(&db, "doc-1");
    with_conn(&db, |c| index_document_atomic(c, "doc-1", None, None, &doc(&[(1, "versão antiga"), (2, "página 2")]))).unwrap();
    with_conn(&db, |c| index_document_atomic(c, "doc-1", None, None, &doc(&[(1, "versão nova ✓")]))).unwrap();
    assert_eq!(pages_text(&db, "doc-1"), vec![(1, "versão nova ✓".to_string())]);
    assert_eq!(count(&db, "SELECT COUNT(*) FROM document_segments WHERE library_item_id = ?1", "doc-1"), 1);
}

#[test]
fn failure_during_indexing_preserves_previous_index_and_job() {
    let db = test_db();
    add_item(&db, "doc-1");
    with_conn(&db, |c| index_document_atomic(c, "doc-1", None, None, &doc(&[(1, PT)]))).unwrap();
    let segs_before = count(&db, "SELECT COUNT(*) FROM document_segments WHERE library_item_id = ?1", "doc-1");

    // Injeta falha no meio da gravação (depois de apagar o índice antigo e gravar páginas)
    with_conn(&db, |c| {
        c.execute_batch(
            "CREATE TRIGGER inject_fail BEFORE INSERT ON document_segments
             WHEN NEW.content LIKE '%FALHA_INJETADA%'
             BEGIN SELECT RAISE(ABORT, 'falha injetada no teste'); END;",
        )
        .map_err(|e| e.to_string())
    })
    .unwrap();
    let r = with_conn(&db, |c| {
        index_document_atomic(c, "doc-1", None, None, &doc(&[(1, "nova página ok"), (2, "FALHA_INJETADA aqui")]))
    });
    assert!(r.unwrap_err().contains("falha injetada"));

    assert_eq!(pages_text(&db, "doc-1"), vec![(1, PT.to_string())], "índice anterior deve permanecer");
    assert_eq!(
        count(&db, "SELECT COUNT(*) FROM document_segments WHERE library_item_id = ?1", "doc-1"),
        segs_before
    );
    assert_eq!(job_status(&db, "doc-1").unwrap().0, "completed");
    // O banco continua utilizável depois da falha
    assert!(with_conn(&db, |c| c.is_autocommit().then_some(()).ok_or("tx aberta".to_string())).is_ok());
}

#[test]
fn truncation_is_reported_as_partial() {
    let db = test_db();
    add_item(&db, "doc-1");
    let mut d = doc(&[(1, PT)]);
    d.truncation.push("apenas as primeiras 2000 de 2500 páginas foram indexadas".into());
    let s = with_conn(&db, |c| index_document_atomic(c, "doc-1", None, None, &d)).unwrap();
    assert_eq!(s.status, "partial");
    assert!(s.message.contains("2000 de 2500"));
}

#[test]
fn interrupted_jobs_are_recovered_on_startup() {
    let db = test_db();
    add_item(&db, "doc-a");
    add_item(&db, "doc-b");
    with_conn(&db, |c| {
        set_job(c, "doc-a", "processing", 0.2, "[extract] …", 0, 0)?;
        set_job(c, "doc-b", "completed", 1.0, "[done] ok", 3, 3)
    })
    .unwrap();
    let n = with_conn(&db, recover_interrupted_jobs).unwrap();
    assert_eq!(n, 1);
    let (st, msg) = job_status(&db, "doc-a").unwrap();
    assert_eq!(st, "failed");
    assert!(msg.contains("interrompido"));
    assert_eq!(job_status(&db, "doc-b").unwrap().0, "completed");
}

#[test]
fn consecutive_import_failure_remove_restore_cycles() {
    let db = test_db();
    with_conn(&db, |c| {
        c.execute_batch(
            "CREATE TRIGGER inject_fail BEFORE INSERT ON document_segments
             WHEN NEW.content LIKE '%FALHA_INJETADA%'
             BEGIN SELECT RAISE(ABORT, 'falha injetada'); END;",
        )
        .map_err(|e| e.to_string())
    })
    .unwrap();
    for round in 0..8 {
        let id = format!("doc-{round}");
        add_item(&db, &id);
        // falha no processamento
        let bad = with_conn(&db, |c| index_document_atomic(c, &id, None, None, &doc(&[(1, "FALHA_INJETADA")])));
        assert!(bad.is_err());
        with_conn(&db, |c| set_job(c, &id, "failed", 0.0, "[host] falha", 0, 0)).unwrap();
        // nova tentativa funciona
        let ok = with_conn(&db, |c| index_document_atomic(c, &id, None, None, &doc(&[(1, PT)])));
        assert!(ok.is_ok(), "rodada {round}: {ok:?}");
        // remover (lixeira) e restaurar preserva o índice
        with_conn(&db, |c| {
            c.execute("UPDATE library_items SET deleted_at = '2026-12-02' WHERE id = ?1", params![id])
                .map_err(|e| e.to_string())
        })
        .unwrap();
        assert_eq!(pages_text(&db, &id).len(), 1, "remoção não apaga o conteúdo indexado");
        with_conn(&db, |c| {
            c.execute("UPDATE library_items SET deleted_at = NULL WHERE id = ?1", params![id])
                .map_err(|e| e.to_string())
        })
        .unwrap();
    }
    assert_eq!(
        count(&db, "SELECT COUNT(*) FROM library_items WHERE deleted_at IS NULL AND ?1 = ?1", "x"),
        8
    );
}

// ---------------------------------------------------------------------------
// Isolamento (um único teste: o estado do extrator é global)
// ---------------------------------------------------------------------------

#[test]
fn isolated_extraction_contains_panics_timeouts_and_releases_extractor() {
    // panic dentro do extrator vira erro
    let r: Result<(), String> = run_extraction_isolated(Duration::from_secs(5), || panic!("estrutura inválida"));
    assert!(r.unwrap_err().contains("Falha interna isolada"));

    // depois do panic, o extrator foi liberado
    let ok = run_extraction_isolated(Duration::from_secs(5), || Ok("ação ✓".to_string()));
    assert_eq!(ok.unwrap(), "ação ✓");

    // pilha grande: recursão profunda que estouraria 1 MiB não derruba o processo
    fn depth(n: u32) -> u32 {
        let buf = [n as u8; 512];
        if n == 0 { buf[0] as u32 } else { depth(n - 1).wrapping_add(buf[(n % 512) as usize] as u32) }
    }
    let deep = run_extraction_isolated(Duration::from_secs(20), || Ok(depth(20_000)));
    assert!(deep.is_ok());

    // timeout: devolve erro rápido e mantém o extrator ocupado até o trabalho terminar
    let (release, wait) = std::sync::mpsc::channel();
    let slow: Result<(), String> = run_extraction_isolated(Duration::from_millis(100), move || {
        wait.recv_timeout(Duration::from_secs(5)).map_err(|e| e.to_string())
    });
    assert!(slow.unwrap_err().contains("excedeu"));
    let busy: Result<(), String> = run_extraction_isolated(Duration::from_secs(1), || Ok(()));
    assert!(busy.unwrap_err().contains("Outro PDF"));
    release.send(()).unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    while EXTRACTOR_BUSY.load(Ordering::SeqCst) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(1));
    }
    let again = run_extraction_isolated(Duration::from_secs(1), || Ok(1));
    assert_eq!(again.unwrap(), 1);
}
