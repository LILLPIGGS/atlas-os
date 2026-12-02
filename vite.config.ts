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

export default defineConfig({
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
});
