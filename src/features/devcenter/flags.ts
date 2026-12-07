/**
 * Feature Flags do Atlas Test (0.5.3).
 *
 * O catálogo abaixo é a lista oficial de recursos experimentais. Os valores escolhidos ficam
 * no devcenter.db (Rust) e numa cópia local para leitura na partida (flags que exigem
 * reinício). Na build oficial `isFlagEnabled` devolve sempre o PADRÃO DO STABLE (`false`
 * para tudo): nenhuma flag pode ligar um recurso experimental no Atlas Stable.
 */
import { IS_TEST_CHANNEL } from "@/lib/channel";

export type FlagStage = "experimental" | "em desenvolvimento" | "estável no Test";

export type FlagDef = {
  key: string;
  label: string;
  description: string;
  stage: FlagStage;
  defaultOn: boolean;
  requiresRestart: boolean;
};

export const FLAG_CATALOG: FlagDef[] = [
  {
    key: "ui.build-badge",
    label: "Selo da build na barra superior",
    description: "Mostra canal, build e commit no topo da janela do Atlas Test.",
    stage: "estável no Test",
    defaultOn: true,
    requiresRestart: false,
  },
  {
    key: "dev.perf-hud",
    label: "Painel flutuante de desempenho",
    description: "Mostra memória, chamadas IPC em andamento e a última tela medida em um canto da janela.",
    stage: "experimental",
    defaultOn: false,
    requiresRestart: false,
  },
  {
    key: "dev.verbose-ipc",
    label: "Registrar todas as chamadas IPC",
    description: "Grava no Debug Console cada comando chamado (nome e duração, nunca os argumentos).",
    stage: "experimental",
    defaultOn: false,
    requiresRestart: false,
  },
  {
    key: "dev.strict-slow-ipc",
    label: "Alerta de lentidão rigoroso",
    description: "Marca como WARNING chamadas acima de 300 ms (padrão: 1000 ms).",
    stage: "em desenvolvimento",
    defaultOn: false,
    requiresRestart: false,
  },
  {
    key: "dev.capture-console-info",
    label: "Capturar console.log/info",
    description: "Além de avisos e erros, envia console.log e console.info para o Debug Console.",
    stage: "em desenvolvimento",
    defaultOn: false,
    requiresRestart: true,
  },
];

const CACHE_KEY = "atlas.test.flags.v1";
let overrides: Record<string, boolean> = readCache();
const listeners = new Set<() => void>();

function readCache(): Record<string, boolean> {
  if (!IS_TEST_CHANNEL) return {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function flagDef(key: string): FlagDef | undefined {
  return FLAG_CATALOG.find((f) => f.key === key);
}

/** Valor efetivo. Fora do canal Test: sempre falso (nenhum recurso experimental). */
export function isFlagEnabled(key: string): boolean {
  if (!IS_TEST_CHANNEL) return false;
  const def = flagDef(key);
  if (!def) return false;
  return overrides[key] ?? def.defaultOn;
}

/** Atualiza o estado em memória e a cópia local (chamado após gravar no Rust). */
export function applyOverrides(next: Record<string, boolean>): void {
  if (!IS_TEST_CHANNEL) return;
  overrides = { ...next };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(overrides));
  } catch {
    // sem armazenamento local: vale só a memória
  }
  for (const l of listeners) l();
}

export function subscribeFlags(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Valor efetivo na partida (antes de sincronizar com o Rust) — para flags com reinício. */
export function startupValue(key: string): boolean {
  return isFlagEnabled(key);
}
