/**
 * Atlas 0.6.0 — Configurações › Minha conta.
 * Mostra só o que o host verificou (sem indicador fictício de sincronização).
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, Database, KeyRound, LogIn, LogOut, Pencil, ShieldAlert, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { formatDate, formatRelative } from "@/lib/utils";
import { nameError, validateNewPassword, type FieldErrors } from "@/domain/accountValidation";
import { accountApi, type LocalDataInfo, type MigrationReport } from "./accountApi";
import { toAccountError, type AccountError } from "./accountErrors";
import { useAccount } from "./AccountProvider";
import { Avatar, ConnectivityBadge, connectivityView, FormField, Notice, PasswordField, Spinner } from "./AccountUi";
import { restartAtlas, savePendingBeforeSwitch } from "./profileSwitch";
import { useSubmit } from "./useSubmit";

const card = "space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 py-1.5 text-sm sm:grid-cols-[170px_1fr] sm:gap-3">
      <dt className="text-xs text-[var(--color-text-muted)] sm:text-sm">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function AccountSettingsPage() {
  const { status, browserOnline, refresh } = useAccount();
  const navigate = useNavigate();
  const toast = useToast();
  const account = status.account;
  const view = connectivityView(status, browserOnline);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Minha conta</h2>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Conta opcional. Seus dados ficam neste computador; a sincronização entre dispositivos ainda não existe nesta versão.
        </p>
      </div>

      {status.registryWarning && <Notice tone="warning">{status.registryWarning}</Notice>}
      {status.configError && <Notice tone="warning">{status.configError}</Notice>}
      {status.restartPending && <RestartPendingNotice />}
      {status.pendingRevocations > 0 && (
        <Notice tone="info">
          Uma sessão encerrada sem internet ainda será revogada no servidor assim que houver conexão. Ela já não dá acesso
          a nada neste computador.
        </Notice>
      )}

      {status.mode === "account" && account ? (
        <>
          <section className={card} aria-labelledby="acc-title">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={account.displayName} email={account.email} size={48} />
              <div className="min-w-0 flex-1">
                <div id="acc-title" className="truncate font-medium">
                  {account.displayName || "Sem nome"}
                </div>
                <div className="truncate text-sm text-[var(--color-text-muted)]">{account.email}</div>
              </div>
              <ConnectivityBadge status={status} browserOnline={browserOnline} />
            </div>
            <dl className="divide-y divide-[var(--color-border-subtle)]">
              <Row label="Estado da autenticação">
                <span className="font-medium">{view.label}</span>
                <span className="block text-xs text-[var(--color-text-muted)]">{view.detail}</span>
              </Row>
              <Row label="E-mail confirmado">{account.emailConfirmed ? "Sim" : "Não"}</Row>
              <Row label="ID da conta">
                <span className="inline-flex max-w-full items-center gap-1.5">
                  <code className="truncate text-xs">{account.id}</code>
                  <button
                    type="button"
                    className="rounded p-1 text-[var(--color-text-faint)] hover:text-[var(--color-text)]"
                    aria-label="Copiar ID da conta"
                    onClick={() => void navigator.clipboard?.writeText(account.id).then(() => toast.push("ID copiado", "info"))}
                  >
                    <Copy size={12} />
                  </button>
                </span>
              </Row>
              {account.createdAt && <Row label="Conta criada em">{formatDate(account.createdAt)}</Row>}
              {account.lastVerifiedAt && <Row label="Última confirmação no servidor">{formatRelative(account.lastVerifiedAt)}</Row>}
              <Row label="Dados desta conta neste PC">
                <code className="break-all text-xs">{status.profileDir}</code>
              </Row>
            </dl>
            {!status.sessionPersisted && (
              <Notice tone="warning">O cofre do sistema não aceitou guardar a sessão: ao fechar o Atlas, será preciso entrar de novo.</Notice>
            )}
            <div className="flex flex-wrap gap-2">
              {status.session === "expired" && (
                <Button variant="primary" size="sm" onClick={() => navigate(`/conta/entrar?email=${encodeURIComponent(account.email)}`)}>
                  <LogIn size={14} /> Entrar de novo
                </Button>
              )}
              {(status.session === "offline" || status.session === "checking") && (
                <Button size="sm" onClick={() => void refresh(true)}>
                  Verificar conexão
                </Button>
              )}
            </div>
          </section>
          <NameSection current={account.displayName ?? ""} disabled={status.session !== "online"} />
          <PasswordSection disabled={status.session === "expired"} />
          <LocalDataSection />
          <SignOutSection />
          <DeleteSection email={account.email} profileDir={status.profileDir} />
        </>
      ) : (
        <section className={card}>
          <div className="flex items-center gap-3">
            <Avatar name="" email="" size={44} />
            <div className="min-w-0 flex-1">
              <div className="font-medium">Modo local</div>
              <div className="text-sm text-[var(--color-text-muted)]">Você usa o Atlas sem conta. Todos os dados ficam neste computador.</div>
            </div>
            <ConnectivityBadge status={status} browserOnline={browserOnline} />
          </div>
          {status.configured ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => navigate("/conta/entrar")}>
                <LogIn size={14} /> Entrar
              </Button>
              <Button size="sm" onClick={() => navigate("/conta/criar")}>
                <UserPlus size={14} /> Criar conta
              </Button>
            </div>
          ) : (
            <Notice tone="info">As contas ainda não estão configuradas nesta instalação. O modo local continua completo.</Notice>
          )}
          <p className="text-xs text-[var(--color-text-muted)]">
            Ao entrar numa conta, o Atlas abre um espaço de dados separado para ela. Os dados deste modo local não são
            apagados nem movidos; você pode copiá-los para a conta depois, se quiser.
          </p>
        </section>
      )}

      {status.mode === "local" && status.deletedAccounts.length > 0 && (
        <section className={card}>
          <h3 className="text-sm font-medium">Dados de contas excluídas neste computador</h3>
          <p className="text-xs text-[var(--color-text-muted)]">
            Estas contas foram excluídas do servidor, mas os estudos delas continuam neste PC. O Atlas não os abre mais.
            Apagar remove a pasta, as chaves de IA guardadas para a conta e o e-mail desta lista — sem volta.
          </p>
          <ul className="space-y-2 text-xs">
            {status.deletedAccounts.map((d) => (
              <DeletedAccountRow key={d.id} id={d.id} email={d.email} deletedAt={d.deletedAt} dataDir={d.dataDir} />
            ))}
          </ul>
        </section>
      )}

      {__ATLAS_CHANNEL__ === "test" && status.configEditable && status.configSource !== "embedded" && <DevProjectSection />}
    </div>
  );
}

/** CDX-013: a troca de conta só termina com o reinício; até lá nada online é feito. */
function RestartPendingNotice() {
  return (
    <Notice tone="warning">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span>Outra conta foi conectada. Reinicie o Atlas para abrir os dados dela.</span>
        <Button size="sm" variant="primary" onClick={() => void savePendingBeforeSwitch().then(() => restartAtlas())}>
          Reiniciar agora
        </Button>
      </span>
    </Notice>
  );
}

