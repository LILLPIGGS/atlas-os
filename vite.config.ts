import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const host = process.env.TAURI_DEV_HOST;

/**
 * Cópias do repositório criadas por agentes (git worktrees) dentro desta pasta.
 * Elas têm o próprio `src/` e os próprios testes; se fossem incluídas, o Vitest da
 * pasta principal executaria testes de OUTRA versão do código (com outro node_modules).
 * Cursor e Codex criam worktrees fora do repositório por padrão; as entradas
 * `.cursor`/`.codex` são defensivas, caso alguém as crie aqui dentro.
 */
const AGENT_WORKTREE_DIRS = ["**/.claude/**", "**/.cursor/**", "**/.codex/**", "**/.worktrees/**"];

/**
 * Node ≥ 25 expõe um `localStorage` global próprio (Web Storage do Node) que se sobrepõe ao
 * do jsdom e quebra os testes que usam armazenamento (ATL-020). O CI usa Node 22, onde o
 * recurso vem desligado. Desligamos apenas nos workers de teste e apenas no Node ≥ 25.
 */
const NODE_MAJOR = Number(process.versions.node.split(".")[0]);
const TEST_WORKER_EXEC_ARGV = NODE_MAJOR >= 25 ? ["--no-experimental-webstorage"] : [];

/**
 * 0.5.3 — canais de compilação. `vite build --mode atlas-test` gera a interface do Atlas Test
 * (Developer Center incluído); qualquer outro modo — inclusive o do Vitest ("test") — gera a do
 * Atlas Stable, em que o Developer Center é eliminado do pacote por código morto.
 * A identificação da build vem do script `scripts/build-test-channel.ps1`.
 */
const TEST_CHANNEL_MODE = "atlas-test";

function buildDefines(mode: string) {
  const channel = mode === TEST_CHANNEL_MODE ? "test" : "stable";
  const num = Number(process.env.ATLAS_BUILD_NUMBER);
  return {
    __ATLAS_CHANNEL__: JSON.stringify(channel),
    __ATLAS_BUILD__: JSON.stringify({
      number: Number.isFinite(num) && num > 0 ? num : null,
      commit: process.env.ATLAS_BUILD_COMMIT || null,
      builtAt: process.env.ATLAS_BUILD_TIME || null,
    }),
  };
}

export default defineConfig(({ mode }) => ({
  define: buildDefines(mode),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  clearScreen: false,
  server: {
    port: 3847,
    strictPort: true,
    host: host || true,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 3848,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", ...AGENT_WORKTREE_DIRS],
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // Mantém as exclusões padrão do Vitest e acrescenta apenas os diretórios de worktrees.
    exclude: [...configDefaults.exclude, ...AGENT_WORKTREE_DIRS],
    poolOptions: {
      forks: { execArgv: TEST_WORKER_EXEC_ARGV },
      threads: { execArgv: TEST_WORKER_EXEC_ARGV },
    },
  },
}));
