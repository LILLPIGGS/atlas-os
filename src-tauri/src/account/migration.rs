//! Cópia dos dados do perfil local para uma conta (0.6.0). Só roda com confirmação explícita.
//!
//! Garantias:
//! - a origem (perfil local) **nunca** é alterada: os dados são copiados, não movidos;
//! - antes de tudo, um backup completo da origem (`backups/pre-migracao-<data>.db`) é criado e conferido;
//! - origem com `integrity_check` diferente de `ok` é recusada;
//! - a conta de destino precisa estar vazia (evita duplicar materiais);
//! - a cópia é montada numa pasta temporária (`.migracao-<data>`), conferida (integridade e contagens)
//!   e só então trocada pelo banco do destino; o banco vazio anterior vai para `backups/`;
//! - qualquer falha antes da troca descarta a pasta temporária; falha durante a troca desfaz o que
//!   foi movido e reabre o banco anterior.

use crate::db::{open_db, run_migrations};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Tabelas com dados criados pelo usuário (as de configuração e as semeadas na criação do banco
/// — `settings`, `dashboard_*`, `schema_migrations`, `activity_log` — não contam como "dados").
pub const USER_TABLES: &[(&str, &str)] = &[
    ("courses", "Cursos"),
    ("semesters", "Semestres"),
    ("subjects", "Disciplinas"),
    ("units", "Unidades"),
    ("contents", "Conteúdos e anotações"),
    ("exercises", "Exercícios"),
    ("exercise_attempts", "Respostas de exercícios"),
    ("simulado_runs", "Simulados"),
    ("flashcard_decks", "Baralhos"),
    ("flashcards", "Flashcards"),
    ("flashcard_reviews", "Revisões de flashcards"),
    ("study_sessions", "Sessões de estudo"),
    ("study_doubts", "Dúvidas"),
    ("error_entries", "Caderno de erros"),
    ("mind_maps", "Mapas mentais"),
    ("saved_graphs", "Gráficos"),
    ("library_items", "Biblioteca"),
    ("ai_conversations", "Conversas da IATLAS"),
    ("ai_messages", "Mensagens da IATLAS"),
    ("tasks", "Tarefas"),
    ("goals", "Metas"),
    ("study_plans", "Planos de estudo"),
    ("assessments", "Avaliações"),
    ("grade_entries", "Notas"),
    ("custom_widgets", "Widgets personalizados"),
    ("review_logs", "Histórico de revisões"),
    // CUR-010: tabelas de autoria do usuário que a prévia omitia. `dashboard_items` fica fora de
    // propósito: o banco novo já nasce com o painel padrão, e contá-lo faria toda conta "ter dados".
    ("library_annotations", "Anotações em PDFs"),
    ("study_session_answers", "Respostas de sessões de estudo"),
    ("study_plan_items", "Itens de planos de estudo"),
    ("content_links", "Ligações entre conteúdos"),
    ("material_links", "Materiais vinculados"),
];

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DataSummary {
    pub exists: bool,
    pub total: i64,
    pub counts: BTreeMap<String, i64>,
    pub library_files: usize,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MigrationReport {
    pub total: i64,
    pub counts: BTreeMap<String, i64>,
    pub library_files: usize,
    pub backup_path: String,
    pub previous_target_backup: Option<String>,
    pub foreign_key_warnings: i64,
}

pub fn count_rows(conn: &Connection) -> BTreeMap<String, i64> {
    let mut out = BTreeMap::new();
    for (table, _) in USER_TABLES {
        // Tabela ausente (esquema antigo) conta como zero.
        let n: i64 = conn
            .query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |r| r.get(0))
            .unwrap_or(0);
        out.insert((*table).to_string(), n);
    }
    out
}

pub fn total(counts: &BTreeMap<String, i64>) -> i64 {
    counts.values().sum()
}

/// Arquivos comuns da biblioteca. Pasta ausente = nenhum arquivo; pasta ilegível ou entrada que
/// não dá para ler = erro (CDX-007: antes, a falha virava uma lista vazia ou parcial).
fn library_files(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("Não foi possível ler a biblioteca ({}): {e}", dir.display())),
    };
    let mut out = Vec::new();
    for e in entries {
        let e = e.map_err(|e| format!("Não foi possível ler a biblioteca ({}): {e}", dir.display()))?;
        let ft = e.file_type().map_err(|err| format!("Não foi possível ler {}: {err}", e.path().display()))?;
        // Só arquivos comuns: links simbólicos não são seguidos.
        if ft.is_file() {
            out.push(e.path());
        }
    }
    out.sort();
    Ok(out)
}

