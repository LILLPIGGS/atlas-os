#!/usr/bin/env node
/**
 * Atlas 0.5.3 — garante que a build OFICIAL (Atlas Stable) não carrega nada do Developer Center.
 *
 * Uso: `npm run build` e depois `npm run check:stable-bundle` (ou `node scripts/check-stable-bundle.mjs [pasta]`).
 * Falha (código 1) se algum arquivo JS/HTML/CSS de `dist/` contiver marcadores exclusivos do
 * canal Test (uma build feita no modo `atlas-test` sempre os contém).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const dist = process.argv[2] ?? "dist";

/** Textos que só existem no código do canal Test. */
const MARKERS = [
  "Developer Center",
  "dev_dashboard",
  "dev_update_install",
  "dev_testdata_generate",
  "dev_db_restore_schedule",
  "dev_test_run",
  "dev_flags_get",
  "atlas.test.flags",
  "Atlas Test",
  "atlas-mark-test",
  "Developer Edition",
  "DevCenterLayout",
  "LocalUpdatesPanel",
];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

let files;
try {
  files = walk(dist).filter((f) => /\.(js|mjs|html|css)$/i.test(f));
} catch {
  console.error(`check-stable-bundle: pasta "${dist}" não encontrada. Rode "npm run build" antes.`);
  process.exit(2);
}
if (files.length === 0) {
  console.error(`check-stable-bundle: nenhum arquivo JS/HTML em "${dist}".`);
  process.exit(2);
}

const hits = [];
for (const f of files) {
  const text = readFileSync(f, "utf8");
  for (const m of MARKERS) {
    if (text.includes(m)) hits.push(`${relative(dist, f)}: contém "${m}"`);
  }
}

if (hits.length) {
  console.error("check-stable-bundle: FALHOU — a build oficial contém código do canal Test:");
  for (const h of hits) console.error(`  - ${h}`);
  process.exit(1);
}
console.log(`check-stable-bundle: OK — ${files.length} arquivo(s) verificados, nenhum vestígio do Developer Center.`);