/** ATL-065: apagar os dados deste PC de uma conta já excluída. */
function DeletedAccountRow({ id, email, deletedAt, dataDir }: { id: string; email: string; deletedAt: string | null; dataDir: string }) {
  const { reload } = useAccount();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<AccountError | null>(null);
  const { run, busy } = useSubmit(async () => {
    setError(null);
    try {
      await accountApi.eraseDeleted(id);
      await reload();
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <li className="space-y-1">
      <div>
        {email} · excluída {formatRelative(deletedAt)} — <code className="break-all">{dataDir}</code>
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>Apagar estes dados deste computador? Não há como desfazer.</span>
          <Button size="sm" variant="danger" onClick={() => void run()} disabled={busy} aria-busy={busy}>
            {busy && <Spinner />} Apagar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
            Cancelar
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          <Trash2 size={12} /> Apagar dados deste computador…
        </Button>
      )}
      {error && <Notice tone="error">{error.message}</Notice>}
    </li>
  );
}

function NameSection({ current, disabled }: { current: string; disabled: boolean }) {
  const { reload } = useAccount();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(current);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<AccountError | null>(null);
  const { run, busy } = useSubmit(async () => {
    setError(null);
    const fe = nameError(name);
    setFieldError(fe);
    if (fe) return;
    try {
      const saved = await accountApi.updateName(name);
      setName(saved);
      setEditing(false);
      await reload();
      toast.push("Nome atualizado");
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Nome</h3>
        {!editing && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={disabled} title={disabled ? "Precisa de conexão com o servidor" : undefined}>
            <Pencil size={13} /> Editar
          </Button>
        )}
      </div>
      {editing ? (
        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <FormField label="Nome exibido" value={name} onChange={(e) => setName(e.target.value)} error={fieldError} autoFocus maxLength={80} disabled={busy} />
          {error && <Notice tone="error">{error.message}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy && <Spinner />} Salvar
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(false); setName(current); setFieldError(null); }} disabled={busy}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-[var(--color-text-muted)]">{current || "Sem nome"}{disabled && " · editar precisa de conexão"}</p>
      )}
    </section>
  );
}

