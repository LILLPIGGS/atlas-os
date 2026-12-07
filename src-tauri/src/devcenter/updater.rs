//! Atualizador LOCAL do Atlas Test (0.5.3). Sem GitHub, sem internet, sem chave de produção.
//!
//! Por que não o `tauri-plugin-updater`: ele só busca manifestos por HTTP(S). Um servidor
//! local exigiria o modo inseguro `dangerousInsecureTransportProtocol` e um processo a mais
//! rodando. Aqui reaproveitamos o MESMO formato e a MESMA verificação do plugin (assinatura
//! minisign do instalador NSIS gerada por `tauri build` com `TAURI_SIGNING_PRIVATE_KEY`) e
//! o MESMO jeito de instalar (instalador NSIS com `/P /R /UPDATE`: passivo, reabre o app).
//!
//! Pasta de builds (fora dos dados acadêmicos e do Git):
//!   `%USERPROFILE%\AtlasBuilds\test\latest.json` + instalador + `history\b<N>\`
//! (ou `ATLAS_TEST_BUILDS_DIR`). Gerada por `scripts/build-test-channel.ps1`.
//!
//! Verificações antes de instalar (todas obrigatórias):
//! 1. manifesto legível, esquema 1, canal "test", identificador igual ao deste app,
//!    sistema e arquitetura iguais aos deste executável;
//! 2. número de build maior que o atual (reinstalar uma build anterior é uma ação separada,
//!    com confirmação);
//! 3. arquivo do instalador presente, nome simples, tamanho e SHA-256 iguais ao manifesto;
//! 4. assinatura minisign válida para a chave pública do CANAL TEST embutida na compilação
//!    (instaladores do Stable, assinados com a chave de produção, são recusados aqui);
//! 5. a verificação é repetida na CÓPIA temporária que será executada (sem janela entre
//!    verificar e executar).
//!
//! Os dados do Atlas Test não são tocados: o instalador só troca os arquivos do programa.

