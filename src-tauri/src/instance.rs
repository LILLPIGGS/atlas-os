//! Instância única por canal (ATL-056 / ATL-066, pré-release 0.6.0).
//!
//! Duas janelas do mesmo canal compartilhavam o `profiles/registry.json` e o banco do perfil sem
//! nenhuma coordenação: a última gravação do registro vencia, e uma troca de conta ou cópia de
//! dados numa janela podia substituir o banco que a outra estava usando. Agora cada processo
//! segura uma trava exclusiva do sistema operacional (`File::try_lock`, `LockFileEx` no Windows)
//! num arquivo da pasta de dados do canal. Stable e Test têm pastas diferentes, então continuam
//! podendo ficar abertos juntos. A trava some sozinha quando o processo termina (inclusive em queda).
//!
//! Reinício (troca de conta, atualização): o processo novo pode subir antes de o antigo terminar,
//! por isso a tentativa se repete por alguns segundos antes de desistir.

use std::fs::{File, OpenOptions, TryLockError};
use std::path::Path;
use std::time::{Duration, Instant};

pub const LOCK_FILE: &str = ".instancia.lock";

/// Trava mantida durante toda a vida do processo (gerenciada pelo Tauri).
pub struct InstanceLock {
    _file: File,
}

#[derive(Debug, PartialEq, Eq)]
pub enum LockError {
    /// Outra janela do mesmo canal está aberta.
    Busy,
    /// Não deu para criar/abrir o arquivo de trava (o Atlas segue sem a trava e registra o motivo).
    Io(String),
}

pub fn try_acquire(dir: &Path) -> Result<InstanceLock, LockError> {
    std::fs::create_dir_all(dir).map_err(|e| LockError::Io(e.to_string()))?;
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(dir.join(LOCK_FILE))
        .map_err(|e| LockError::Io(e.to_string()))?;
    match file.try_lock() {
        Ok(()) => Ok(InstanceLock { _file: file }),
        Err(TryLockError::WouldBlock) => Err(LockError::Busy),
        Err(TryLockError::Error(e)) => Err(LockError::Io(e.to_string())),
    }
}

/// Tenta até `wait` (reinício em andamento) antes de concluir que outra janela está aberta.
pub fn acquire(dir: &Path, wait: Duration) -> Result<InstanceLock, LockError> {
    let start = Instant::now();
    loop {
        match try_acquire(dir) {
            Err(LockError::Busy) if start.elapsed() < wait => std::thread::sleep(Duration::from_millis(100)),
            other => return other,
        }
    }
}

pub const BUSY_MESSAGE: &str = "O Atlas já está aberto neste computador. Use a janela que já está aberta \
(veja a barra de tarefas). Abrir duas janelas do mesmo Atlas ao mesmo tempo pode misturar contas e dados, \
por isso esta segunda janela não será aberta.";

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("atlas-inst-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// ATL-056: a segunda instância do mesmo canal é barrada; outro canal (outra pasta) não.
    #[test]
    fn atl056_second_instance_of_the_same_channel_is_refused() {
        let stable = tmp();
        let test = tmp();
        let first = try_acquire(&stable).unwrap();
        assert_eq!(try_acquire(&stable).err(), Some(LockError::Busy));
        let other_channel = try_acquire(&test);
        assert!(other_channel.is_ok(), "Stable e Test podem ficar abertos juntos");
        drop(first);
        assert!(try_acquire(&stable).is_ok(), "a trava sai junto com o processo/handle");
        let _ = std::fs::remove_dir_all(stable);
        let _ = std::fs::remove_dir_all(test);
    }

    /// Reinício: o processo novo espera o antigo soltar a trava.
    #[test]
    fn restart_waits_for_the_previous_process() {
        let dir = tmp();
        let first = try_acquire(&dir).unwrap();
        let releaser = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(first);
        });
        let second = acquire(&dir, Duration::from_secs(5));
        releaser.join().unwrap();
        assert!(second.is_ok());
        assert_eq!(acquire(&dir, Duration::from_millis(200)).err(), Some(LockError::Busy));
        let _ = std::fs::remove_dir_all(dir);
    }
}
