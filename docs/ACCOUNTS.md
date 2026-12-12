# Contas do Atlas — arquitetura (0.6.0 Account & Authentication)

Este documento descreve como a conta Atlas funciona por dentro. Segurança e limites conhecidos ficam em
[`ACCOUNTS_SECURITY.md`](ACCOUNTS_SECURITY.md). O passo a passo do projeto Supabase fica em
[`SUPABASE_SETUP.md`](SUPABASE_SETUP.md).

## 1. Princípios

- **Conta opcional e local-first.** O Atlas abre e funciona sem conta, sem internet e sem Supabase configurado.
  A conta só identifica a pessoa e separa os dados dela neste computador. **Não há sincronização na 0.6.0.**
- **Ninguém perde dados com a atualização.** Os dados de quem já usa o Atlas passam a ser o **modo local**, na
  mesma pasta de sempre. Nada é movido, copiado ou associado a uma conta sem confirmação explícita.
- **Credenciais fora do JavaScript.** Toda a conversa com o Supabase Auth acontece no Rust (`reqwest` + rustls).
  A interface recebe só o estado (`AccountStatus`); tokens nunca chegam ao WebView. A CSP não mudou: o WebView
  não fala com o Supabase.
- **Sem senha guardada.** A senha só atravessa o comando de login/cadastro. O que fica guardado é o *refresh
  token*, no Gerenciador de Credenciais do Windows.
- **Sem o `supabase-js`.** As poucas chamadas necessárias (GoTrue e PostgREST) estão em
  `src-tauri/src/account/client.rs`; nenhuma dependência nova de produção.

## 2. Módulos

| Arquivo | Papel |
| --- | --- |
| `src-tauri/src/account/config.rs` | Resolve a configuração pública do Supabase (URL + chave anon/publishable). Recusa chaves administrativas. |
| `src-tauri/src/account/client.rs` | Cliente HTTP do Auth e do PostgREST; interpreta links colados de e-mail. |
| `src-tauri/src/account/error.rs` | Traduz respostas do servidor em erros com código estável (`invalid_credentials`, `offline`…) e mensagem em português. |
| `src-tauri/src/account/session.rs` | Cofre da sessão (`SessionVault`): refresh token no Gerenciador de Credenciais. |
| `src-tauri/src/account/profiles.rs` | Perfis locais, registro `profiles/registry.json`, pasta ativa e serviço de chaves de IA por perfil. |
| `src-tauri/src/account/migration.rs` | Cópia confirmada do modo local para uma conta (backup, integridade, transação de arquivos, reversão). |
| `src-tauri/src/account/validate.rs` | Validação de e-mail, senha, nome e código (espelhada em `src/domain/accountValidation.ts`). |
| `src-tauri/src/account/mod.rs` | `AccountState`: fluxos (cadastro, login, recuperação, renovação, saída, exclusão) e o estado da sessão. |
| `src-tauri/src/account/commands.rs` | Comandos Tauri `account_*` e a inicialização (`init`) antes da abertura do banco. |
| `src/features/account/*` | Telas (`/conta/*`, Configurações › Minha conta), `AccountProvider`, selo na barra lateral. |
| `supabase/migrations/*.sql` | Tabela `profiles`, RLS e a função `delete_my_account`. |

## 3. Perfis locais

```
%APPDATA%\com.atlas.pls\            ← raiz do canal (Atlas Test: com.atlas.pls.test)
├── atlas.db, library\, backups\    ← MODO LOCAL (a pasta de sempre; nada muda para quem atualiza)
├── auth\supabase.json              ← só no Atlas Test: projeto Supabase de desenvolvimento (opcional)
└── profiles\
    ├── registry.json               ← contas conhecidas, conta ativa, migrações feitas, boas-vindas
    └── <uuid-da-conta>\            ← um perfil por conta
        ├── atlas.db
        ├── library\                ← PDFs e anexos importados
        └── backups\
```

- `profiles::active_dir(app)` devolve a pasta do perfil ativo. **Todos** os caminhos de dados usam essa função:
  banco (`db/mod.rs`), biblioteca (`phase40.rs`, `pdf_extract_cmd.rs`), diagnóstico (`ai.rs`), cofre de chaves
  (`security/secrets.rs`). Por isso disciplinas, histórico e memória da IATLAS, biblioteca, índices, filas,
  preferências (tema etc., que ficam no banco) e backups já nascem separados por perfil.
- **Chaves de IA por perfil:** o modo local continua com o serviço histórico (`com.atlas.pls.ai`, ou
  `com.atlas.pls.test.ai` no Test); cada conta usa `<serviço>.<uuid>`.
- **Rascunhos de anotação** (`localStorage`) passam a ter prefixo por conta (`atlas.p.<uuid>.…`); o modo local
  mantém as chaves antigas (`src/lib/profileStorage.ts`).
- **Troca de perfil = reinício do Atlas.** O banco, os processos em segundo plano e os caches são abertos uma vez
  por processo; trocar com o app aberto exigiria fechar e reabrir tudo isso no meio do uso. Antes de reiniciar,
  a interface grava as anotações pendentes (`flushPendingSaves`); se falhar, não troca.
- **Uma conta conectada por canal.** Entrar com outra conta desconecta a anterior (os dados dela ficam no disco à
  espera de um novo login). O registro é gravado de forma atômica; se estiver corrompido, é guardado ao lado
  (`profiles\registry.corrompido-<data>.json`) e o Atlas abre no modo local com um aviso.
- Na inicialização, as pastas dos **outros** perfis são proibidas no protocolo `asset://` e no plugin `fs`.

