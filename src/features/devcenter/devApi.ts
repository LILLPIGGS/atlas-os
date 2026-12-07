/**
 * Comandos do Developer Center (somente no Atlas Test). Usa `invoke` direto — sem a
 * telemetria de IPC — para que gravar um log nunca gere outro log.
 */
import { invoke } from "@tauri-apps/api/core";

export type Level = "INFO" | "WARNING" | "ERROR";

export type BuildInfo = {
  channel: "stable" | "test";
  identifier: string;
  version: string;
  buildNumber: number | null;
  commit: string | null;
  builtAt: string | null;
  devCenter: boolean;
};

export type LogEntry = {
  id: number;
  ts: string;
  level: Level;
  category: string;
  source: string;
  message: string;
  context?: string | null;
};

export type LogInput = {
  level: Level;
  category: string;
  source: string;
  message: string;
  context?: string;
  ts?: string;
};

export type LogQuery = {
  afterId?: number;
  level?: string;
  category?: string;
  search?: string;
  limit?: number;
};

export type DbSummary = {
  sizeBytes: number;
  walBytes: number;
  schemaVersion: number;
  expectedSchemaVersion: number;
  quickCheck: string;
  tableCount: number;
  error?: string | null;
};

export type TestRun = {
  id: string;
  suite: string;
  status: "running" | "passed" | "failed" | "error" | "interrupted";
  startedAt: string;
  finishedAt?: string | null;
  durationMs?: number | null;
  exitCode?: number | null;
  summary?: string | null;
  output?: string | null;
  repoCommit?: string | null;
  buildNumber?: number | null;
};

export type UpdateEvent = {
  id: number;
  ts: string;
  kind: "install-started" | "installed" | "install-failed" | "install-refused" | string;
  fromBuild?: number | null;
  toBuild?: number | null;
  detail?: string | null;
};

export type DevDashboard = {
  build: BuildInfo;
  uptimeMs: number;
  startupMs: number | null;
  errorsTotal: number;
  errors24h: number;
  warnings24h: number;
  recentCrashes: LogEntry[];
  database: DbSummary;
  lastUpdate: UpdateEvent | null;
  flagsEnabled: string[];
  lastTests: TestRun[];
  dataDir: string;
};

export type BugCategory =
  | "estudos" | "editor" | "ia" | "biblioteca" | "calculos" | "dados" | "atualizacao" | "interface" | "outro";
export type BugSeverity = "critica" | "alta" | "media" | "baixa";
export type BugStatus = "aberto" | "investigando" | "corrigido" | "validado" | "descartado";