/// Abre um banco existente sem criá-lo (nunca gera um arquivo vazio por engano).
fn open_existing(path: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(|e| format!("Não foi possível abrir {}: {e}", path.display()))
}

/// Resumo dos dados de um perfil (usado para detectar dados locais e mostrar a prévia).
pub fn summarize(db: &Path, library: &Path) -> DataSummary {
    if !db.is_file() {
        return DataSummary::default();
    }
    let counts = open_existing(db).map(|c| count_rows(&c)).unwrap_or_default();
    DataSummary {
        exists: true,
        total: total(&counts),
        counts,
        library_files: library_files(library).map(|f| f.len()).unwrap_or(0),
        size_bytes: std::fs::metadata(db).map(|m| m.len()).unwrap_or(0),
    }
}

fn integrity_ok(conn: &Connection) -> Result<(), String> {
    let check: String = conn
        .query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))
        .map_err(|e| format!("Verificação de integridade falhou: {e}"))?;
    if check != "ok" {
        return Err(format!(
            "Os dados locais não passaram na verificação de integridade ({check}). Nada foi copiado. \
             Use Configurações › Diagnóstico antes de tentar de novo."
        ));
    }
    Ok(())
}

fn fk_violations(conn: &Connection) -> i64 {
    conn.prepare("PRAGMA foreign_key_check")
        .and_then(|mut s| {
            let mut rows = s.query([])?;
            let mut n = 0i64;
            while rows.next()?.is_some() {
                n += 1;
            }
            Ok(n)
        })
        .unwrap_or(0)
}

fn sql_path(p: &Path) -> String {
    p.to_string_lossy().replace('\'', "''")
}

pub struct Plan {
    /// Banco e biblioteca do perfil local (origem, só leitura).
    pub source_db: PathBuf,
    pub source_library: PathBuf,
    /// Pasta de backups do perfil local (o backup da origem fica junto dela).
    pub source_backups: PathBuf,
    /// Pasta do perfil da conta (destino).
    pub target_dir: PathBuf,
}

/// Pontos de falha simulados nos testes (`hook(etapa)` devolvendo `Err`).
pub type Hook<'a> = &'a dyn Fn(&str) -> Result<(), String>;

pub fn no_hook(_: &str) -> Result<(), String> {
    Ok(())
}

fn same_dir(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(x), Ok(y)) => x == y,
        _ => a == b,
    }
}

/// Diário da troca (CDX-007). Gravado no destino antes de mexer em qualquer arquivo dele; se o
/// processo cair no meio, a próxima abertura do perfil desfaz a troca a partir dele, antes de abrir
/// o banco (`recover_interrupted`).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct Journal {
    stamp: String,
    /// Banco anterior do destino guardado em `backups/` (se havia um).
    previous: Option<PathBuf>,
    /// PDFs que a troca coloca na biblioteca do destino (nenhum existia lá antes).
    files: Vec<String>,
    /// `prepared` → `committed`.
    phase: String,
}

pub const JOURNAL: &str = ".migracao-diario.json";

fn journal_path(target_dir: &Path) -> PathBuf {
    target_dir.join(JOURNAL)
}

fn write_journal(target_dir: &Path, j: &Journal) -> Result<(), String> {
    let path = journal_path(target_dir);
    let tmp = target_dir.join(format!("{JOURNAL}.tmp"));
    let raw = serde_json::to_vec_pretty(j).map_err(|e| e.to_string())?;
    {
        use std::io::Write;
        let mut f = std::fs::File::create(&tmp).map_err(|e| format!("Não foi possível gravar o diário da cópia: {e}"))?;
        f.write_all(&raw).map_err(|e| format!("Não foi possível gravar o diário da cópia: {e}"))?;
        f.sync_all().map_err(|e| format!("Não foi possível gravar o diário da cópia: {e}"))?;
    }
    std::fs::rename(&tmp, &path).map_err(|e| format!("Não foi possível gravar o diário da cópia: {e}"))
}

fn sidecar(db: &Path, ext: &str) -> PathBuf {
    PathBuf::from(format!("{}{ext}", db.display()))
}