use super::{logs, now, DevState};
use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const MANIFEST_SCHEMA: u32 = 1;
const MAX_MANIFEST_BYTES: u64 = 64 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema: u32,
    pub channel: String,
    pub identifier: String,
    pub version: String,
    pub build: u32,
    pub commit: Option<String>,
    pub built_at: Option<String>,
    pub target: String,
    pub arch: String,
    pub installer: String,
    pub sha256: String,
    pub size: u64,
    pub signature: String,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckOutcome {
    /// "available" | "up-to-date" | "no-builds" | "invalid" | "disabled"
    pub status: &'static str,
    pub message: String,
    pub current_build: Option<u32>,
    pub manifest: Option<Manifest>,
    pub builds_dir: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBuild {
    pub build: u32,
    pub version: String,
    pub commit: Option<String>,
    pub built_at: Option<String>,
    pub notes: Option<String>,
    pub location: String,
    pub is_latest: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateEvent {
    pub id: i64,
    pub ts: String,
    pub kind: String,
    pub from_build: Option<i64>,
    pub to_build: Option<i64>,
    pub detail: Option<String>,
}

pub fn builds_dir() -> PathBuf {
    if let Ok(d) = std::env::var("ATLAS_TEST_BUILDS_DIR") {
        if !d.trim().is_empty() {
            return PathBuf::from(d);
        }
    }
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join("AtlasBuilds").join("test")
}

/// Chave pública do canal Test (base64 do arquivo `.pub` do `tauri signer`), embutida na
/// compilação pelo script de build. Nunca é a chave de produção.
pub fn channel_pubkey() -> Option<&'static str> {
    option_env!("ATLAS_TEST_UPDATER_PUBKEY").map(str::trim).filter(|k| !k.is_empty())
}

fn b64_text(s: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(s.trim())
        .map_err(|_| "codificação base64 inválida".to_string())?;
    String::from_utf8(bytes).map_err(|_| "conteúdo não é texto".to_string())
}

/// Mesma verificação do tauri-plugin-updater (`verify_signature`).
pub fn verify_signature(data: &[u8], signature_b64: &str, pubkey_b64: &str) -> Result<(), String> {
    let pk = PublicKey::decode(&b64_text(pubkey_b64).map_err(|e| format!("Chave pública inválida: {e}"))?)
        .map_err(|_| "Chave pública inválida.".to_string())?;
    let sig = Signature::decode(&b64_text(signature_b64).map_err(|e| format!("Assinatura inválida: {e}"))?)
        .map_err(|_| "Assinatura em formato inválido.".to_string())?;
    pk.verify(data, &sig, true).map_err(|e| {
        let m = e.to_string();
        if m.to_lowercase().contains("key") {
            "Assinatura feita com outra chave (não é uma build do canal Test).".to_string()
        } else {
            "Assinatura não confere: o pacote foi alterado ou está incompleto.".to_string()
        }
    })
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(data);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

pub fn parse_manifest(raw: &[u8]) -> Result<Manifest, String> {
    serde_json::from_slice::<Manifest>(raw)
        .map_err(|_| "O manifesto da build (latest.json) está corrompido ou incompleto.".to_string())
}

/// Regras de compatibilidade do manifesto (sem tocar no instalador).
pub fn validate_manifest(m: &Manifest, identifier: &str) -> Result<(), String> {
    if m.schema != MANIFEST_SCHEMA {
        return Err(format!("Formato de manifesto desconhecido (esquema {}).", m.schema));
    }
    if m.channel != "test" {
        return Err(format!(
            "Esta build é do canal \"{}\". O Atlas Test só instala builds do canal Test.",
            m.channel
        ));
    }
    if m.identifier != identifier {
        return Err(format!("Build de outro aplicativo ({}); este é {identifier}.", m.identifier));
    }
    if m.target != std::env::consts::OS {
        return Err(format!("Build para {}, mas este sistema é {}.", m.target, std::env::consts::OS));
    }
    if m.arch != std::env::consts::ARCH {
        return Err(format!("Build para {}, mas este computador é {}.", m.arch, std::env::consts::ARCH));
    }
    let name_ok = !m.installer.is_empty()
        && !m.installer.contains(['/', '\\', ':'])
        && !m.installer.contains("..")
        && m.installer.to_ascii_lowercase().ends_with("-setup.exe");
    if !name_ok {
        return Err("Nome de instalador inválido no manifesto.".into());
    }
    if m.sha256.len() != 64 || !m.sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Hash SHA-256 inválido no manifesto.".into());
    }
    Ok(())
}

/// Confere tamanho, SHA-256 e assinatura dos bytes do instalador.
pub fn verify_installer_bytes(m: &Manifest, bytes: &[u8], pubkey: &str) -> Result<(), String> {
    if bytes.len() as u64 != m.size {
        return Err(format!(
            "Pacote incompleto: {} bytes, esperados {}.",
            bytes.len(),
            m.size
        ));
    }
    if sha256_hex(bytes) != m.sha256.to_ascii_lowercase() {
        return Err("O SHA-256 do instalador não confere com o manifesto (pacote corrompido).".into());
    }
    verify_signature(bytes, &m.signature, pubkey)
}

pub fn check_dir(dir: &Path, identifier: &str, current_build: Option<u32>, pubkey: Option<&str>) -> CheckOutcome {
    let out = |status, message: String, manifest: Option<Manifest>| CheckOutcome {
        status,
        message,
        current_build,
        manifest,
        builds_dir: super::sanitize::sanitize(&dir.display().to_string()),
    };
    let Some(pubkey) = pubkey else {
        return out("disabled", "Esta build não tem a chave pública do canal Test; o atualizador local está desligado. Gere as builds com scripts/build-test-channel.ps1.".into(), None);
    };
    let manifest_path = dir.join("latest.json");
    let meta = match std::fs::metadata(&manifest_path) {
        Ok(m) => m,
        Err(_) => return out("no-builds", "Nenhuma build experimental encontrada na pasta de builds.".into(), None),
    };
    if meta.len() > MAX_MANIFEST_BYTES {
        return out("invalid", "Manifesto grande demais; arquivo inesperado na pasta de builds.".into(), None);
    }
    let raw = match std::fs::read(&manifest_path) {
        Ok(r) => r,
        Err(e) => return out("invalid", format!("Não foi possível ler o manifesto: {e}"), None),
    };
    let m = match parse_manifest(&raw) {
        Ok(m) => m,
        Err(e) => return out("invalid", e, None),
    };
    if let Err(e) = validate_manifest(&m, identifier) {
        return out("invalid", e, Some(m));
    }
    if let Some(cur) = current_build {
        if m.build <= cur {
            let msg = if m.build == cur {
                format!("Você está na build mais recente ({cur}).")
            } else {
                format!("A build publicada ({}) é anterior à instalada ({cur}).", m.build)
            };
            return out("up-to-date", msg, Some(m));
        }
    }
    let bytes = match std::fs::read(dir.join(&m.installer)) {
        Ok(b) => b,
        Err(_) => return out("invalid", format!("Instalador {} não encontrado (build incompleta).", m.installer), Some(m)),
    };
    if let Err(e) = verify_installer_bytes(&m, &bytes, pubkey) {
        return out("invalid", e, Some(m));
    }
    let msg = format!("Build {} disponível ({}).", m.build, m.commit.clone().unwrap_or_else(|| "commit não informado".into()));
    out("available", msg, Some(m))
}

fn find_build(dir: &Path, build: u32) -> Option<(PathBuf, Manifest)> {
    let latest = dir.join("latest.json");
    if let Ok(raw) = std::fs::read(&latest) {
        if let Ok(m) = parse_manifest(&raw) {
            if m.build == build {
                return Some((dir.to_path_buf(), m));
            }
        }
    }
    let h = dir.join("history").join(format!("b{build}"));
    let raw = std::fs::read(h.join("manifest.json")).ok()?;
    let m = parse_manifest(&raw).ok()?;
    (m.build == build).then_some((h, m))
}

pub fn list_local(dir: &Path) -> Vec<LocalBuild> {
    let mut out = Vec::new();
    let latest_build = std::fs::read(dir.join("latest.json")).ok().and_then(|r| parse_manifest(&r).ok());
    if let Some(m) = &latest_build {
        out.push(LocalBuild { build: m.build, version: m.version.clone(), commit: m.commit.clone(), built_at: m.built_at.clone(), notes: m.notes.clone(), location: "latest".into(), is_latest: true });
    }
    if let Ok(rd) = std::fs::read_dir(dir.join("history")) {
        for e in rd.flatten() {
            if let Some(m) = std::fs::read(e.path().join("manifest.json")).ok().and_then(|r| parse_manifest(&r).ok()) {
                if latest_build.as_ref().map(|l| l.build) != Some(m.build) {
                    out.push(LocalBuild { build: m.build, version: m.version, commit: m.commit, built_at: m.built_at, notes: m.notes, location: format!("history/b{}", m.build), is_latest: false });
                }
            }
        }
    }
    out.sort_by_key(|b| std::cmp::Reverse(b.build));
    out
}

/// Prepara a instalação: copia o instalador para uma pasta temporária e VERIFICA A CÓPIA.
/// Retorna o caminho do executável verificado.
pub fn prepare_install(
    dir: &Path,
    identifier: &str,
    build: u32,
    current_build: Option<u32>,
    allow_older: bool,
    pubkey: &str,
) -> Result<(PathBuf, Manifest), String> {
    let (src_dir, m) = find_build(dir, build).ok_or(format!("Build {build} não encontrada na pasta de builds."))?;
    validate_manifest(&m, identifier)?;
    if let Some(cur) = current_build {
        if m.build == cur {
            return Err(format!("A build {cur} já está instalada."));
        }
        if m.build < cur && !allow_older {
            return Err(format!(
                "A build {} é anterior à instalada ({cur}). Use \"Reinstalar build anterior\" para voltar conscientemente.",
                m.build
            ));
        }
    }
    let tmp = std::env::temp_dir().join(format!("atlas-test-update-b{}-{}", m.build, &uuid::Uuid::new_v4().to_string()[..8]));
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let dest = tmp.join(&m.installer);
    std::fs::copy(src_dir.join(&m.installer), &dest).map_err(|_| format!("Instalador {} não encontrado (build incompleta).", m.installer))?;
    let bytes = std::fs::read(&dest).map_err(|e| e.to_string())?;
    if let Err(e) = verify_installer_bytes(&m, &bytes, pubkey) {
        let _ = std::fs::remove_dir_all(&tmp);
        return Err(e);
    }
    Ok((dest, m))
}

pub fn record_event(conn: &Connection, kind: &str, from: Option<u32>, to: Option<u32>, detail: &str) {
    let _ = conn.execute(
        "INSERT INTO update_events (ts, kind, from_build, to_build, detail) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![now(), kind, from.map(i64::from), to.map(i64::from), super::sanitize::sanitize(detail)],
    );
}

pub fn last_event(conn: &Connection) -> Option<UpdateEvent> {
    conn.query_row(
        "SELECT id, ts, kind, from_build, to_build, detail FROM update_events ORDER BY id DESC LIMIT 1",
        [],
        |r| Ok(UpdateEvent { id: r.get(0)?, ts: r.get(1)?, kind: r.get(2)?, from_build: r.get(3)?, to_build: r.get(4)?, detail: r.get(5)? }),
    )
    .optional()
    .ok()
    .flatten()
}

/// Na partida: se a última ação foi iniciar uma instalação, confirma se a build mudou.
pub fn reconcile_after_restart(conn: &Connection, current: Option<u32>) {
    let Some(ev) = last_event(conn) else { return };
    if ev.kind != "install-started" {
        return;
    }
    let to = ev.to_build.map(|b| b as u32);
    if let (Some(installed), true) = (to, to == current) {
        record_event(conn, "installed", ev.from_build.map(|b| b as u32), to, "Atualização local concluída; dados preservados (o instalador não acessa a pasta de dados).");
        logs::insert(conn, "INFO", "updater", "local-updater", &format!("Build {installed} instalada com sucesso"), None);
    } else {
        let msg = format!(
            "A instalação da build {} não foi concluída (build atual: {}). O Atlas Test continua na versão anterior; os dados não foram alterados. Tente de novo ou reinstale uma build do histórico.",
            to.map(|b| b.to_string()).unwrap_or_else(|| "?".into()),
            current.map(|b| b.to_string()).unwrap_or_else(|| "não informada".into())
        );
        record_event(conn, "install-failed", ev.from_build.map(|b| b as u32), to, &msg);
        logs::insert(conn, "ERROR", "updater", "local-updater", &msg, None);
    }
}

/// Autoteste do Test Runner: exercita o código real de verificação com um pacote de exemplo
/// assinado por uma chave descartável (só a chave pública e a assinatura estão no repositório).
pub fn self_test() -> Vec<(String, bool, String)> {
    const PAYLOAD: &[u8] = include_bytes!("fixtures/payload.bin");
    const SIG: &str = include_str!("fixtures/payload.bin.sig");
    const PUB: &str = include_str!("fixtures/fixture.pub");
    let mut r = Vec::new();
    let mut push = |name: &str, pass: bool, info: String| r.push((name.to_string(), pass, info));

    let ok = verify_signature(PAYLOAD, SIG, PUB);
    push("Assinatura válida é aceita", ok.is_ok(), ok.err().unwrap_or_else(|| "aceita".into()));

    let mut tampered = PAYLOAD.to_vec();
    tampered[0] ^= 0x01;
    let e = verify_signature(&tampered, SIG, PUB);
    push("Pacote adulterado é recusado", e.is_err(), e.err().unwrap_or_else(|| "ACEITO (erro grave)".into()));

    match channel_pubkey() {
        Some(k) => {
            let e = verify_signature(PAYLOAD, SIG, k);
            push("Pacote assinado por outra chave é recusado pela chave do canal Test", e.is_err(), e.err().unwrap_or_else(|| "ACEITO (erro grave)".into()));
        }
        None => push("Chave pública do canal Test embutida", false, "Build sem ATLAS_TEST_UPDATER_PUBKEY: atualizador local desligado.".into()),
    }

    let base = Manifest {
        schema: 1,
        channel: "test".into(),
        identifier: crate::channel::TEST_IDENTIFIER.into(),
        version: "0.5.9".into(),
        build: 2,
        commit: None,
        built_at: None,
        target: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        installer: "atlas-test_b2_0.5.9_x64-setup.exe".into(),
        sha256: sha256_hex(PAYLOAD),
        size: PAYLOAD.len() as u64,
        signature: SIG.trim().into(),
        notes: None,
    };
    let id = crate::channel::TEST_IDENTIFIER;
    let v = validate_manifest(&base, id).and_then(|_| verify_installer_bytes(&base, PAYLOAD, PUB));
    push("Manifesto e pacote corretos são aceitos", v.is_ok(), v.err().unwrap_or_else(|| "aceito".into()));

    let cases: Vec<(&str, Manifest)> = vec![
        ("Build do canal Stable é recusada", Manifest { channel: "stable".into(), ..base.clone() }),
        ("Build de outro identificador é recusada", Manifest { identifier: crate::channel::STABLE_IDENTIFIER.into(), ..base.clone() }),
        ("Arquitetura diferente é recusada", Manifest { arch: "aarch64-fake".into(), ..base.clone() }),
        ("Nome de instalador com caminho é recusado", Manifest { installer: "..\\..\\x-setup.exe".into(), ..base.clone() }),
        ("Esquema desconhecido é recusado", Manifest { schema: 99, ..base.clone() }),
    ];
    for (name, m) in cases {
        let e = validate_manifest(&m, id);
        push(name, e.is_err(), e.err().unwrap_or_else(|| "ACEITO (erro grave)".into()));
    }
    let e = verify_installer_bytes(&Manifest { size: base.size + 10, ..base.clone() }, PAYLOAD, PUB);
    push("Pacote incompleto (tamanho) é recusado", e.is_err(), e.err().unwrap_or_else(|| "ACEITO".into()));
    let e = verify_installer_bytes(&Manifest { sha256: "0".repeat(64), ..base.clone() }, PAYLOAD, PUB);
    push("SHA-256 divergente é recusado", e.is_err(), e.err().unwrap_or_else(|| "ACEITO".into()));
    let e = parse_manifest(b"{\"schema\":1,\"channel\":");
    push("Manifesto corrompido é recusado", e.is_err(), e.err().unwrap_or_else(|| "ACEITO".into()));
    r
}

// ------------------------------------------------------------------ commands

fn current_build() -> Option<u32> {
    crate::channel::build_number()
}

#[tauri::command]
pub fn dev_update_check(app: AppHandle, dev: tauri::State<'_, DevState>) -> CheckOutcome {
    let out = check_dir(&builds_dir(), &app.config().identifier, current_build(), channel_pubkey());
    let level = match out.status {
        "invalid" => "WARNING",
        _ => "INFO",
    };
    logs::insert(&dev.conn(), level, "updater", "local-updater", &format!("Verificação local: {} — {}", out.status, out.message), None);
    out
}

#[tauri::command]
pub fn dev_update_builds() -> Vec<LocalBuild> {
    list_local(&builds_dir())
}

#[tauri::command]
pub fn dev_update_history(dev: tauri::State<'_, DevState>) -> Result<Vec<UpdateEvent>, String> {
    let conn = dev.conn();
    let mut stmt = conn
        .prepare("SELECT id, ts, kind, from_build, to_build, detail FROM update_events ORDER BY id DESC LIMIT 50")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok(UpdateEvent { id: r.get(0)?, ts: r.get(1)?, kind: r.get(2)?, from_build: r.get(3)?, to_build: r.get(4)?, detail: r.get(5)? }))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// Instala uma build local já verificada. `allow_older` só com a confirmação explícita da
/// interface ("Reinstalar build anterior"). O app fecha logo depois de iniciar o instalador
/// (como o tauri-plugin-updater faz) e o instalador o reabre.
#[tauri::command]
pub fn dev_update_install(
    app: AppHandle,
    dev: tauri::State<'_, DevState>,
    build: u32,
    allow_older: bool,
) -> Result<(), String> {
    let pubkey = channel_pubkey().ok_or("Atualizador local desligado nesta build (sem chave do canal Test).")?;
    let cur = current_build();
    let result = prepare_install(&builds_dir(), &app.config().identifier, build, cur, allow_older, pubkey);
    let (installer, m) = match result {
        Ok(v) => v,
        Err(e) => {
            let conn = dev.conn();
            record_event(&conn, "install-refused", cur, Some(build), &e);
            logs::insert(&conn, "ERROR", "updater", "local-updater", &format!("Instalação da build {build} recusada: {e}"), None);
            return Err(e);
        }
    };
    // Grava tudo antes de sair: banco acadêmico e devcenter.db sem páginas pendentes no WAL.
    let db = app.state::<crate::db::DbState>();
    let _ = crate::db::with_db(&db, |c| {
        c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").map_err(|e| e.to_string())
    });
    {
        let conn = dev.conn();
        record_event(&conn, "install-started", cur, Some(m.build), &format!("Instalador verificado (SHA-256 {}…)", &m.sha256[..12]));
        logs::insert(&conn, "INFO", "updater", "local-updater", &format!("Instalando a build {} — o Atlas Test vai reiniciar", m.build), None);
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }
    let mut cmd = std::process::Command::new(&installer);
    cmd.args(["/P", "/R", "/UPDATE"]);
    if let Err(e) = cmd.spawn() {
        let msg = format!("Não foi possível iniciar o instalador: {e}");
        let conn = dev.conn();
        record_event(&conn, "install-failed", cur, Some(m.build), &msg);
        return Err(msg);
    }
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        app.exit(0);
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAYLOAD: &[u8] = include_bytes!("fixtures/payload.bin");
    const SIG: &str = include_str!("fixtures/payload.bin.sig");
    const PUB: &str = include_str!("fixtures/fixture.pub");

    fn manifest(build: u32) -> Manifest {
        Manifest {
            schema: 1,
            channel: "test".into(),
            identifier: crate::channel::TEST_IDENTIFIER.into(),
            version: "0.5.9".into(),
            build,
            commit: Some("abc1234".into()),
            built_at: None,
            target: std::env::consts::OS.into(),
            arch: std::env::consts::ARCH.into(),
            installer: format!("atlas-test_b{build}_0.5.9_x64-setup.exe"),
            sha256: sha256_hex(PAYLOAD),
            size: PAYLOAD.len() as u64,
            signature: SIG.trim().into(),
            notes: None,
        }
    }

    fn temp_builds(m: &Manifest, installer_bytes: &[u8]) -> PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-builds-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join(&m.installer), installer_bytes).unwrap();
        std::fs::write(d.join("latest.json"), serde_json::to_vec(m).unwrap()).unwrap();
        d
    }

    const ID: &str = crate::channel::TEST_IDENTIFIER;

    #[test]
    fn self_test_passes_every_case_except_missing_channel_key() {
        for (name, pass, info) in self_test() {
            if name.contains("Chave pública do canal Test") {
                continue; // depende da build (ATLAS_TEST_UPDATER_PUBKEY)
            }
            assert!(pass, "{name}: {info}");
        }
    }

    #[test]
    fn newer_valid_build_is_available() {
        let m = manifest(5);
        let d = temp_builds(&m, PAYLOAD);
        let out = check_dir(&d, ID, Some(4), Some(PUB));
        assert_eq!(out.status, "available", "{}", out.message);
        let out = check_dir(&d, ID, Some(5), Some(PUB));
        assert_eq!(out.status, "up-to-date");
        let out = check_dir(&d, ID, Some(9), Some(PUB));
        assert_eq!(out.status, "up-to-date");
        assert!(out.message.contains("anterior"));
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn invalid_packages_are_refused() {
        // Instalador corrompido.
        let m = manifest(5);
        let mut bad = PAYLOAD.to_vec();
        bad[3] ^= 0xff;
        let d = temp_builds(&m, &bad);
        assert_eq!(check_dir(&d, ID, Some(4), Some(PUB)).status, "invalid");
        // Instalador ausente.
        std::fs::remove_file(d.join(&m.installer)).unwrap();
        let out = check_dir(&d, ID, Some(4), Some(PUB));
        assert_eq!(out.status, "invalid");
        assert!(out.message.contains("não encontrado"));
        // Manifesto truncado.
        std::fs::write(d.join("latest.json"), b"{\"schema\":1").unwrap();
        assert_eq!(check_dir(&d, ID, Some(4), Some(PUB)).status, "invalid");
        // Pasta vazia e build sem chave.
        let empty = std::env::temp_dir().join(format!("atlas-builds-empty-{}", uuid::Uuid::new_v4()));
        assert_eq!(check_dir(&empty, ID, Some(1), Some(PUB)).status, "no-builds");
        assert_eq!(check_dir(&d, ID, Some(1), None).status, "disabled");
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn stable_build_is_refused_on_test_channel() {
        let m = Manifest { channel: "stable".into(), identifier: crate::channel::STABLE_IDENTIFIER.into(), ..manifest(7) };
        let d = temp_builds(&m, PAYLOAD);
        let out = check_dir(&d, ID, Some(1), Some(PUB));
        assert_eq!(out.status, "invalid");
        assert!(out.message.contains("canal"), "{}", out.message);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn prepare_install_verifies_the_copy_and_blocks_silent_downgrade() {
        let m = manifest(5);
        let d = temp_builds(&m, PAYLOAD);
        let (exe, got) = prepare_install(&d, ID, 5, Some(4), false, PUB).unwrap();
        assert_eq!(got.build, 5);
        assert_eq!(std::fs::read(&exe).unwrap(), PAYLOAD);
        let _ = std::fs::remove_dir_all(exe.parent().unwrap());
        assert!(prepare_install(&d, ID, 5, Some(5), false, PUB).unwrap_err().contains("já está instalada"));
        assert!(prepare_install(&d, ID, 5, Some(8), false, PUB).unwrap_err().contains("anterior"));
        let (exe, _) = prepare_install(&d, ID, 5, Some(8), true, PUB).unwrap();
        let _ = std::fs::remove_dir_all(exe.parent().unwrap());
        // Build do histórico.
        let h = d.join("history").join("b3");
        std::fs::create_dir_all(&h).unwrap();
        let old = manifest(3);
        std::fs::write(h.join("manifest.json"), serde_json::to_vec(&old).unwrap()).unwrap();
        std::fs::write(h.join(&old.installer), PAYLOAD).unwrap();
        assert_eq!(list_local(&d).iter().map(|b| b.build).collect::<Vec<_>>(), vec![5, 3]);
        let (exe, _) = prepare_install(&d, ID, 3, Some(5), true, PUB).unwrap();
        let _ = std::fs::remove_dir_all(exe.parent().unwrap());
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn restart_reconciliation_records_success_or_failure() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(super::super::SCHEMA).unwrap();
        record_event(&c, "install-started", Some(1), Some(2), "x");
        reconcile_after_restart(&c, Some(2));
        assert_eq!(last_event(&c).unwrap().kind, "installed");
        record_event(&c, "install-started", Some(2), Some(3), "x");
        reconcile_after_restart(&c, Some(2));
        assert_eq!(last_event(&c).unwrap().kind, "install-failed");
        // Sem instalação pendente, nada muda.
        reconcile_after_restart(&c, Some(2));
        assert_eq!(last_event(&c).unwrap().kind, "install-failed");
    }
}
