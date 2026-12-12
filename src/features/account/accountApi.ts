/**
 * Atlas 0.6.0 — ponte IPC de conta. A interface nunca recebe tokens: só o estado.
 * Fora do desktop (Vite/Vitest no navegador) o Atlas fica no modo local e as contas não existem.
 */
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/utils";

export type SessionState = "none" | "checking" | "online" | "offline" | "expired";

export type AccountView = {
  id: string;
  email: string;
  displayName: string | null;
  emailConfirmed: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
  lastVerifiedAt: string | null;
};

export type AccountStatus = {
  configured: boolean;
  configSource: "embedded" | "file" | null;
  configError: string | null;
  configEditable: boolean;
  projectHost: string | null;
  channel: "stable" | "test";
  mode: "local" | "account";
  account: AccountView | null;
  session: SessionState;
  sessionDetail: string | null;
  sessionPersisted: boolean;
  expiresAt: number | null;
  welcomeDone: boolean;
  needsWelcome: boolean;
  profileDir: string;
  registryWarning: string | null;
  deletedAccounts: { id: string; email: string; deletedAt: string | null; dataDir: string }[];
  /** CDX-013: outra conta foi adotada; só o reinício conclui a troca. */
  restartPending: boolean;
  /** ATL-064: sessões encerradas sem internet ainda não revogadas no servidor. */
  pendingRevocations: number;
};

export type SwitchResult = { restartRequired: boolean };
export type SignUpResult = { outcome: "confirm_email" | "signed_in" | "already_exists"; email: string; restartRequired: boolean };

export type DataSummary = {
  exists: boolean;
  total: number;
  counts: Record<string, number>;
  libraryFiles: number;
  sizeBytes: number;
};

export type MigrationRecord = {
  id: string;
  from: string;
  to: string;
  at: string;
  backupPath: string;
  total: number;
  counts: Record<string, number>;
  libraryFiles: number;
};

export type LocalDataInfo = {
  local: DataSummary;
  localDir: string;
  accountTotal: number | null;
  migrations: MigrationRecord[];
  canMigrate: boolean;
  reason: string | null;
  labels: [string, string][];
};

export type MigrationReport = {
  total: number;
  counts: Record<string, number>;
  libraryFiles: number;
  backupPath: string;
  previousTargetBackup: string | null;
  foreignKeyWarnings: number;
};

export type VerifyInput = { link?: string; email?: string; code?: string };

/** Estado fora do desktop: modo local, sem contas. */
export const LOCAL_ONLY_STATUS: AccountStatus = {
  configured: false,
  configSource: null,
  configError: null,
  configEditable: false,
  projectHost: null,
  channel: __ATLAS_CHANNEL__,
  mode: "local",
  account: null,
  session: "none",
  sessionDetail: null,
  sessionPersisted: true,
  expiresAt: null,
  welcomeDone: true,
  needsWelcome: false,
  profileDir: "",
  registryWarning: null,
  deletedAccounts: [],
  restartPending: false,
  pendingRevocations: 0,
};

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    return Promise.reject({ code: "not_configured", message: "Contas só existem no aplicativo desktop." });
  }
  return invoke<T>(cmd, args);
}

export const accountApi = {
  status: () => (isTauri() ? call<AccountStatus>("account_status") : Promise.resolve(LOCAL_ONLY_STATUS)),
  refresh: (force = false) =>
    isTauri() ? call<AccountStatus>("account_refresh", { force }) : Promise.resolve(LOCAL_ONLY_STATUS),
  checkConnection: () => call<void>("account_check_connection"),
  signUp: (input: { name: string; email: string; password: string }) => call<SignUpResult>("account_sign_up", { input }),
  signIn: (input: { email: string; password: string }) => call<SwitchResult>("account_sign_in", { input }),
  resendConfirmation: (email: string) => call<void>("account_resend_confirmation", { email }),
  confirmEmail: (input: VerifyInput) => call<SwitchResult>("account_confirm_email", { input }),
  requestPasswordReset: (email: string) => call<void>("account_request_password_reset", { email }),
  verifyRecovery: (input: VerifyInput) => call<string>("account_verify_recovery", { input }),
  completePasswordReset: (newPassword: string) => call<void>("account_complete_password_reset", { newPassword }),
  signOut: () => call<SwitchResult>("account_sign_out"),
  updateName: (name: string) => call<string>("account_update_name", { name }),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    call<void>("account_change_password", { input }),
  deleteAccount: (input: { password: string; confirmation: string; eraseLocal: boolean }) =>
    call<SwitchResult>("account_delete", { input }),
  /** ATL-065: apaga os dados deste PC de uma conta já excluída. */
  eraseDeleted: (id: string) => call<void>("account_erase_deleted", { id }),
  finishWelcome: () => (isTauri() ? call<void>("account_finish_welcome") : Promise.resolve()),
  saveConfig: (input: { url: string; anonKey: string }) => call<void>("account_save_config", { input }),
  clearConfig: () => call<void>("account_clear_config"),
  localData: () => call<LocalDataInfo>("account_local_data"),
  migrateLocal: () => call<MigrationReport>("account_migrate_local", { confirmed: true }),
};
