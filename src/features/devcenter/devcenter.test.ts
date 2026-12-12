/**
 * Atlas 0.5.3 — Developer Edition: regras que protegem o Atlas Stable e o conteúdo do usuário.
 * O Vitest roda no modo "test", que o vite.config.ts trata como canal STABLE.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ATLAS_CHANNEL, buildLabel, IS_TEST_CHANNEL } from "@/lib/channel";
import { ipcInFlight, onIpc, timedInvoke, type IpcEvent } from "@/lib/ipcTelemetry";
import { sanitize, MAX_MESSAGE_CHARS } from "./sanitize";
import { applyOverrides, FLAG_CATALOG, isFlagEnabled } from "./flags";
import { bugToMarkdown } from "./bugReport";
import { aggregate, mergeSnapshot } from "./pages/PerformancePage";
import { watchNavigation } from "./telemetry";
import type { BugDetail, PerfSnapshot } from "./devApi";

describe("canal de compilação", () => {
  it("testes e build padrão são o canal Stable", () => {
    expect(ATLAS_CHANNEL).toBe("stable");
    expect(IS_TEST_CHANNEL).toBe(false);
  });

  it("rótulo da build sem número/commit", () => {
    expect(buildLabel({ number: null, commit: null })).toBe("build não informada");
    expect(buildLabel({ number: 7, commit: "abc1234" })).toBe("build 7 · abc1234");
  });
});

describe("feature flags fora do canal Test", () => {
  it("nenhuma flag fica ativa no Stable, nem as ligadas por padrão", () => {
    expect(FLAG_CATALOG.some((f) => f.defaultOn)).toBe(true);
    for (const f of FLAG_CATALOG) expect(isFlagEnabled(f.key)).toBe(false);
  });

  it("overrides são ignorados no Stable", () => {
    applyOverrides(Object.fromEntries(FLAG_CATALOG.map((f) => [f.key, true])));
    for (const f of FLAG_CATALOG) expect(isFlagEnabled(f.key)).toBe(false);
    expect(localStorage.getItem("atlas.test.flags.v1")).toBeNull();
  });
});

describe("sanitização de logs e relatórios", () => {
  it("remove chaves, tokens, e-mails e caminho do usuário", () => {
    const raw = [
      "OPENAI sk-proj-abcdefghijklmnopqrstuvwxyz0123456789",
      "token ghp_abcdefghijklmnopqrstuvwxyz0123456789AB",
      "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.signature",
      "api_key=supersecretvalue123",
      "contato fulano@example.com",
      "C:\\Users\\Maria Silva\\Documents\\prova.pdf",
    ].join("\n");
    const out = sanitize(raw);
    expect(out).not.toContain("sk-proj-abcdefghijklmnopqrstuvwxyz");
    expect(out).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz");
    expect(out).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(out).not.toContain("supersecretvalue123");
    expect(out).not.toContain("fulano@example.com");
    expect(out).not.toContain("Maria Silva");
    expect(out).toContain("%USERPROFILE%");
  });

  it("remove chave privada PEM inteira", () => {
    const pem = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----";
    expect(sanitize(`antes ${pem} depois`)).not.toContain("MIIEvQIBADANBgkqhkiG9w0BAQEFAASC");
  });

  it("limita o tamanho da mensagem", () => {
    expect(sanitize("x ".repeat(5000)).length).toBeLessThanOrEqual(MAX_MESSAGE_CHARS + 40);
  });
});

describe("exportação de bug em Markdown", () => {
  it("inclui campos, logs e anexos, sanitizados", () => {
    const detail: BugDetail = {
      bug: {
        id: "bug-1",
        title: "Editor perde marca de dúvida",
        description: "Ao reabrir, a marca some. Contato: dev@example.com",
        category: "editor",
        severity: "alta",
        status: "aberto",
        affectedVersion: "0.5.3 build 2",
        steps: "1. Abrir\n2. Marcar\n3. Reabrir",
        expected: "Marca preservada",
        observed: "Marca removida",
        identifiedAt: "2026-12-04",
        createdAt: "2026-12-04T10:00:00Z",
        updatedAt: "2026-12-04T10:00:00Z",
      },
      attachments: [{ id: "a1", fileName: "tela.png", size: 2048, createdAt: "2026-12-04T10:00:00Z" }],
      logs: [{ logId: 3, snapshot: "ERROR editor: token sk-abcdefghijklmnopqrstuvwxyz123456" }],
    };
    const md = bugToMarkdown(detail, {
      channel: "test",
      identifier: "com.atlas.pls.test",
      version: "0.5.9",
      buildNumber: 2,
      commit: "abc1234",
      builtAt: null,
      devCenter: true,
    });
    expect(md).toContain("# Bug: Editor perde marca de dúvida");
    expect(md).toContain("| Gravidade |");
    expect(md).toContain("Passos para reproduzir");
    expect(md).toContain("tela.png");
    expect(md).toContain("build 2");
    expect(md).not.toContain("dev@example.com");
    expect(md).not.toContain("sk-abcdefghijklmnopqrstuvwxyz");
  });
});

describe("telemetria IPC", () => {
  let off: (() => void) | null = null;
  afterEach(() => {
    off?.();
    off = null;
  });

  it("sem ouvintes, a chamada passa direto e nada fica em andamento", async () => {
    await expect(timedInvoke("x", async () => 42)).resolves.toBe(42);
    expect(ipcInFlight()).toHaveLength(0);
  });

  it("com ouvinte, registra nome, sucesso e falha — sem argumentos nem resultado", async () => {
    const seen: IpcEvent[] = [];
    off = onIpc((e) => seen.push(e));
    await timedInvoke("list_subjects", async () => ({ secreto: "conteúdo" }));
    await expect(timedInvoke("broken", async () => Promise.reject(new Error("falhou")))).rejects.toThrow("falhou");
    expect(seen.map((e) => [e.cmd, e.ok])).toEqual([
      ["list_subjects", true],
      ["broken", false],
    ]);
    expect(JSON.stringify(seen)).not.toContain("conteúdo");
    expect(ipcInFlight()).toHaveLength(0);
  });

  it("ouvinte com erro não quebra a chamada real", async () => {
    off = onIpc(() => {
      throw new Error("bug na telemetria");
    });
    await expect(timedInvoke("ok", async () => "r")).resolves.toBe("r");
  });

  it("agregação por comando (média, p95, falhas)", () => {
    const ev = (cmd: string, ms: number, ok = true): IpcEvent => ({ cmd, ms, ok, startedAt: 0 });
    const out = aggregate([ev("a", 10), ev("a", 30), ev("b", 500, false)]);
    expect(out[0]).toMatchObject({ cmd: "b", count: 1, errors: 1, p95: 500 });
    expect(out[1]).toMatchObject({ cmd: "a", count: 2, errors: 0, avg: 20, max: 30 });
  });
});

describe("isolamento do Developer Center no código-fonte", () => {
  const SRC = join(process.cwd(), "src");
  const DEV = join(SRC, "features", "devcenter");

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
  }

  it("fora de features/devcenter, só há import dinâmico protegido pelo canal Test", () => {
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      if (f.startsWith(DEV + sep)) continue;
      const text = readFileSync(f, "utf8");
      if (/^\s*import[^;]*from\s+["']@\/features\/devcenter/m.test(text)) {
        offenders.push(`${relative(SRC, f)}: import estático`);
      }
      if (text.includes('import("@/features/devcenter') && !text.includes('__ATLAS_CHANNEL__ === "test"')) {
        offenders.push(`${relative(SRC, f)}: import dinâmico sem verificar o canal`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("Performance Monitor — regressões da validação da build 1", () => {
  it("troca de tela por pushState/replaceState (HashRouter) é medida", () => {
    history.replaceState(null, "", "#/");
    const seen: string[] = [];
    const stop = watchNavigation((r) => seen.push(r));
    try {
      history.pushState(null, "", "#/dev/console");
      history.replaceState(null, "", "#/dev/console"); // mesma tela: não conta de novo
      history.pushState(null, "", "#/study/123e4567-e89b-12d3-a456-426614174000");
    } finally {
      stop();
    }
    expect(seen).toEqual(["/dev/console", "/study/:id"]);
  });

  it("atualização automática sem sondar o banco mantém a última latência medida", () => {
    const snap = (probes: PerfSnapshot["dbProbes"]): PerfSnapshot => ({
      memory: { supported: false, totalWorkingSetBytes: 0, totalPrivateBytes: 0, processes: [] },
      uptimeMs: 1,
      startupMs: 1,
      dbProbes: probes,
    });
    const measured = snap([{ label: "contar conteúdos", ms: 1.5, rows: 18 }]);
    expect(mergeSnapshot(measured, snap([]), false).dbProbes).toEqual(measured.dbProbes);
    expect(mergeSnapshot(measured, snap([{ label: "x", ms: 2, rows: 1 }]), true).dbProbes[0].label).toBe("x");
    expect(mergeSnapshot(null, snap([]), false).dbProbes).toEqual([]);
  });
});

describe("CDX-003 — telemetria sem dados pessoais na rota", () => {
  it("descarta a query (e-mail, links colados) e mantém só o caminho", async () => {
    const { routeOf } = await import("./telemetry");
    expect(routeOf("#/conta/confirmar?email=ana%40exemplo.com&novo=1")).toBe("/conta/confirmar");
    expect(routeOf("#/conta/redefinir?email=x%40y.com#access_token=abc")).toBe("/conta/redefinir");
    expect(routeOf("#/study/11111111-1111-4111-8111-111111111111")).toBe("/study/:id");
    expect(routeOf("")).toBe("/");
  });
});
