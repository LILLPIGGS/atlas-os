# Supabase — configuração do projeto para as contas do Atlas (0.6.0)

O Atlas funciona sem nada disto: sem configuração, abre no modo local e as telas de conta dizem que a conta
ainda não está disponível. Este roteiro liga as contas. Arquitetura: [`ACCOUNTS.md`](ACCOUNTS.md); segurança:
[`ACCOUNTS_SECURITY.md`](ACCOUNTS_SECURITY.md).

> **Nunca** coloque no Atlas, no repositório ou em mensagens a senha do banco, a chave `service_role` ou uma
> chave `sb_secret_…`. O Atlas só precisa da **URL do projeto** e da chave **publishable** (ou a antiga
> **anon**), que são públicas; o que protege os dados é o RLS. O Atlas recusa chaves administrativas.

## 1. Um projeto central (decisão de 2026-12-10)

Um único projeto Supabase no plano gratuito, administrado pelo dono do Atlas, atende todo mundo: cada pessoa cria a
sua conta Atlas nesse projeto e ninguém precisa conhecer o Supabase. O mesmo projeto serve ao Atlas Stable e ao
Atlas Test (as contas de teste ficam na mesma base; apague-as em Authentication › Users quando quiser).

| Canal | Como o Atlas recebe a configuração |
| --- | --- |
| Atlas Stable | Embutida na compilação pelo workflow Release (§7), a partir das variáveis do repositório |
| Atlas Test | Tela Configurações › Minha conta › Projeto Supabase (desenvolvimento), salva em `auth\supabase.json` na pasta do Atlas Test — ou embutida, se a build de teste for compilada com as mesmas variáveis |

Projetos gratuitos são pausados depois de cerca de uma semana sem uso; reative no painel (Restore project). Com o
projeto pausado, o Atlas mostra a conta como "sem conexão" e continua funcionando localmente.

## 2. Criar o projeto

1. No painel do Supabase (supabase.com → Dashboard), **New project**.
2. Nome (ex.: `atlas`), região próxima (ex.: South America — São Paulo) e uma senha forte para o banco.
   Guarde a senha num gerenciador de senhas; o Atlas não a usa.
3. Aguarde o projeto ficar pronto.

## 3. Aplicar a migração do banco

Arquivo versionado: `supabase/migrations/20261209120000_atlas_accounts.sql` (cria `public.profiles`, RLS, o
gatilho que cria o perfil no cadastro e a função `delete_my_account`). Pode ser executado mais de uma vez.
Declara todos os privilégios que usa, então funciona com as opções do projeto "conceder acesso automático a novas
tabelas" ligada ou desligada e "RLS automático" ligado ou desligado (validado no projeto central com a concessão
automática desligada e o RLS automático ligado).

**Pelo painel:** SQL Editor → New query → cole o conteúdo do arquivo → **Run**. Deve terminar sem erro.

**Pela CLI (opcional):** com a Supabase CLI instalada, na raiz do repositório: `supabase link --project-ref <ref>`
e `supabase db push`.

Conferência rápida (SQL Editor; uma consulta só, resultado esperado `true | 2 | true | false | false | true`):

```sql
select
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass)        as rls_ligado,
  (select count(*) from pg_policies where tablename = 'profiles')                        as politicas,
  has_schema_privilege('authenticated', 'public', 'usage')                               as auth_usa_schema,
  has_table_privilege('anon', 'public.profiles', 'select')                               as anon_le_perfis,
  has_function_privilege('anon', 'public.delete_my_account(text)', 'execute')            as anon_exclui_conta,
  has_function_privilege('authenticated', 'public.delete_my_account(text)', 'execute')   as auth_exclui_conta;
```

O painel também deve mostrar `profiles` com **RLS enabled** em Table Editor, e o Security Advisor não deve
apontar problemas nessa tabela.

## 4. Autenticação

Em **Authentication**:

1. **Sign In / Providers → Email:** habilitado; **Confirm email** ligado (padrão). Tamanho mínimo de senha: 8
   (o Atlas já exige 8 caracteres com letra e número).
2. **URL Configuration → Site URL:** é para onde o navegador vai depois de clicar no link do e-mail. O Atlas não
   precisa de site: a confirmação já acontece no clique. Na recuperação de senha, a pessoa copia o endereço da
   página aberta (mesmo que seja uma página de erro) e cola no Atlas. Deixe o valor padrão ou um endereço seu;
   **não** adicione curingas em Redirect URLs.
3. **Sessões:** mantenha a rotação de refresh token ligada (padrão). A validade padrão do access token (1 hora)
   serve; o Atlas renova sozinho antes de expirar.

## 5. E-mails (limites do plano gratuito)