function PasswordSection({ disabled }: { disabled: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<FieldErrors<"current" | "password" | "confirm">>({});
  const [error, setError] = useState<AccountError | null>(null);
  const { run, busy } = useSubmit(async () => {
    setError(null);
    const v: FieldErrors<"current" | "password" | "confirm"> = validateNewPassword(form);
    if (!form.current) v.current = "Informe a senha atual.";
    setErrors(v);
    if (Object.keys(v).length) return;
    try {
      await accountApi.changePassword({ currentPassword: form.current, newPassword: form.password });
      setForm({ current: "", password: "", confirm: "" });
      setOpen(false);
      toast.push("Senha alterada");
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Senha</h3>
        {!open && (
          <Button size="sm" variant="ghost" onClick={() => setOpen(true)} disabled={disabled}>
            <KeyRound size={13} /> Trocar senha
          </Button>
        )}
      </div>
      {open ? (
        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <PasswordField label="Senha atual" autoComplete="current-password" value={form.current} onChange={(e) => setForm((f) => ({ ...f, current: e.target.value }))} error={errors.current} disabled={busy} autoFocus />
          <PasswordField label="Nova senha" autoComplete="new-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} error={errors.password} showStrength disabled={busy} hint="Pelo menos 8 caracteres, com letras e números." />
          <PasswordField label="Confirmar nova senha" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))} error={errors.confirm} disabled={busy} />
          {error && <Notice tone="error">{error.message}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy && <Spinner />} Salvar nova senha
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setOpen(false); setForm({ current: "", password: "", confirm: "" }); setErrors({}); }} disabled={busy}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-[var(--color-text-muted)]">A senha nunca é guardada neste computador. Trocar precisa de internet.</p>
      )}
    </section>
  );
}

