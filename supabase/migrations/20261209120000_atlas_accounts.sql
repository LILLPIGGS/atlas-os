-- Atlas 0.6.0 — Account & Authentication (Supabase, plano gratuito).
--
-- Cria o mínimo necessário no servidor:
--   * public.profiles: uma linha por conta (só o nome exibido); RLS: cada usuário lê e altera apenas a própria;
--   * gatilho que cria o perfil no cadastro (nome vindo de raw_user_meta_data.display_name);
--   * public.delete_my_account(confirmation): exclusão autorizada no servidor, exige login com senha
--     nos últimos 10 minutos (claim `amr` do JWT) e a palavra EXCLUIR.
--
-- Conteúdo acadêmico NÃO vai para o servidor nesta versão (local-first; sincronização é a 0.6.1).
-- Aplicar: Supabase › SQL Editor (colar e executar) ou `supabase db push`. Idempotente.
--
-- Não depende das opções do projeto: todos os privilégios são declarados aqui. Funciona com a concessão
-- automática de acesso a novas tabelas ligada ou desligada, e com o RLS automático ligado ou desligado.
-- O que o Atlas usa pela Data API (papel authenticated): ler e alterar o nome em public.profiles e
-- chamar rpc/delete_my_account. O papel anon não recebe nada: cadastro e login passam pelo Auth.

-- ---------------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Atlas: perfil público mínimo de cada conta (RLS por usuário).';

alter table public.profiles enable row level security;

-- Privilégios explícitos: valem com ou sem a concessão automática do Supabase no schema public.
grant usage on schema public to authenticated;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Sem política de INSERT/DELETE: o perfil nasce pelo gatilho e morre com a conta (cascade).

create or replace function public.atlas_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.atlas_touch_updated_at() from public, anon, authenticated;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.atlas_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Perfil criado no cadastro
-- ---------------------------------------------------------------------------
create or replace function public.atlas_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), ''), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.atlas_handle_new_user() from public, anon, authenticated;

drop trigger if exists atlas_on_auth_user_created on auth.users;
create trigger atlas_on_auth_user_created
  after insert on auth.users
  for each row execute function public.atlas_handle_new_user();

-- Contas criadas antes desta migração também ganham perfil.
insert into public.profiles (id, display_name)
select u.id, left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''), ''), 80)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Exclusão da conta (autorizada no servidor)
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account(confirmation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  recent_password boolean;
begin
  if uid is null then
    raise exception 'não autenticado' using errcode = '28000';
  end if;
  if confirmation is distinct from 'EXCLUIR' then
    raise exception 'confirmação inválida' using errcode = '22023';
  end if;
  -- Reautenticação: o token precisa vir de um login com senha feito há no máximo 10 minutos.
  -- Um token apenas renovado (refresh) mantém o horário do login original e é recusado.
  select exists (
    select 1
    from jsonb_array_elements(
      case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
    ) as a
    where a ->> 'method' = 'password'
      and (a ->> 'timestamp') ~ '^[0-9]+$'
      and (a ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - 600
  ) into recent_password;
  if not recent_password then
    raise exception 'reautenticação necessária' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

-- Atualiza o cache de esquema da Data API (PostgREST) para que a tabela e a função apareçam na hora.
notify pgrst, 'reload schema';