fn move_db(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|e| format!("Falha ao mover {}: {e}", from.display()))?;
    for ext in ["-wal", "-shm"] {
        let side = sidecar(from, ext);
        if side.exists() {
            std::fs::rename(&side, sidecar(to, ext)).map_err(|e| format!("Falha ao mover {}: {e}", side.display()))?;
        }
    }
    Ok(())
}

fn remove_db(db: &Path) {
    let _ = std::fs::remove_file(db);
    for ext in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(sidecar(db, ext));
    }
}

/// Desfaz (ou conclui a limpeza de) uma troca a partir do diário. Só remove o que a própria troca
/// criou: o banco instalado (reconhecido porque o banco montado saiu da pasta temporária) e os PDFs
/// da lista que já saíram da pasta temporária. O banco anterior volta ao lugar.
/// Devolve `Ok(true)` se havia uma troca interrompida.
pub fn recover_interrupted(target_dir: &Path) -> Result<bool, String> {
    let path = journal_path(target_dir);
    let raw = match std::fs::read(&path) {
        Ok(r) => r,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(e) => return Err(format!("Não foi possível ler o diário da cópia: {e}")),
    };
    let j: Journal = serde_json::from_slice(&raw).map_err(|e| format!("Diário da cópia ilegível ({e}); nada foi alterado."))?;
    let staging = target_dir.join(format!(".migracao-{}", j.stamp));
    if j.phase != "committed" {
        let target_db = target_dir.join("atlas.db");
        let staged_db = staging.join("atlas.db");
        let new_installed = !staged_db.exists() && target_db.exists() && j.previous.as_ref().is_none_or(|p| p.exists());
        if new_installed {
            remove_db(&target_db);
        }
        if let Some(prev) = &j.previous {
            if prev.exists() && !target_db.exists() {
                move_db(prev, &target_db)?;
            }
        }
        let library = target_dir.join("library");
        for name in &j.files {
            let placed = library.join(name);
            if placed.exists() && !staging.join("library").join(name).exists() {
                std::fs::remove_file(&placed).map_err(|e| format!("Falha ao remover {}: {e}", placed.display()))?;
            }
        }
    }
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::remove_file(&path).map_err(|e| format!("Falha ao remover o diário da cópia: {e}"))?;
    Ok(true)
}