Com o SMTP padrão do Supabase:
- só são enviados e-mails para **membros da equipe** do projeto (outros endereços recebem o erro que o Atlas
  mostra como "este e-mail não pode receber mensagens do projeto");
- o limite é de poucas mensagens por hora (o Atlas mostra "muitas tentativas" quando estoura);
- em projetos novos, os **modelos de e-mail não podem ser editados**.

Por isso o Atlas funciona com os modelos padrão: confirmação pelo link e recuperação colando o link (ou o
endereço para onde o link levou).

Para testar com outras pessoas, ou para produção: **Authentication → Emails → SMTP Settings**, configure um SMTP
próprio (ex.: o serviço de e-mail que você já usa). Com SMTP próprio, os modelos ficam editáveis e você pode,
opcionalmente, incluir o código numérico `{{ .Token }}` nos e-mails de confirmação e de recuperação: o Atlas
aceita o código (6 a 10 dígitos) no lugar do link.

## 6. Ligar o Atlas Test ao projeto

1. **Project Settings → API Keys:** copie a **publishable key** (`sb_publishable_…`) — ou, na aba de chaves antigas,
   a **anon key**. A **Project URL** é `https://<ref>.supabase.co` (o `<ref>` aparece na barra de endereço do painel,
   depois de `/project/`). Atenção: Project Settings › Data API mostra a "API URL" com `/rest/v1/` no fim; o Atlas
   quer só o endereço base, sem esse final (ATL-069).
2. No Atlas Test: **Configurações → Minha conta → Projeto Supabase (desenvolvimento)**, cole a URL e a chave,
   **Salvar**. A configuração fica em `%APPDATA%\com.atlas.pls.test\auth\supabase.json` (só a URL e a chave
   pública). Para trocar de projeto, saia da conta antes.
3. O Atlas Test mostra a tela de boas-vindas (entrar, criar conta ou continuar localmente) uma única vez.
4. Siga o roteiro manual em `TESTING.md` §4e.

## 7. Atlas Stable — configuração embutida no workflow Release

O Atlas Stable não lê configuração de arquivo: a URL e a chave pública são embutidas na compilação pelas
variáveis de ambiente `ATLAS_SUPABASE_URL` e `ATLAS_SUPABASE_PUBLISHABLE_KEY` (ou `ATLAS_SUPABASE_ANON_KEY`),
lidas por `src-tauri/src/account/config.rs` (`build.rs` recompila quando elas mudam).

**0.6.0 RC (2026-12-12): as contas só entram na build oficial por decisão explícita.** O workflow
`.github/workflows/release.yml` lê as **variáveis do repositório** (GitHub › Settings › Secrets and variables ›
Actions › aba **Variables**, não Secrets):

| Nome | Valor |
| --- | --- |
| `ATLAS_ACCOUNTS_ENABLED` | `true` para embutir o Supabase; qualquer outro valor (ou ausente) = build **sem contas** |
| `ATLAS_SUPABASE_URL` | `https://<ref>.supabase.co` (sem barra nem `/rest/v1`) |
| `ATLAS_SUPABASE_PUBLISHABLE_KEY` | a chave `sb_publishable_…` |

O passo "Check Supabase policy": com `ATLAS_ACCOUNTS_ENABLED=true`, exige URL e chave e recusa chave secreta
(`sb_secret_…`/`service_role`); sem ela, falha se alguma variável `ATLAS_SUPABASE_*` chegar à compilação. Só ligue
depois do roteiro `TESTING.md` §4e no projeto real — em especial a exclusão de conta (ATL-067) e o envio de e-mail
para quem não é da equipe (ATL-068, SMTP próprio).

Antes de abrir para outras pessoas: SMTP próprio (§5); com o SMTP padrão só membros da equipe recebem e-mail.

## 8. Supabase local (opcional, para desenvolvedores)

Com Docker e a Supabase CLI: `supabase start` na raiz do repositório aplica as migrações de
`supabase/migrations`. O Atlas Test aceita `http://127.0.0.1:54321` (só `http` em endereço local). Os e-mails
ficam na caixa de teste local que o `supabase start` informa.

## 9. O que já foi testado sem projeto real

- `supabase/tests/atlas_accounts.pglite.test.ts` executa a migração num Postgres real (PGlite) com uma
  imitação mínima do esquema `auth`: RLS, privilégios, gatilho de perfil, idempotência e `delete_my_account`.
- `src-tauri/src/account/flow_tests.rs` exercita todos os fluxos contra um servidor HTTP simulado que imita as
  respostas do Supabase Auth e do PostgREST.

Nada disso substitui o roteiro manual com um projeto real (`TESTING.md` §4e).
