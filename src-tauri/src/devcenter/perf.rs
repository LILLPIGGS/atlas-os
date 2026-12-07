//! Performance Monitor — só métricas medidas de verdade:
//! - Memória: conjunto de trabalho do processo do Atlas Test e de todos os processos filhos
//!   (WebView2: navegador, renderizador, GPU…), via Toolhelp32 + GetProcessMemoryInfo.
//! - Tempo de inicialização: do início do processo até a interface avisar que montou
//!   (`dev_mark_ready`).
//! - Latência do banco: consultas reais executadas agora no banco do Atlas Test.
//!
//! O tempo de telas, de chamadas IPC, do processamento de documentos e da IATLAS é medido na
//! interface (ver `src/features/devcenter/telemetry.ts`).

use super::DevState;
use crate::db::DbState;
use serde::Serialize;

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMemory {
    pub pid: u32,
    pub name: String,
    pub working_set_bytes: u64,
    pub private_bytes: u64,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MemorySnapshot {
    pub supported: bool,
    pub total_working_set_bytes: u64,
    pub total_private_bytes: u64,
    pub processes: Vec<ProcessMemory>,
}

#[cfg(windows)]
pub fn memory_snapshot() -> MemorySnapshot {
    use std::collections::{HashMap, HashSet};
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    let me = std::process::id();
    let mut parents: HashMap<u32, u32> = HashMap::new();
    let mut names: HashMap<u32, String> = HashMap::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return MemorySnapshot::default();
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                names.insert(entry.th32ProcessID, String::from_utf16_lossy(&entry.szExeFile[..len]));
                parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
    // Árvore de processos a partir do Atlas Test.
    let mut tree: HashSet<u32> = HashSet::from([me]);
    loop {
        let before = tree.len();
        for (pid, parent) in &parents {
            if tree.contains(parent) && *pid != *parent {
                tree.insert(*pid);
            }
        }
        if tree.len() == before {
            break;
        }
    }
    let mut out = MemorySnapshot { supported: true, ..Default::default() };
    for pid in tree {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                continue;
            }
            let mut c: PROCESS_MEMORY_COUNTERS_EX = std::mem::zeroed();
            c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
            let ok = GetProcessMemoryInfo(h, &mut c as *mut _ as *mut _, c.cb) != 0;
            CloseHandle(h);
            if ok {
                out.total_working_set_bytes += c.WorkingSetSize as u64;
                out.total_private_bytes += c.PrivateUsage as u64;
                out.processes.push(ProcessMemory {
                    pid,
                    name: names.get(&pid).cloned().unwrap_or_default(),
                    working_set_bytes: c.WorkingSetSize as u64,
                    private_bytes: c.PrivateUsage as u64,
                });
            }
        }
    }
    out.processes.sort_by_key(|p| std::cmp::Reverse(p.working_set_bytes));
    out
}

#[cfg(not(windows))]
pub fn memory_snapshot() -> MemorySnapshot {
    MemorySnapshot::default()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbProbe {
    pub label: String,
    pub ms: f64,
    pub rows: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfSnapshot {
    pub memory: MemorySnapshot,
    pub uptime_ms: u128,
    pub startup_ms: Option<u128>,
    pub db_probes: Vec<DbProbe>,
}

const PROBES: &[(&str, &str)] = &[
    ("Contar conteúdos", "SELECT COUNT(*) FROM contents WHERE deleted_at IS NULL"),
    (
        "Listar conteúdos com disciplina (junção)",
        "SELECT COUNT(*) FROM (SELECT c.id FROM contents c JOIN subjects s ON s.id = c.subject_id WHERE c.deleted_at IS NULL ORDER BY c.updated_at DESC LIMIT 500)",
    ),
    ("Flashcards vencidos", "SELECT COUNT(*) FROM flashcards WHERE deleted_at IS NULL AND (due_at IS NULL OR due_at <= datetime('now'))"),
    ("Busca textual (LIKE) em anotações", "SELECT COUNT(*) FROM contents WHERE notes_md LIKE '%variação%'"),
];

#[tauri::command]
pub fn dev_perf_snapshot(
    db: tauri::State<'_, DbState>,
    dev: tauri::State<'_, DevState>,
    probe_db: bool,
) -> Result<PerfSnapshot, String> {
    let db_probes = if probe_db {
        crate::db::with_db(&db, |c| {
            let mut out = Vec::new();
            for (label, sql) in PROBES {
                let t0 = std::time::Instant::now();
                let rows: i64 = c.query_row(sql, [], |r| r.get(0)).unwrap_or(-1);
                out.push(DbProbe {
                    label: label.to_string(),
                    ms: t0.elapsed().as_secs_f64() * 1000.0,
                    rows,
                });
            }
            Ok(out)
        })?
    } else {
        Vec::new()
    };
    Ok(PerfSnapshot {
        memory: memory_snapshot(),
        uptime_ms: super::process_uptime_ms(),
        startup_ms: *dev.ready_ms.lock().unwrap_or_else(|p| p.into_inner()),
        db_probes,
    })
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(windows)]
    fn memory_snapshot_measures_this_process() {
        let m = super::memory_snapshot();
        assert!(m.supported);
        assert!(m.total_working_set_bytes > 1024 * 1024, "{m:?}");
        assert!(m.processes.iter().any(|p| p.pid == std::process::id()));
    }

    #[test]
    fn probes_run_on_the_real_schema() {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        crate::db::run_migrations(&c).unwrap();
        for (_, sql) in super::PROBES {
            let n: i64 = c.query_row(sql, [], |r| r.get(0)).unwrap();
            assert_eq!(n, 0);
        }
    }
}
