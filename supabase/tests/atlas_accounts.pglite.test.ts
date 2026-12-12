// @vitest-environment node
/**
 * Atlas 0.6.0 — a migração SQL do Supabase executada num **Postgres real** (PGlite, Postgres 17
 * compilado para WebAssembly), com uma **imitação mínima** do esquema `auth` do Supabase
 * (`auth.users`, `auth.uid()`, `auth.jwt()` lendo `request.jwt.claims`, papéis anon/authenticated
 * e os privilégios padrão do schema public).
 *
 * O que isto prova: a migração roda, é idempotente e as políticas RLS/privilégios se comportam como
 * esperado no motor do Postgres. O que NÃO prova: o comportamento do Auth/PostgREST hospedados no
 * Supabase (isso exige o projeto real — `docs/SUPABASE_SETUP.md` §6).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(resolve(__dirname, "../migrations/20261209120000_atlas_accounts.sql"), "utf8");

const SUPABASE_LIKE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text not null,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  grant execute on function auth.jwt(), auth.uid() to anon, authenticated;
  -- Como no Supabase: tudo no schema public é concedido a anon/authenticated por padrão.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

let db: PGlite;
let A: string;
let B: string;

const now = () => Math.floor(Date.now() / 1000);

async function as<T>(role: "anon" | "authenticated", claims: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', '', false)");
  }
}

const user = (id: string, amrAgo?: number) => ({
  sub: id,
  role: "authenticated",
  amr: amrAgo == null ? [] : [{ method: "password", timestamp: now() - amrAgo }],
});

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    return (e as { code?: string; message?: string }).code ?? (e as Error).message;
  }
}

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(SUPABASE_LIKE);
  // Conta criada antes da migração: ganha perfil pelo preenchimento retroativo.
  await db.query("insert into auth.users (email, raw_user_meta_data) values ('antiga@x.com', '{\"display_name\":\"Antiga\"}')");
  await db.exec(MIGRATION);
  await db.exec(MIGRATION); // idempotente
  A = (await db.query<{ id: string }>("insert into auth.users (email, raw_user_meta_data) values ('a@x.com', '{\"display_name\":\"  Ana  \"}') returning id")).rows[0].id;
  B = (await db.query<{ id: string }>("insert into auth.users (email, raw_user_meta_data) values ('b@x.com', '{}') returning id")).rows[0].id;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("migração Supabase (Postgres real via PGlite, auth simulado)", () => {
  it("cria o perfil no cadastro e para contas antigas", async () => {
    const rows = (await db.query<{ display_name: string; email: string }>(
      "select p.display_name, u.email from public.profiles p join auth.users u on u.id = p.id order by u.email",
    )).rows;
    expect(rows).toEqual([
      { display_name: "Ana", email: "a@x.com" },
      { display_name: "Antiga", email: "antiga@x.com" },
      { display_name: "", email: "b@x.com" },
    ]);
  });

  it("RLS: cada usuário só enxerga o próprio perfil", async () => {
    const seen = await as("authenticated", user(A), () => db.query<{ id: string }>("select id from public.profiles"));
    expect(seen.rows.map((r) => r.id)).toEqual([A]);
    const other = await as("authenticated", user(A), () => db.query("select * from public.profiles where id = $1", [B]));
    expect(other.rows).toHaveLength(0);
  });

  it("RLS: não altera o perfil de outra pessoa; altera só o próprio nome", async () => {
    const r = await as("authenticated", user(A), () => db.query("update public.profiles set display_name = 'invasor' where id = $1", [B]));
    expect(r.affectedRows).toBe(0);
    const ok = await as("authenticated", user(A), () => db.query("update public.profiles set display_name = 'Ana Lima' where id = $1", [A]));
    expect(ok.affectedRows).toBe(1);
    const names = (await db.query<{ id: string; display_name: string }>("select id, display_name from public.profiles where id in ($1, $2)", [A, B])).rows;
    expect(names.find((n) => n.id === B)?.display_name).toBe("");
    expect(names.find((n) => n.id === A)?.display_name).toBe("Ana Lima");
    // Trocar o próprio id para assumir outra linha: sem privilégio na coluna.
    expect(await errorOf(as("authenticated", user(A), () => db.query("update public.profiles set id = $1 where id = $2", [B, A])))).toBe("42501");
    // Nome acima do limite.
    expect(await errorOf(as("authenticated", user(A), () => db.query("update public.profiles set display_name = $1 where id = $2", ["x".repeat(81), A])))).toBe("23514");
  });

  it("sem inserir nem apagar perfis pelo cliente; anon não lê nada", async () => {
    expect(await errorOf(as("authenticated", user(A), () => db.query("insert into public.profiles (id) values (gen_random_uuid())")))).toBe("42501");
    expect(await errorOf(as("authenticated", user(A), () => db.query("delete from public.profiles where id = $1", [A])))).toBe("42501");
    expect(await errorOf(as("anon", {}, () => db.query("select * from public.profiles")))).toBe("42501");
    // Usuário autenticado sem `sub` (token estranho) não vê linha nenhuma.
    const none = await as("authenticated", { role: "authenticated" }, () => db.query("select * from public.profiles"));
    expect(none.rows).toHaveLength(0);
  });

  it("o gatilho de cadastro não pode ser chamado pelo cliente", async () => {
    expect(await errorOf(as("authenticated", user(A), () => db.query("select public.atlas_handle_new_user()")))).not.toBe("");
  });

  it("exclusão: anon não executa; exige EXCLUIR e login com senha recente", async () => {
    expect(await errorOf(as("anon", {}, () => db.query("select public.delete_my_account('EXCLUIR')")))).toBe("42501");
    expect(await errorOf(as("authenticated", user(A, 5), () => db.query("select public.delete_my_account('excluir')")))).toBe("22023");
    // Token só renovado: o login com senha foi há 2 horas.
    expect(await errorOf(as("authenticated", user(A, 7200), () => db.query("select public.delete_my_account('EXCLUIR')")))).toBe("42501");
    expect(await errorOf(as("authenticated", user(A), () => db.query("select public.delete_my_account('EXCLUIR')")))).toBe("42501");
    expect((await db.query("select 1 from auth.users where id = $1", [A])).rows).toHaveLength(1);
  });

  it("exclusão com reautenticação apaga só a própria conta (e o perfil em cascata)", async () => {
    await as("authenticated", user(A, 30), () => db.query("select public.delete_my_account('EXCLUIR')"));
    expect((await db.query("select 1 from auth.users where id = $1", [A])).rows).toHaveLength(0);
    expect((await db.query("select 1 from public.profiles where id = $1", [A])).rows).toHaveLength(0);
    expect((await db.query("select 1 from auth.users where id = $1", [B])).rows).toHaveLength(1);
    expect((await db.query("select 1 from public.profiles where id = $1", [B])).rows).toHaveLength(1);
  });
});
