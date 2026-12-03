# Atualizações do Atlas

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