export type Bug = {
  id: string;
  title: string;
  description?: string | null;
  category: BugCategory;
  severity: BugSeverity;
  status: BugStatus;
  affectedVersion?: string | null;
  steps?: string | null;
  expected?: string | null;
  observed?: string | null;
  identifiedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type BugInput = Omit<Bug, "id" | "createdAt" | "updatedAt" | "identifiedAt"> & {
  id?: string;
  identifiedAt?: string;
};

export type BugDetail = {
  bug: Bug;
  attachments: { id: string; fileName: string; size: number; createdAt: string }[];
  logs: { logId: number; snapshot: string }[];
};

export type FlagChange = { id: number; key: string; enabled: boolean | null; action: string; ts: string };

export type DbOverview = {
  summary: DbSummary;
  tables: { name: string; rows: number }[];
  migrations: { version: number; appliedAt: string }[];
  journalMode: string;
  pageSize: number;
  pageCount: number;
  freelistCount: number;
};

export type DbCheck = {
  integrity: string[];
  foreignKeyViolations: string[];
  ok: boolean;
  checkedAt: string;
  durationMs: number;
};

export type TablePreview = { columns: string[]; rows: (string | null)[][]; total: number };
export type BackupFile = { fileName: string; sizeBytes: number; modifiedAt: string };

export type DataBatch = {
  id: string;
  volume: string;
  createdAt: string;
  counts: Record<string, number>;
  durationMs?: number | null;
};

export type RemoveOutcome = { removed: Record<string, number>; blockedBy: Record<string, number> };

export type MemorySnapshot = {
  supported: boolean;
  totalWorkingSetBytes: number;
  totalPrivateBytes: number;
  processes: { pid: number; name: string; workingSetBytes: number; privateBytes: number }[];
};

export type PerfSnapshot = {
  memory: MemorySnapshot;
  uptimeMs: number;
  startupMs: number | null;
  dbProbes: { label: string; ms: number; rows: number }[];
};

export type SuiteInfo = {
  id: string;
  label: string;
  kind: "external" | "internal";
  description: string;
  available: boolean;
  unavailableReason?: string | null;
};

export type ReadinessItem = {
  key: string;
  label: string;
  kind: "auto" | "manual";
  status: "ok" | "pendente" | "falhou";
  detail: string;
  note?: string | null;
  updatedAt?: string | null;
};

export type Readiness = {
  items: ReadinessItem[];
  ready: boolean;
  publishEnabled: boolean;
  publishDisabledReason: string;
};

export type UpdateManifest = {
  schema: number;
  channel: string;
  identifier: string;
  version: string;
  build: number;
  commit?: string | null;
  builtAt?: string | null;
  target: string;
  arch: string;
  installer: string;
  sha256: string;
  size: number;
  notes?: string | null;
};

export type UpdateCheck = {
  status: "available" | "up-to-date" | "no-builds" | "invalid" | "disabled";
  message: string;
  currentBuild: number | null;
  manifest: UpdateManifest | null;
  buildsDir: string;
};

export type LocalBuild = {
  build: number;
  version: string;
  commit?: string | null;
  builtAt?: string | null;
  notes?: string | null;
  location: string;
  isLatest: boolean;
};

export const devApi = {
  channelInfo: () => invoke<BuildInfo>("get_channel_info"),
  dashboard: () => invoke<DevDashboard>("dev_dashboard"),
  markReady: () => invoke<number>("dev_mark_ready"),

  logAppend: (entries: LogInput[]) => invoke<number>("dev_log_append", { entries }),
  logsQuery: (query: LogQuery) => invoke<LogEntry[]>("dev_logs_query", { query }),
  logsCategories: () => invoke<string[]>("dev_logs_categories"),
  logsClear: (confirm: string) => invoke<number>("dev_logs_clear", { confirm }),
  logsExport: (query: LogQuery, format: "md" | "json") => invoke<string>("dev_logs_export", { query, format }),

  bugList: () => invoke<Bug[]>("dev_bug_list"),
  bugGet: (id: string) => invoke<BugDetail>("dev_bug_get", { id }),
  bugSave: (input: BugInput) => invoke<Bug>("dev_bug_save", { input }),
  bugDelete: (id: string) => invoke<void>("dev_bug_delete", { id, confirm: true }),
  bugAttachFile: (bugId: string, sourcePath: string) =>
    invoke<BugDetail["attachments"][number]>("dev_bug_attach_file", { bugId, sourcePath }),
  bugAttachmentRemove: (id: string) => invoke<void>("dev_bug_attachment_remove", { id }),
  bugAttachmentsDir: (bugId: string) => invoke<string>("dev_bug_attachments_dir", { bugId }),
  bugLinkLogs: (bugId: string, logIds: number[]) => invoke<number>("dev_bug_link_logs", { bugId, logIds }),
  bugUnlinkLog: (bugId: string, logId: number) => invoke<void>("dev_bug_unlink_log", { bugId, logId }),

  flagsGet: () => invoke<Record<string, boolean>>("dev_flags_get"),
  flagSet: (key: string, enabled: boolean) => invoke<void>("dev_flag_set", { key, enabled }),
  flagsReset: () => invoke<number>("dev_flags_reset"),
  flagChanges: () => invoke<FlagChange[]>("dev_flag_changes"),

  dbOverview: () => invoke<DbOverview>("dev_db_overview"),
  dbCheck: () => invoke<DbCheck>("dev_db_check"),
  dbPreview: (table: string, limit = 50) => invoke<TablePreview>("dev_db_preview", { table, limit }),
  dbBackupCreate: () => invoke<BackupFile>("dev_db_backup_create"),
  dbBackupsList: () => invoke<[BackupFile[], string | null]>("dev_db_backups_list"),
  dbRestoreSchedule: (fileName: string, confirm: string) =>
    invoke<void>("dev_db_restore_schedule", { fileName, confirm }),
  dbRestoreCancel: () => invoke<boolean>("dev_db_restore_cancel"),

  testdataGenerate: (volume: "pequeno" | "medio" | "grande") => invoke<DataBatch>("dev_testdata_generate", { volume }),
  testdataBatches: () => invoke<DataBatch[]>("dev_testdata_batches"),
  testdataRemove: (batchId: string | null) =>
    invoke<RemoveOutcome>("dev_testdata_remove", { batchId, confirm: true }),

  perfSnapshot: (probeDb: boolean) => invoke<PerfSnapshot>("dev_perf_snapshot", { probeDb }),

  testSuites: () => invoke<SuiteInfo[]>("dev_test_suites"),
  testRun: (suite: string) => invoke<TestRun>("dev_test_run", { suite }),
  testRuns: (limit = 50) => invoke<TestRun[]>("dev_test_runs", { limit }),
  testRunGet: (id: string) => invoke<TestRun>("dev_test_run_get", { id }),

  readiness: () => invoke<Readiness>("dev_readiness"),
  readinessSet: (key: string, checked: boolean, note?: string) =>
    invoke<void>("dev_readiness_set", { key, checked, note: note ?? null }),

  updateCheck: () => invoke<UpdateCheck>("dev_update_check"),
  updateBuilds: () => invoke<LocalBuild[]>("dev_update_builds"),
  updateHistory: () => invoke<UpdateEvent[]>("dev_update_history"),
  updateInstall: (build: number, allowOlder: boolean) =>
    invoke<void>("dev_update_install", { build, allowOlder }),
};
