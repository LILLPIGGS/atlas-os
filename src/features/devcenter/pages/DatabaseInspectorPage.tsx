import { useCallback, useEffect, useState } from "react";
import { DatabaseBackup, History, RefreshCw, ShieldCheck, Table2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { api, type AcademicIntegrityReport } from "@/services/api";
import { devApi, type BackupFile, type DbCheck, type DbOverview, type TablePreview } from "../devApi";
import { DevCard, Pill, Stat, errorText, fmtBytes, fmtMs, fmtWhen } from "../ui";

export function DatabaseInspectorPage() {
  const toast = useToast();
  const [overview, setOverview] = useState<DbOverview | null>(null);
  const [check, setCheck] = useState<DbCheck | null>(null);
  const [academic, setAcademic] = useState<AcademicIntegrityReport | null>(null);
  const [table, setTable] = useState<string | null>(null);
  const [preview, setPreview] = useState<TablePreview | null>(null);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [restore, setRestore] = useState<BackupFile | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await devApi.dbOverview());
      const [list, pend] = await devApi.dbBackupsList();
      setBackups(list);
      setPending(pend);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const runCheck = async () => {
    setBusy(true);
    try {
      setCheck(await devApi.dbCheck());
      setAcademic(await api.getAcademicIntegrityReport());
    } catch (e) {
      toast.push(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const openTable = async (name: string) => {
    setTable(name);
    try {
      setPreview(await devApi.dbPreview(name, 50));
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const backup = async () => {
    try {
      const b = await devApi.dbBackupCreate();
      toast.push(`Backup experimental criado: ${b.fileName}`);
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const scheduleRestore = async () => {
    if (!restore) return;
    try {
      await devApi.dbRestoreSchedule(restore.fileName, confirmText);
      setRestore(null);
      setConfirmText("");
      await load();
      toast.push("Restauração agendada. Reinicie o Atlas Test para aplicar.", "info");
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const s = overview?.summary;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] p-2 text-xs text-[var(--color-text-muted)]">
        Banco do <strong>Atlas Test</strong>, aberto em modo somente leitura. O banco do Atlas Stable nunca é acessado
        daqui. Backup e restauração pedem confirmação, e a restauração guarda o banco atual antes de substituir.
      </div>
      {s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Tamanho" value={fmtBytes(s.sizeBytes)} hint={`WAL ${fmtBytes(s.walBytes)} · ${overview?.journalMode}`} />
          <Stat label="Esquema" value={`${s.schemaVersion} / ${s.expectedSchemaVersion}`} tone={s.schemaVersion === s.expectedSchemaVersion ? "ok" : "bad"} />
          <Stat label="Integridade rápida" value={s.quickCheck || s.error || "—"} tone={s.quickCheck === "ok" ? "ok" : "bad"} />
          <Stat label="Páginas" value={overview?.pageCount ?? "—"} hint={`${overview?.freelistCount ?? 0} livres · ${overview?.pageSize ?? 0} B cada`} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <DevCard
          title="Verificação de integridade"
          icon={<ShieldCheck size={16} />}
          actions={
            <Button size="sm" onClick={() => void runCheck()} disabled={busy}>
              <RefreshCw size={14} /> {busy ? "Verificando…" : "Verificar"}
            </Button>
          }
        >
          {!check ? (
            <p className="text-sm text-[var(--color-text-muted)]">
              Executa integrity_check, foreign_key_check e o diagnóstico de vínculos acadêmicos (ATL-038), tudo em leitura.
            </p>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Pill tone={check.ok ? "ok" : "bad"}>{check.ok ? "íntegro" : "problemas"}</Pill>
                <span className="text-xs text-[var(--color-text-muted)]">
                  {fmtWhen(check.checkedAt)} · {fmtMs(check.durationMs)}
                </span>
              </div>
              <div className="text-xs">integrity_check: {check.integrity.join("; ")}</div>
              <div className="text-xs">foreign_key_check: {check.foreignKeyViolations.length} violação(ões)</div>
              {check.foreignKeyViolations.slice(0, 10).map((v) => (
                <div key={v} className="text-xs text-[var(--color-danger)]">
                  {v}
                </div>
              ))}
              {academic && (
                <div className="border-t border-[var(--color-border-subtle)] pt-2">
                  <div className="text-xs font-medium">Registros inconsistentes (vínculos acadêmicos)</div>
                  {academic.issues.length === 0 ? (
                    <div className="text-xs text-[var(--color-success)]">Nenhum encontrado em {academic.activeContents} conteúdos.</div>
                  ) : (
                    <ul className="mt-1 max-h-40 space-y-1 overflow-auto text-xs">
                      {academic.issues.map((i) => (
                        <li key={`${i.kind}-${i.entityId}`}>
                          <Pill tone={i.severity === "orphan" ? "bad" : "warn"}>{i.severity}</Pill> {i.title} — {i.detail}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </DevCard>

        <DevCard
          title="Backups experimentais"
          icon={<DatabaseBackup size={16} />}
          actions={
            <Button size="sm" onClick={() => void backup()}>
              <DatabaseBackup size={14} /> Criar backup
            </Button>
          }
        >
          {pending && (
            <div className="mb-2 flex items-center gap-2 rounded-md bg-[var(--color-warning)]/10 p-2 text-xs text-[var(--color-warning)]">
              Restauração de {pending} agendada para o próximo início.
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={async () => {
                  await devApi.dbRestoreCancel();
                  await load();
                }}
              >
                <Undo2 size={12} /> Cancelar
              </Button>
            </div>
          )}
          {backups.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhum backup experimental.</p>
          ) : (
            <ul className="max-h-60 space-y-1 overflow-auto text-xs">
              {backups.map((b) => (
                <li key={b.fileName} className="flex items-center gap-2">
                  <History size={12} />
                  <span className="font-mono">{b.fileName}</span>
                  <span className="text-[var(--color-text-faint)]">{fmtBytes(b.sizeBytes)}</span>
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setRestore(b)}>
                    Restaurar…
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DevCard>
      </div>

      <DevCard title="Tabelas e migrações" icon={<Table2 size={16} />}>
        <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div className="space-y-3">
            <ul className="max-h-[50vh] overflow-auto text-xs">
              {overview?.tables.map((t) => (
                <li key={t.name}>
                  <button
                    type="button"
                    onClick={() => void openTable(t.name)}
                    className={`flex w-full justify-between rounded px-2 py-1 text-left hover:bg-[var(--color-bg-soft)] ${table === t.name ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]" : ""}`}
                  >
                    <span className="truncate font-mono">{t.name}</span>
                    <span className="text-[var(--color-text-faint)]">{t.rows}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div>
              <div className="mb-1 text-xs font-medium text-[var(--color-text-faint)]">Migrações aplicadas</div>
              <ul className="space-y-0.5 text-[11px]">
                {overview?.migrations.map((m) => (
                  <li key={m.version}>
                    {String(m.version).padStart(3, "0")} · {fmtWhen(m.appliedAt)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="min-w-0">
            {!preview ? (
              <p className="text-sm text-[var(--color-text-muted)]">Escolha uma tabela para ver as primeiras linhas (somente leitura).</p>
            ) : (
              <>
                <div className="mb-1 text-xs text-[var(--color-text-muted)]">
                  {table}: mostrando {preview.rows.length} de {preview.total} registro(s); textos longos aparecem cortados.
                </div>
                <div className="max-h-[50vh] overflow-auto rounded border border-[var(--color-border-subtle)]">
                  <table className="text-[11px]">
                    <thead className="sticky top-0 bg-[var(--color-bg-soft)]">
                      <tr>
                        {preview.columns.map((c) => (
                          <th key={c} className="whitespace-nowrap px-2 py-1 text-left font-medium">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((r, i) => (
                        <tr key={i} className="border-t border-[var(--color-border-subtle)]">
                          {r.map((v, j) => (
                            <td key={j} className="max-w-[260px] truncate px-2 py-1 font-mono" title={v ?? "NULL"}>
                              {v ?? <span className="text-[var(--color-text-faint)]">NULL</span>}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </DevCard>

      <Modal open={restore !== null} title="Restaurar backup experimental" onClose={() => setRestore(null)}>
        <p className="text-sm text-[var(--color-text-muted)]">
          O backup <strong>{restore?.fileName}</strong> substituirá o banco do Atlas Test no próximo início. Antes, o
          banco atual é movido para <code>devcenter/backups/pre-restore-…</code> (nada é apagado). Backups corrompidos ou
          de uma versão mais nova são recusados. Digite <strong>RESTAURAR</strong> para confirmar.
        </p>
        <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="mt-3" aria-label="Confirmação" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRestore(null)}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={confirmText !== "RESTAURAR"} onClick={() => void scheduleRestore()}>
            Agendar restauração
          </Button>
        </div>
      </Modal>
    </div>
  );
}