/// Copia os dados locais para o perfil da conta. `target` é a conexão aberta do destino
/// (o `DbState` do processo); ela é trocada pela nova ao final.
///
/// CDX-006: o mutex do destino fica preso do começo ao fim — nenhuma gravação acadêmica deste
/// processo entra entre a conferência de "conta vazia" e a troca. Outros processos do mesmo canal
/// são barrados pela instância única (ATL-056).
pub fn migrate(plan: &Plan, target: &Mutex<Connection>, hook: Hook) -> Result<MigrationReport, String> {
    // Nome único mesmo para duas cópias no mesmo segundo (o backup nunca sobrescreve outro).
    let stamp = format!(
        "{}-{}",
        chrono::Local::now().format("%Y%m%d-%H%M%S"),
        &uuid::Uuid::new_v4().simple().to_string()[..6]
    );
    let target_db = plan.target_dir.join("atlas.db");
    let target_library = plan.target_dir.join("library");

    let mut guard = match target.lock() {
        Ok(g) => g,
        Err(poisoned) => {
            let g = poisoned.into_inner();
            crate::db::verify_connection(&g).map_err(|e| format!("{} ({e})", crate::db::DB_UNHEALTHY_MSG))?;
            target.clear_poison();
            g
        }
    };

    // 1. Destino vazio (conferido com o destino reservado).
    hook("check_target")?;
    if total(&count_rows(&guard)) > 0 {
        return Err(
            "Esta conta já tem dados neste computador. Para não duplicar materiais, a cópia só é feita para uma conta vazia."
                .into(),
        );
    }
    if journal_path(&plan.target_dir).exists() {
        return Err("Há uma cópia anterior interrompida nesta conta. Reinicie o Atlas para concluir a recuperação.".into());
    }

    // 2. Origem: existe, tem dados e está íntegra.
    if !plan.source_db.is_file() {
        return Err("Não há dados do modo local neste computador.".into());
    }
    let src = open_existing(&plan.source_db)?;
    let src_counts = count_rows(&src);
    if total(&src_counts) == 0 {
        return Err("O modo local não tem dados para copiar.".into());
    }
    integrity_ok(&src)?;
    let fk_warnings = fk_violations(&src);
    let source_files = library_files(&plan.source_library)?;

    // 3. Backup completo da origem, conferido.
    hook("backup")?;
    std::fs::create_dir_all(&plan.source_backups).map_err(|e| format!("Não foi possível criar a pasta de backups: {e}"))?;
    let backup = plan.source_backups.join(format!("pre-migracao-{stamp}.db"));
    src.execute_batch(&format!("VACUUM INTO '{}'", sql_path(&backup)))
        .map_err(|e| format!("Não foi possível criar o backup antes da cópia: {e}"))?;
    {
        let b = open_existing(&backup)?;
        integrity_ok(&b)?;
        if count_rows(&b) != src_counts {
            return Err("O backup criado não confere com os dados locais. Nada foi copiado.".into());
        }
    }

    // 4. Montagem numa pasta temporária do destino.
    let staging = plan.target_dir.join(format!(".migracao-{stamp}"));
    let result = (|| -> Result<(PathBuf, Vec<(String, u64)>), String> {
        hook("staging")?;
        std::fs::create_dir_all(staging.join("library")).map_err(|e| e.to_string())?;
        let staged_db = staging.join("atlas.db");
        src.execute_batch(&format!("VACUUM INTO '{}'", sql_path(&staged_db)))
            .map_err(|e| format!("Falha ao copiar o banco: {e}"))?;
        let mut expected = Vec::new();
        for f in &source_files {
            let name = f.file_name().ok_or("Nome de arquivo inválido na biblioteca.")?;
            let dest = staging.join("library").join(name);
            let copied = std::fs::copy(f, &dest).map_err(|e| format!("Falha ao copiar {}: {e}", f.display()))?;
            if copied != std::fs::metadata(f).map(|m| m.len()).unwrap_or(u64::MAX) {
                return Err(format!("Cópia incompleta de {}.", f.display()));
            }
            expected.push((name.to_string_lossy().into_owned(), copied));
        }

        hook("rewrite")?;
        let mut conn = open_existing(&staged_db)?;
        conn.execute_batch("PRAGMA foreign_keys = ON;").map_err(|e| e.to_string())?;
        run_migrations(&conn)?;
        {
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            let rows: Vec<(String, String)> = {
                let mut st = tx
                    .prepare("SELECT id, path FROM library_items WHERE path IS NOT NULL AND path <> ''")
                    .map_err(|e| e.to_string())?;
                let mapped = st
                    .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                    .map_err(|e| e.to_string())?;
                mapped.collect::<Result<_, _>>().map_err(|e| e.to_string())?
            };
            for (id, path) in rows {
                let p = PathBuf::from(&path);
                let in_source = p.parent().is_some_and(|parent| same_dir(parent, &plan.source_library));
                if let (true, Some(name)) = (in_source, p.file_name()) {
                    let new_path = target_library.join(name);
                    tx.execute(
                        "UPDATE library_items SET path = ?1 WHERE id = ?2",
                        rusqlite::params![new_path.to_string_lossy(), id],
                    )
                    .map_err(|e| e.to_string())?;
                }
            }
            tx.execute(
                "INSERT INTO settings (key, value) VALUES ('profile.migrated_from_local_at', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                rusqlite::params![chrono::Utc::now().to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;
            tx.commit().map_err(|e| e.to_string())?;
        }
        integrity_ok(&conn)?;
        if count_rows(&conn) != src_counts {
            return Err("A cópia montada não confere com os dados locais. Nada foi alterado.".into());
        }
        drop(conn);
        // Nenhum PDF da cópia pode sobrescrever um arquivo que já está na biblioteca do destino.
        for (name, _) in &expected {
            if target_library.join(name).exists() {
                return Err(format!("A biblioteca da conta já tem o arquivo {name}. Nada foi alterado."));
            }
        }
        Ok((staged_db, expected))
    })();
    let (staged_db, expected_files) = match result {
        Ok(v) => v,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(e);
        }
    };
    drop(src);

    // 5. Troca com diário: qualquer falha (ou queda do processo) é desfeita por `recover_interrupted`.
    let previous_backup_dir = plan.target_dir.join("backups");
    let previous = previous_backup_dir.join(format!("antes-da-migracao-{stamp}.db"));
    let had_previous = target_db.exists();
    let _ = guard.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    let placeholder = Connection::open_in_memory().map_err(|e| e.to_string())?;
    let old_conn = std::mem::replace(&mut *guard, placeholder);
    drop(old_conn); // fecha o arquivo do destino

    let mut journal = Journal {
        stamp: stamp.clone(),
        previous: had_previous.then(|| previous.clone()),
        files: expected_files.iter().map(|(n, _)| n.clone()).collect(),
        phase: "prepared".into(),
    };
    let swap = (|| -> Result<Connection, String> {
        std::fs::create_dir_all(&previous_backup_dir).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&target_library).map_err(|e| e.to_string())?;
        write_journal(&plan.target_dir, &journal)?;
        hook("swap")?;
        for (name, _) in &expected_files {
            let from = staging.join("library").join(name);
            let to = target_library.join(name);
            std::fs::rename(&from, &to).map_err(|e| format!("Falha ao mover {}: {e}", from.display()))?;
        }
        hook("files_moved")?;
        if had_previous {
            move_db(&target_db, &previous).map_err(|e| format!("Falha ao guardar o banco anterior da conta: {e}"))?;
        }
        std::fs::rename(&staged_db, &target_db).map_err(|e| format!("Falha ao instalar a cópia: {e}"))?;
        hook("after_swap")?;
        // Conferência final: banco aberto e íntegro, contagens e cada PDF com o tamanho esperado.
        let conn = open_db(&target_db)?;
        integrity_ok(&conn)?;
        if count_rows(&conn) != src_counts {
            return Err("O banco instalado não confere com os dados locais.".into());
        }
        for (name, size) in &expected_files {
            let got = std::fs::metadata(target_library.join(name)).map(|m| m.len()).ok();
            if got != Some(*size) {
                return Err(format!("O arquivo {name} não chegou inteiro à biblioteca da conta."));
            }
        }
        journal.phase = "committed".into();
        write_journal(&plan.target_dir, &journal)?;
        Ok(conn)
    })();

    match swap {
        Ok(conn) => {
            *guard = conn;
            drop(guard);
            // Limpeza (diário "committed" + pasta temporária); se falhar, a próxima abertura conclui.
            let _ = recover_interrupted(&plan.target_dir);
            Ok(MigrationReport {
                total: total(&src_counts),
                counts: src_counts,
                library_files: expected_files.len(),
                backup_path: backup.to_string_lossy().into_owned(),
                previous_target_backup: had_previous.then(|| previous.to_string_lossy().into_owned()),
                foreign_key_warnings: fk_warnings,
            })
        }
        Err(e) => {
            // Desfaz pelo mesmo caminho da recuperação na partida. Sem diário gravado, nada no
            // destino foi tocado além da pasta temporária.
            let undo = if journal_path(&plan.target_dir).exists() {
                recover_interrupted(&plan.target_dir).map(|_| ())
            } else {
                let _ = std::fs::remove_dir_all(&staging);
                Ok(())
            };
            match (undo, open_db(&target_db)) {
                (Ok(()), Ok(conn)) => {
                    *guard = conn;
                    Err(format!("{e}. A cópia foi desfeita; os dados locais e a conta ficaram como estavam."))
                }
                (undo, reopen) => Err(format!(
                    "{e}. A cópia não pôde ser desfeita por completo agora ({}); reinicie o Atlas para concluir a \
                     recuperação. Os dados locais não foram alterados e o banco anterior da conta está em {}.",
                    undo.err().or(reopen.err()).unwrap_or_default(),
                    previous.display()
                )),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-mig-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// Perfil local com dados acadêmicos e um PDF (gerados aqui; nenhum documento real).
    fn local_profile(root: &Path) -> (PathBuf, BTreeMap<String, i64>) {
        let db = root.join("atlas.db");
        let conn = open_db(&db).unwrap();
        let lib = root.join("library");
        std::fs::create_dir_all(&lib).unwrap();
        let pdf = lib.join("aaaa.pdf");
        std::fs::write(&pdf, b"%PDF-1.4 teste gerado").unwrap();
        let t = "2026-12-09T00:00:00Z";
        conn.execute("INSERT INTO courses (id, name, created_at, updated_at) VALUES ('c1','Curso',?1,?1)", params![t]).unwrap();
        conn.execute(
            "INSERT INTO subjects (id, course_id, name, created_at, updated_at) VALUES ('s1','c1','Cálculo',?1,?1)",
            params![t],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO library_items (id, title, kind, path, created_at, updated_at) VALUES ('l1','Apostila','pdf',?1,?2,?2)",
            params![pdf.to_string_lossy(), t],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO ai_conversations (id, title, assistant, created_at, updated_at) VALUES ('ai1','Conversa','iatlas',?1,?1)",
            params![t],
        )
        .unwrap();
        let counts = count_rows(&conn);
        drop(conn);
        (db, counts)
    }

    fn setup() -> (PathBuf, Plan, Mutex<Connection>, BTreeMap<String, i64>) {
        let root = tmp();
        let (db, counts) = local_profile(&root);
        let target_dir = root.join("profiles").join("11111111-1111-4111-8111-111111111111");
        std::fs::create_dir_all(&target_dir).unwrap();
        let target = Mutex::new(open_db(&target_dir.join("atlas.db")).unwrap());
        let plan = Plan {
            source_db: db,
            source_library: root.join("library"),
            source_backups: root.join("backups"),
            target_dir,
        };
        (root, plan, target, counts)
    }

    /// Marca algo que só o banco original do destino tem (configuração não conta como "dados").
    fn mark_target(target: &Mutex<Connection>) {
        crate::db::with_conn(target, |c| {
            c.execute("INSERT INTO settings (key, value) VALUES ('t.marker','antes')", []).map_err(|e| e.to_string())
        })
        .unwrap();
    }

    fn marker(target: &Mutex<Connection>) -> Option<String> {
        crate::db::with_conn(target, |c| {
            Ok(c.query_row("SELECT value FROM settings WHERE key='t.marker'", [], |r| r.get(0)).ok())
        })
        .unwrap()
    }

    fn sha(path: &Path) -> Vec<u8> {
        std::fs::read(path).unwrap()
    }

    #[test]
    fn copies_everything_rewrites_pdf_paths_and_keeps_the_source() {
        let (root, plan, target, counts) = setup();
        let before = sha(&plan.source_db);
        let report = migrate(&plan, &target, &no_hook).unwrap();
        assert_eq!(report.counts, counts);
        assert_eq!(report.library_files, 1);
        // Origem intocada, backup conferido.
        assert_eq!(sha(&plan.source_db), before);
        let b = Connection::open(&report.backup_path).unwrap();
        assert_eq!(count_rows(&b), counts);
        // Destino com os dados e o PDF na biblioteca da conta.
        let (path, n) = crate::db::with_conn(&target, |c| {
            let p: String = c.query_row("SELECT path FROM library_items WHERE id='l1'", [], |r| r.get(0)).map_err(|e| e.to_string())?;
            Ok((p, count_rows(c)))
        })
        .unwrap();
        assert_eq!(n, counts);
        assert!(PathBuf::from(&path).starts_with(plan.target_dir.join("library")), "{path}");
        assert!(PathBuf::from(&path).is_file());
        assert!(root.join("library").join("aaaa.pdf").is_file(), "o PDF original não pode sair do perfil local");
        assert!(report.previous_target_backup.is_some());
        let leftovers = std::fs::read_dir(&plan.target_dir).unwrap().flatten()
            .any(|e| e.file_name().to_string_lossy().starts_with(".migracao-"));
        assert!(!leftovers);
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn refuses_to_duplicate_into_a_target_with_data() {
        let (root, plan, target, _) = setup();
        migrate(&plan, &target, &no_hook).unwrap();
        let err = migrate(&plan, &target, &no_hook).unwrap_err();
        assert!(err.contains("já tem dados"), "{err}");
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn failure_at_any_step_leaves_source_and_target_unchanged() {
        for step in ["check_target", "backup", "staging", "rewrite", "swap", "files_moved", "after_swap"] {
            let (root, plan, target, counts) = setup();
            mark_target(&target);
            let before = sha(&plan.source_db);
            let hook = |s: &str| if s == step { Err(format!("falha simulada em {s}")) } else { Ok(()) };
            let err = migrate(&plan, &target, &hook).unwrap_err();
            assert!(err.contains("falha simulada"), "{step}: {err}");
            assert_eq!(sha(&plan.source_db), before, "{step}: origem alterada");
            let src = Connection::open(&plan.source_db).unwrap();
            assert_eq!(count_rows(&src), counts);
            // Destino continua vazio, utilizável e sem restos.
            let n = crate::db::with_conn(&target, |c| Ok(total(&count_rows(c)))).unwrap();
            assert_eq!(n, 0, "{step}: destino ficou com dados parciais");
            crate::db::with_conn(&target, |c| {
                c.execute("INSERT INTO settings (key, value) VALUES ('t.ok','1')", []).map_err(|e| e.to_string())
            })
            .unwrap_or_else(|e| panic!("{step}: destino inutilizável: {e}"));
            assert!(!plan.target_dir.join("library").join("aaaa.pdf").exists(), "{step}: PDF parcial no destino");
            // CDX-005: o banco ORIGINAL do destino sobrevive (não um banco novo e vazio).
            assert_eq!(marker(&target).as_deref(), Some("antes"), "{step}: banco original do destino perdido");
            let leftovers = std::fs::read_dir(&plan.target_dir).unwrap().flatten()
                .any(|e| e.file_name().to_string_lossy().starts_with(".migracao-"));
            assert!(!leftovers, "{step}: pasta temporária ficou para trás");
            drop(target);
            let _ = std::fs::remove_dir_all(root);
        }
    }

    #[test]
    fn backup_restores_the_local_data_exactly() {
        let (root, plan, target, counts) = setup();
        let report = migrate(&plan, &target, &no_hook).unwrap();
        // Simula perda do perfil local e restaura a partir do backup da migração.
        std::fs::remove_file(&plan.source_db).unwrap();
        std::fs::copy(&report.backup_path, &plan.source_db).unwrap();
        let restored = open_db(&plan.source_db).unwrap();
        assert_eq!(count_rows(&restored), counts);
        let title: String = restored.query_row("SELECT name FROM subjects WHERE id='s1'", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Cálculo");
        drop(restored);
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn corrupted_source_is_refused_before_any_copy() {
        let (root, plan, target, _) = setup();
        // Corrompe o arquivo (cabeçalho preservado, páginas trocadas).
        let mut bytes = std::fs::read(&plan.source_db).unwrap();
        let len = bytes.len();
        for b in bytes.iter_mut().take(len).skip(4096) {
            *b = 0x5A;
        }
        std::fs::write(&plan.source_db, &bytes).unwrap();
        let err = migrate(&plan, &target, &no_hook).unwrap_err();
        assert!(err.contains("integridade") || err.contains("abrir") || err.contains("dados"), "{err}");
        assert!(!plan.source_backups.exists() || std::fs::read_dir(&plan.source_backups).unwrap().next().is_none());
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn empty_local_profile_has_nothing_to_migrate() {
        let root = tmp();
        let db = root.join("atlas.db");
        drop(open_db(&db).unwrap());
        let s = summarize(&db, &root.join("library"));
        assert!(s.exists);
        assert_eq!(s.total, 0, "dados semeados (widgets/configurações) não contam: {:?}", s.counts);
        assert!(!summarize(&root.join("nao-existe.db"), &root).exists);
        let _ = std::fs::remove_dir_all(root);
    }

    /// CDX-007: o processo cai no meio da troca (aqui, um pânico que pula a reversão em memória).
    /// A próxima abertura do perfil desfaz tudo pelo diário: banco original de volta, nenhum PDF
    /// da cópia na biblioteca, nenhuma pasta temporária.
    #[test]
    fn interrupted_swap_is_recovered_on_the_next_start() {
        for step in ["swap", "files_moved", "after_swap"] {
            let (root, plan, target, _) = setup();
            mark_target(&target);
            // Um PDF que já era da conta não pode ser tocado pela recuperação.
            std::fs::create_dir_all(plan.target_dir.join("library")).unwrap();
            std::fs::write(plan.target_dir.join("library").join("da-conta.pdf"), b"%PDF conta").unwrap();
            let hook = |s: &str| {
                if s == step {
                    panic!("queda simulada em {s}");
                }
                Ok(())
            };
            let crashed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| migrate(&plan, &target, &hook)));
            assert!(crashed.is_err(), "{step}");
            assert!(plan.target_dir.join(JOURNAL).exists(), "{step}: sem diário");
            drop(target);
            // Próxima partida: recupera antes de abrir o banco.
            assert!(recover_interrupted(&plan.target_dir).unwrap(), "{step}");
            let reopened = Mutex::new(open_db(&plan.target_dir.join("atlas.db")).unwrap());
            assert_eq!(marker(&reopened).as_deref(), Some("antes"), "{step}: banco original não voltou");
            assert_eq!(crate::db::with_conn(&reopened, |c| Ok(total(&count_rows(c)))).unwrap(), 0, "{step}");
            assert!(!plan.target_dir.join("library").join("aaaa.pdf").exists(), "{step}: PDF da cópia ficou");
            assert!(plan.target_dir.join("library").join("da-conta.pdf").is_file(), "{step}: PDF da conta sumiu");
            assert!(!plan.target_dir.join(JOURNAL).exists());
            let leftovers = std::fs::read_dir(&plan.target_dir).unwrap().flatten()
                .any(|e| e.file_name().to_string_lossy().starts_with(".migracao-"));
            assert!(!leftovers, "{step}");
            // E a cópia pode ser refeita depois.
            migrate(&plan, &reopened, &no_hook).unwrap();
            drop(reopened);
            let _ = std::fs::remove_dir_all(root);
        }
    }

    /// CDX-006: uma gravação feita durante a cópia espera a troca e cai no banco novo — nunca no
    /// banco antigo que vai para `backups/`.
    #[test]
    fn writes_during_the_copy_wait_and_land_in_the_new_database() {
        let (root, plan, target, _) = setup();
        let target = std::sync::Arc::new(target);
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        let writer_target = target.clone();
        let writer = std::thread::spawn(move || {
            rx.recv().unwrap();
            crate::db::with_conn(&writer_target, |c| {
                c.execute("INSERT INTO settings (key, value) VALUES ('t.durante','1')", []).map_err(|e| e.to_string())
            })
            .unwrap();
        });
        let tx = Mutex::new(Some(tx));
        let hook = |s: &str| {
            if s == "staging" {
                if let Some(tx) = tx.lock().unwrap().take() {
                    tx.send(()).unwrap();
                    std::thread::sleep(std::time::Duration::from_millis(300));
                }
            }
            Ok(())
        };
        migrate(&plan, &target, &hook).unwrap();
        writer.join().unwrap();
        let v: Option<String> = crate::db::with_conn(&target, |c| {
            Ok(c.query_row("SELECT value FROM settings WHERE key='t.durante'", [], |r| r.get(0)).ok())
        })
        .unwrap();
        assert_eq!(v.as_deref(), Some("1"), "a gravação feita durante a cópia se perdeu");
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }

    /// CDX-007: biblioteca ilegível recusa a cópia (antes virava "nenhum PDF" e a cópia seguia).
    #[test]
    fn unreadable_library_refuses_the_copy() {
        let (root, mut plan, target, _) = setup();
        let bogus = root.join("library-arquivo");
        std::fs::write(&bogus, b"nao sou pasta").unwrap();
        plan.source_library = bogus;
        let err = migrate(&plan, &target, &no_hook).unwrap_err();
        assert!(err.contains("biblioteca"), "{err}");
        assert_eq!(crate::db::with_conn(&target, |c| Ok(total(&count_rows(c)))).unwrap(), 0);
        drop(target);
        let _ = std::fs::remove_dir_all(root);
    }
}

#[cfg(test)]
mod cur010_tests {
    use super::*;

    /// CUR-010: a prévia conta as tabelas de autoria do usuário, e um banco novo (com o painel
    /// padrão já semeado) continua com total zero — senão nenhuma conta nova aceitaria a cópia.
    #[test]
    fn cur010_preview_counts_user_tables_and_a_fresh_database_stays_empty() {
        let names: Vec<&str> = USER_TABLES.iter().map(|(t, _)| *t).collect();
        for t in ["library_annotations", "study_session_answers", "study_plan_items", "content_links", "material_links"] {
            assert!(names.contains(&t), "{t} fora da prévia");
        }
        assert!(!names.contains(&"dashboard_items"));
        let dir = std::env::temp_dir().join(format!("atlas-cur010-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let conn = crate::db::open_db(&dir.join("atlas.db")).unwrap();
        let c = count_rows(&conn);
        assert_eq!(total(&c), 0, "banco recém-criado: {c:?}");
        for t in &names {
            conn.query_row(&format!("SELECT COUNT(*) FROM \"{t}\""), [], |r| r.get::<_, i64>(0))
                .unwrap_or_else(|e| panic!("tabela {t} não existe no esquema atual: {e}"));
        }
        drop(conn);
        let _ = std::fs::remove_dir_all(dir);
    }
}