O Atlas Test e o Atlas Stable continuam totalmente separados: cada um tem a própria raiz, o próprio registro, o
próprio cofre (`com.atlas.pls.auth` × `com.atlas.pls.test.auth`) e as próprias pastas de perfil.

## 4. Estados

| Estado (`session`) | Quando | O que funciona |
| --- | --- | --- |
| `none` | Modo local (sem conta) ou Supabase não configurado | Tudo, exceto recursos de conta |
| `checking` | Conta conectada, verificação em andamento | Tudo |
| `online` | Sessão válida confirmada pelo servidor | Tudo |
| `offline` | Conta conectada, servidor inalcançável ou fora do ar | Tudo localmente; nome/senha/exclusão pedem internet |
| `expired` | O servidor recusou a sessão (senha trocada em outro lugar, conta removida, token revogado) | Os dados locais da conta continuam abertos; “Entrar de novo” renova |

Regras:
- Falha de rede ou 5xx **nunca** desconecta nem apaga nada: vira `offline`.
- Só uma recusa explícita do servidor (`invalid_grant`, sessão inexistente) marca `expired` e limpa o token salvo.
- O `AccountProvider` agenda a renovação ~90 s antes do access token expirar (mínimo 15 s, máximo 30 min), tenta
  de novo a cada 60 s quando offline, e reage a `online`/`offline` e à volta da janela ao primeiro plano.
- Um access token vive só na memória do processo. Ao abrir o Atlas, o refresh token salvo gera uma sessão nova.

## 5. Fluxos

- **Cadastro:** nome, e-mail e senha validados localmente e no Rust; `POST /auth/v1/signup` com o nome em
  `user_metadata.display_name`. Com confirmação de e-mail ligada (padrão), a tela "Confirme seu e-mail" mostra
  reenviar (espera de 60 s) e aceita colar o link ou um código. E-mail já cadastrado é detectado mesmo com a
  proteção contra enumeração do Supabase (resposta sem `identities`).
- **Login:** `token?grant_type=password`. Erros distintos para senha errada, e-mail não confirmado, servidor fora
  do ar, sem internet e muitas tentativas.
- **Recuperação:** `POST /recover` → o e-mail padrão do Supabase traz um link. A pessoa cola no Atlas o link do
  e-mail (`…/auth/v1/verify?token=…&type=recovery`) **ou** o endereço para onde o navegador foi levado
  (`#access_token=…&type=recovery`) **ou** um código numérico (se o modelo de e-mail tiver `{{ .Token }}`). O Atlas
  valida, guarda a sessão de recuperação só na memória e pede a nova senha. Um link `verify` só é aceito do host do
  projeto configurado.
- **Minha conta:** nome (`profiles` via PostgREST + metadados), troca de senha (pede a senha atual), sair,
  excluir conta (senha + digitar `EXCLUIR`; o servidor exige login com senha nos últimos 10 minutos).
- **Sair:** revoga a sessão no servidor quando há internet (`logout?scope=local`), apaga o token do cofre e
  reinicia no modo local. Os dados da conta **ficam** no computador.

Proteções comuns: cada operação tem uma trava (`begin(key)` → erro `busy` em clique duplo), as telas desabilitam o
botão durante o envio (`useSubmit`), e os tempos limite são 8 s para conectar e 20 s no total.

## 6. Migração dos dados locais para uma conta

Opcional, iniciada só em Minha conta › Dados deste computador, com caixa de confirmação. Regras:

1. Só para uma conta **vazia** (sem disciplinas etc.) e que ainda não recebeu migração — evita duplicar.
2. Backup do banco local com `VACUUM INTO` em `backups\pre-migracao-<data>.db` (pasta do modo local) e
   `PRAGMA integrity_check` na cópia; se a origem estiver corrompida, nada acontece.
3. Tudo é montado numa pasta temporária (`.migracao-<data>`): banco, biblioteca e backups; os caminhos da
   biblioteca dentro do banco são reescritos para a pasta da conta.
4. Troca atômica da pasta temporária pela da conta (o banco anterior da conta fica em
   `backups\antes-da-migracao-<data>.db`); qualquer falha reverte e a conta volta a ficar como estava.
5. **O modo local não é alterado nem apagado.** Os dados ficam nos dois lugares; apagar o modo local continua
   sendo uma decisão manual. A migração é registrada no `registry.json` (data, totais, backup).

Os testes `account::migration::tests` simulam falha em cada etapa (`Hook`) e provam que origem e destino ficam
intactos.

## 7. Preparação para a 0.6.1 (Sync) e 0.6.2 (Drive)

Não implementado; o que a 0.6.0 já deixa pronto:
- Identidade estável: o `uuid` da conta é o mesmo no Supabase (`auth.users.id`), no perfil local e no cofre.
- `AuthClient` já obtém um access token válido sob demanda (`ensure_fresh`) para chamadas autenticadas; a Sync
  pode reutilizar o mesmo cliente PostgREST com RLS por `auth.uid()`.
- Cada perfil tem banco próprio: a Sync poderá marcar registros com `updated_at`/`deleted_at` por perfil sem
  misturar contas. As tabelas sincronizáveis deverão seguir o mesmo padrão de `profiles` (RLS
  `(select auth.uid()) = user_id`, `revoke` de `anon`).
- Os arquivos da biblioteca já ficam em `profiles/<uuid>/library`, o ponto natural para o vínculo com o Drive
  (escopo `drive.file`), que é uma autorização separada da conta Atlas.