function LocalDataSection() {
  const toast = useToast();
  const [info, setInfo] = useState<LocalDataInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<AccountError | null>(null);
  const [report, setReport] = useState<MigrationReport | null>(null);

  const load = useCallback(() => {
    accountApi
      .localData()
      .then(setInfo)
      .catch((e) => setLoadError(toAccountError(e).message));
  }, []);
  useEffect(load, [load]);

  const { run, busy } = useSubmit(async () => {
    setError(null);
    try {
      await savePendingBeforeSwitch();
      const r = await accountApi.migrateLocal();
      setReport(r);
      setConfirmOpen(false);
      toast.push("Dados locais copiados para a conta");
      // O banco da conta foi trocado pela cópia: recarrega a interface inteira.
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      setError(toAccountError(e));
    }
  });

  if (loadError) return <Notice tone="warning">{loadError}</Notice>;
  if (!info || (!info.local.exists && info.migrations.length === 0)) return null;
  const labels = Object.fromEntries(info.labels);
  const items = Object.entries(info.local.counts).filter(([, n]) => n > 0);

  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Database size={14} aria-hidden /> Dados do modo local
      </h3>
      {info.local.total > 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">
          Este computador tem {info.local.total} {info.local.total === 1 ? "registro" : "registros"} do modo local
          {info.local.libraryFiles > 0 && ` e ${info.local.libraryFiles} PDF(s)`}. Eles continuam no modo local e não aparecem nesta conta.
        </p>
      ) : (
        <p className="text-sm text-[var(--color-text-muted)]">O modo local não tem dados.</p>
      )}
      {info.migrations.map((m) => (
        <Notice key={m.id} tone="success">
          Cópia feita em {formatDate(m.at, "dd/MM/yyyy HH:mm")}: {m.total} registros e {m.libraryFiles} PDF(s). Backup do modo local:{" "}
          <code className="break-all">{m.backupPath}</code>
        </Notice>
      ))}
      {report && (
        <Notice tone="success">
          {report.total} registros e {report.libraryFiles} PDF(s) copiados. Recarregando…
          {report.foreignKeyWarnings > 0 && ` (${report.foreignKeyWarnings} vínculo(s) inconsistente(s) já existiam nos dados locais e foram copiados como estavam.)`}
        </Notice>
      )}
      {info.canMigrate ? (
        <Button size="sm" onClick={() => { setUnderstood(false); setError(null); setConfirmOpen(true); }}>
          Copiar os dados locais para esta conta…
        </Button>
      ) : (
        info.reason && info.local.total > 0 && !report && <p className="text-xs text-[var(--color-text-faint)]">{info.reason}</p>
      )}

      <Modal open={confirmOpen} title="Copiar dados locais para a conta" onClose={() => !busy && setConfirmOpen(false)}>
        <div className="space-y-3 text-sm">
          <p>O Atlas vai:</p>
          <ol className="list-decimal space-y-1 pl-5 text-[var(--color-text-muted)]">
            <li>criar um backup completo do modo local e conferir a integridade;</li>
            <li>copiar os dados e os PDFs para o espaço desta conta, numa pasta temporária;</li>
            <li>conferir a cópia e só então ativá-la. Se algo falhar, nada muda.</li>
          </ol>
          {items.length > 0 && (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 rounded-lg bg-[var(--color-bg-soft)] p-3 text-xs">
              {items.map(([k, n]) => (
                <li key={k} className="flex justify-between gap-2">
                  <span className="truncate">{labels[k] ?? k}</span>
                  <span className="tabular-nums text-[var(--color-text-muted)]">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-[var(--color-text-muted)]">
            O modo local continua com os dados originais (nada é apagado). A cópia é feita uma vez por conta e só para uma conta sem dados neste PC.
          </p>
          <p className="text-xs text-[var(--color-text-muted)]">
            {/* CUR-005 / CUR-010 */}
            As chaves de IA (GPT, Claude) não são copiadas: cadastre-as de novo nesta conta. Ajustes do painel feitos
            nesta conta são substituídos pelos do modo local (o banco atual da conta é guardado em backup).
          </p>
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} disabled={busy} className="mt-0.5" />
            Entendi e quero copiar os dados do modo local para esta conta.
          </label>
          {error && <Notice tone="error">{error.message}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void run()} disabled={!understood || busy} aria-busy={busy}>
              {busy && <Spinner />} {busy ? "Copiando…" : "Copiar dados"}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

function SignOutSection() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<AccountError | null>(null);
  const [leaving, setLeaving] = useState(false);
  const { run, busy } = useSubmit(async () => {
    setError(null);
    try {
      await savePendingBeforeSwitch();
      const r = await accountApi.signOut();
      setLeaving(true);
      if (r.restartRequired) await restartAtlas();
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <section className={card}>
      <h3 className="text-sm font-medium">Sair</h3>
      <p className="text-sm text-[var(--color-text-muted)]">
        Ao sair, o Atlas volta ao modo local. Os dados desta conta ficam neste computador e voltam quando você entrar de novo. Funciona também sem internet.
      </p>
      <Button size="sm" onClick={() => setOpen(true)}>
        <LogOut size={14} /> Sair da conta
      </Button>
      <Modal open={open} title="Sair da conta?" onClose={() => !busy && setOpen(false)}>
        <div className="space-y-3 text-sm">
          <p className="text-[var(--color-text-muted)]">As anotações pendentes são gravadas e o Atlas reinicia no modo local. Nenhum dado é apagado.</p>
          {error && <Notice tone="error">{error.message}</Notice>}
          {leaving && <Notice tone="info">Reiniciando…</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void run()} disabled={busy || leaving}>
              {busy && <Spinner />} Sair
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

function DeleteSection({ email, profileDir }: { email: string; profileDir: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [eraseLocal, setEraseLocal] = useState(true);
  const [error, setError] = useState<AccountError | null>(null);
  const [done, setDone] = useState(false);
  const { run, busy } = useSubmit(async () => {
    setError(null);
    try {
      await savePendingBeforeSwitch();
      const r = await accountApi.deleteAccount({ password, confirmation, eraseLocal });
      setPassword("");
      setDone(true);
      if (r.restartRequired) setTimeout(() => void restartAtlas(), 1500);
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <section className="space-y-3 rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-bg-elevated)] p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--color-danger)]">
        <ShieldAlert size={14} aria-hidden /> Excluir conta
      </h3>
      <p className="text-sm text-[var(--color-text-muted)]">Remove a conta do servidor de forma permanente. Precisa de internet e da sua senha.</p>
      <Button size="sm" variant="danger" onClick={() => { setOpen(true); setError(null); setConfirmation(""); setPassword(""); }}>
        <Trash2 size={14} /> Excluir conta…
      </Button>
      <Modal open={open} title="Excluir conta" onClose={() => !busy && !done && setOpen(false)}>
        {done ? (
          <Notice tone="success">
            Conta excluída. O Atlas vai reiniciar no modo local
            {eraseLocal ? " e apagar os dados desta conta neste computador." : "."}
          </Notice>
        ) : (
          <form
            className="space-y-3 text-sm"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <div>
              <p className="font-medium">O que é apagado no servidor (sem volta):</p>
              <ul className="list-disc pl-5 text-[var(--color-text-muted)]">
                <li>o login {email} e a sessão em todos os dispositivos;</li>
                <li>o perfil da conta (nome).</li>
              </ul>
            </div>
            <div>
              <p className="font-medium">Neste computador:</p>
              <ul className="list-disc pl-5 text-[var(--color-text-muted)]">
                <li>
                  os estudos desta conta (cursos, anotações, exercícios, flashcards, PDFs, histórico da IATLAS) ficam na pasta{" "}
                  <code className="break-all text-xs">{profileDir}</code>
                  {eraseLocal ? " e serão apagados no reinício, junto com as chaves de IA desta conta;" : ", que o Atlas não abrirá mais;"}
                </li>
                <li>o modo local fica intacto.</li>
              </ul>
              <label className="mt-2 flex items-start gap-2 text-xs">
                <input type="checkbox" checked={eraseLocal} onChange={(e) => setEraseLocal(e.target.checked)} disabled={busy} className="mt-0.5" />
                Apagar também os dados desta conta neste computador (sem volta). Desmarque para guardar uma cópia local.
              </label>
            </div>
            <PasswordField label="Senha atual" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            <FormField label='Digite EXCLUIR para confirmar' value={confirmation} onChange={(e) => setConfirmation(e.target.value)} disabled={busy} autoComplete="off" />
            {error && <Notice tone="error">{error.message}</Notice>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
                Cancelar
              </Button>
              <Button type="submit" variant="danger" disabled={busy || confirmation.trim() !== "EXCLUIR" || !password} aria-busy={busy}>
                {busy && <Spinner />} Excluir definitivamente
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}

/** Projeto Supabase de desenvolvimento (só no canal de testes; nunca na build oficial). */
function DevProjectSection() {
  const { status, reload } = useAccount();
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState<AccountError | null>(null);
  const save = useSubmit(async () => {
    setError(null);
    try {
      await accountApi.saveConfig({ url, anonKey: key });
      setKey("");
      await reload();
      toast.push("Projeto configurado");
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  const clear = useSubmit(async () => {
    setError(null);
    try {
      await accountApi.clearConfig();
      await reload();
    } catch (e) {
      setError(toAccountError(e));
    }
  });
  return (
    <section className={card}>
      <h3 className="text-sm font-medium">Projeto Supabase (desenvolvimento)</h3>
      <p className="text-xs text-[var(--color-text-muted)]">
        Só neste canal. Use a URL do projeto e a chave <strong>anon / publishable</strong>. Chaves secretas e service_role são recusadas.
        Passo a passo em docs/SUPABASE_SETUP.md.
      </p>
      {status.configured && <Notice tone="success">Configurado: {status.projectHost}</Notice>}
      <form
        className="space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save.run();
        }}
      >
        <FormField label="URL do projeto" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} disabled={save.busy} />
        <PasswordField label="Chave anon / publishable" value={key} onChange={(e) => setKey(e.target.value)} disabled={save.busy} autoComplete="off" />
        {error && <Notice tone="error">{error.message}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" size="sm" variant="primary" disabled={save.busy || !url || !key}>
            {save.busy && <Spinner />} Salvar
          </Button>
          {status.configured && (
            <Button type="button" size="sm" variant="ghost" onClick={() => void clear.run()} disabled={clear.busy}>
              Remover configuração
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
