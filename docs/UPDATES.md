# Atualizações do Atlas

> **Este documento trata só do Atlas Stable (oficial, GitHub Releases, chave de produção).** O Atlas Test
> (0.5.3 — Developer Edition) se atualiza apenas por uma pasta local, com chave de teste e verificação própria:
> ver [`DEVELOPER_EDITION.md`](DEVELOPER_EDITION.md) §2–§4. Nada do canal Test altera o fluxo abaixo.

## Fluxo que você quer (e que dá para fazer)

1. Você pede uma atualização no chat.
2. Eu implemento, subo o código e publico a versão (tag + GitHub Actions).
3. Você abre o Atlas → **Configurações → Atualizações → Verificar → Baixar e instalar**.

Você **não** precisa rodar `npm` / PowerShell no dia a dia.

O botão do app **precisa** de um Release no GitHub (instalador assinado + `latest.json`). Isso pode ser automático via Actions.

## Identidade pública e versão do instalador

| Versão pública na interface e na tag | Semver do instalador e de `latest.json.version` |
| --- | --- |
| `0.5.2.5` | `0.5.8` |
| `0.5.2.6` | `0.5.9` |
| `0.5.4` | `0.5.10` |
| `0.5.4.1` | `0.5.11` |
| `0.5.5` | `0.5.12` |

A 0.6.0 (contas) ainda não tem instalador no Stable: ficou no Atlas Test. Quando sair, o instalador precisa ser
> `0.5.12`.

A tag `v0.5.3` já existe no GitHub (aponta para a 0.5.2.1) e nunca deve ser reusada: a versão seguinte à 0.5.2.6 é
a 0.5.4.

O comando `get_app_version` lê a versão embutida no aplicativo Tauri. A interface aplica o mapa de versões em
`versionLabel.ts`. O plugin compara o semver do manifesto com o do executável e só oferece uma versão maior
na configuração atual. Ele verifica a assinatura do instalador baixado antes de instalar.

O workflow e o preparo do manifesto local usam `scripts/generate-latest-json.ps1`. O script exige o instalador x64
do semver atual e seu `.sig`. O semver vai em `version`, enquanto o nome público vai em `notes` e na tag. Ao preparar
uma versão futura, confira a ordem dos semvers publicados, o mapeamento no teste de consistência e a instalação
a partir do candidato anterior em Windows.

## Configuração única (só uma vez)

### A) Repo no GitHub com o código

O app busca:

`https://github.com/LILLPIGGS/atlas-os/releases/latest/download/latest.json`

O repositório `LILLPIGGS/atlas-os` precisa ter o código + Actions.

### B) Secret da chave privada

1. GitHub → `atlas-os` → **Settings** → **Secrets and variables** → **Actions**
2. **New repository secret**
3. Name: `TAURI_SIGNING_PRIVATE_KEY`
4. Value: conteúdo de `C:\Users\eders\.tauri\atlas.key` (abra no Bloco de Notas e cole tudo)
5. Se a chave tiver senha, crie também `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

A **pubkey** correspondente já deve estar em `src-tauri/tauri.conf.json` (a do app instalado).

### C) Primeiro Release

Com o secret configurado, uma tag `v0.2.1` (ou superior) dispara o workflow **Release**, que:

- compila no Windows
- assina
- gera `latest.json`
- publica o GitHub Release

Aí o botão do Atlas passa a funcionar.

## O que acontece em cada pedido seu

| Quem | O quê |
|------|--------|
| Você | Pede a feature/correção |
| Eu | Código + bump de versão + tag no GitHub |
| GitHub Actions | Build + Release automático |
| Você | Clica **Atualizar** no app |

## Segurança

- Nunca coloque `atlas.key` no chat nem no Git.
- Só no secret do GitHub Actions.

## Validação da atualização assinada (0.5.8 → 0.5.9) sem a chave de produção

A chave de produção (`atlas.key`) só existe no secret do GitHub Actions e na máquina do usuário. Ela **não** é usada
em testes locais. A cadeia de verificação (manifesto → download → assinatura minisign → instalador → dados
preservados) é validada com um **par de chaves descartável** e um **identificador isolado**, sem tocar no
`tauri.conf.json` versionado:

1. `npx tauri signer generate --ci -p "" -w <temp>\test.key` (e um segundo par, `other.key`, para o caso de
   assinatura inválida). Os arquivos ficam fora do repositório.
2. Overlay de configuração (`--config overlay.json`, também fora do repositório): `identifier`
   `com.atlas.pls.<teste>`, `productName` próprio (instala em outra pasta), `bundle.targets: ["nsis"]`, `pubkey` de
   teste, endpoint `http://127.0.0.1:8765/latest.json` e `dangerousInsecureTransportProtocol: true` (só no overlay
   de teste; **nunca** no arquivo versionado).
3. Build "novo": `TAURI_SIGNING_PRIVATE_KEY=<temp>\test.key npx tauri build --bundles nsis --config overlay59.json`.
   Gera `…_0.5.9_x64-setup.exe` e `.sig`.
4. Manifesto: `scripts/generate-latest-json.ps1 -BundleDir … -OutputPath …` (o mesmo script do workflow) e
   troca da URL para o servidor local.
5. Build "antigo": mesmo overlay com `"version": "0.5.8"` e `--no-bundle`.
6. Servidor estático local (127.0.0.1) e o 0.5.8 aberto num perfil descartável. Casos: sem rede, manifesto
   inválido, versão mais antiga, mesma versão, assinatura de outra chave, instalador adulterado com a
   assinatura original e, por fim, atualização válida, conferindo depois que o 0.5.9 instalado abre com os
   mesmos dados.

O resultado da última execução está em `TESTING.md` §5. Os artefatos de teste **não** são publicados e não
servem como release.

### Distribuição de teste controlada (Cursor, com autorização do usuário)

Para validar com a chave **de produção** antes da release pública:

1. Rodar o workflow **Release** por `workflow_dispatch` só depois da autorização do usuário. Hoje o workflow
   publica uma release normal (`softprops/action-gh-release`), e `releases/latest/download/latest.json`
   passaria a apontar para ela. Para um teste controlado, antes de disparar: incluir `draft: true` (ou
   `prerelease: true`) no passo de publicação. Uma release em rascunho ou pré-release **não** é servida por
   `releases/latest`, então os usuários não recebem nada.
2. Baixar do rascunho o instalador 0.5.9, o `.sig` e o `latest.json` e conferir: `version` = `0.5.9`, `notes` =
   `Atlas 0.5.2.6`, URL com a tag `v0.5.2.6` e `.sig` igual ao do manifesto.
3. Num Windows com o 0.5.2.5 (0.5.8) **instalado pela release oficial**, servir esse `latest.json` sem publicá-lo.
   Como o endpoint do app instalado é fixo, o único teste real sem publicar é instalar o 0.5.9 do rascunho por
   cima (mesmo identificador `com.atlas.pls`) e conferir que os dados continuam lá. O botão **Atualizar** só pode
   ser validado de ponta a ponta com a chave de produção depois que a release deixar de ser rascunho.
4. Publicar (tirar do rascunho) é decisão do usuário.
