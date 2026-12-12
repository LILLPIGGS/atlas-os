/**
 * 0.5.2.6 — a versão mostrada na interface tem de bater com a versão real do executável.
 * Causa do problema relatado: o comando Rust `get_app_version` devolvia o texto fixo "0.5.2.2".
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_SEMVER, APP_VERSION } from "./appVersion";
import { SEMVER_TO_PUBLIC, toPublicVersion } from "./versionLabel";
import { RELEASES } from "@/features/whats-new/WhatsNewPage";
import { RELEASE_NOTES } from "@/ai/iatlas/systemKnowledge/releases";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("versão do Atlas — fonte única", () => {
  it("package.json, tauri.conf.json, Cargo.toml e appVersion.ts concordam", () => {
    const pkg = JSON.parse(read("package.json")) as { version: string };
    const conf = JSON.parse(read("src-tauri/tauri.conf.json")) as { version: string };
    const cargo = read("src-tauri/Cargo.toml").match(/^version\s*=\s*"([^"]+)"/m)?.[1];
    expect(pkg.version).toBe(APP_VERSION);
    expect(conf.version).toBe(APP_SEMVER);
    expect(cargo).toBe(APP_SEMVER);
  });

  it("o semver do executável é convertido para o rótulo público atual", () => {
    expect(SEMVER_TO_PUBLIC[APP_SEMVER]).toBe(APP_VERSION);
    expect(toPublicVersion(APP_SEMVER)).toBe(APP_VERSION);
    expect(toPublicVersion("0.5.8")).toBe("0.5.2.5");
    expect(toPublicVersion("0.5.11")).toBe("0.5.4.1");
    expect(toPublicVersion("0.5.12")).toBe("0.5.5");
    expect(toPublicVersion("0.6.0")).toBe("0.6.0");
  });

  it("o comando Rust lê a versão do pacote, não um texto fixo", () => {
    const stats = read("src-tauri/src/commands/stats.rs");
    const fn = stats.slice(stats.indexOf("pub fn get_app_version"), stats.indexOf("pub fn get_app_version") + 200);
    expect(fn).toContain("package_info().version");
    expect(fn).not.toMatch(/"\d+\.\d+\.\d+(\.\d+)?"/);
  });

  it("a interface não tem versões fixas onde mostra a versão instalada", () => {
    for (const file of ["src/components/layout/Sidebar.tsx", "src/features/ai-hub/AiHubPage.tsx", "src/ai/orchestrator.ts"]) {
      expect(read(file)).not.toMatch(/0\.5\.2\.\d/);
    }
  });

  it("usa as notas do manifesto quando o instalador é de uma versão desconhecida", () => {
    expect(toPublicVersion("0.6.1", "Atlas 0.6.1")).toBe("0.6.1");
    expect(toPublicVersion("0.6.9", "Atlas 0.5.5")).toBe("0.5.5");
    expect(toPublicVersion("9.9.9")).toBe("9.9.9");
  });

  it("as notas de versão começam pela versão atual (O que há de novo e IATLAS)", () => {
    expect(RELEASES[0].version).toBe(APP_VERSION);
    expect(RELEASE_NOTES[0].version).toBe(APP_VERSION);
  });
});
