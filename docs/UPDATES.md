# Atualizações do Atlas (Tauri Updater)

O Atlas v0.2 inclui o **plugin oficial `tauri-plugin-updater`**. Depois que uma versão assinada for publicada em GitHub Releases, o usuário atualiza em **Configurações → Atualizações**, sem terminal.

## O que já está no app

- Verificação de versão (`check`)
- Download com barra de progresso
- Instalação e reinício (`plugin-process`)
- Histórico local de verificações (`update_history`)
- Preferência de verificação automática
- Chave pública embutida em `src-tauri/tauri.conf.json`
- Endpoint: `https://github.com/LILLPIGGS/atlas-os/releases/latest/download/latest.json`
- Artefatos de updater (`createUpdaterArtifacts: true`)

Os dados acadêmicos ficam em `%APPDATA%\com.atlas.pls` (Windows) e **não** são sobrescritos pelo instalador.

## Configuração única (você faz uma vez)

### 1. Chave de assinatura

Gere (se ainda não tiver):

```bash
npx tauri signer generate -w ~/.tauri/atlas.key
```

- A **chave privada** (`atlas.key`) **nunca** entra no Git.
- A **chave pública** já está em `tauri.conf.json` → `plugins.updater.pubkey`.
- Se gerar uma chave nova, substitua o `pubkey` e reconstrua o app.

### 2. Variáveis ao publicar

No ambiente que gera o release (CI ou sua máquina):

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/atlas.key)"
# se a chave tiver senha:
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="..."
```

### 3. Build e release

```bash
npm run tauri build
```

Publique no repositório `LILLPIGGS/atlas-os` um Release contendo:

- instalador NSIS/MSI gerado
- arquivos `.sig` correspondentes
- `latest.json` (gerado pelo Tauri com `createUpdaterArtifacts`)

O app busca `.../releases/latest/download/latest.json`.

### 4. Workflow sugerido (GitHub Actions)

Há um esqueleto em `.github/workflows/release.yml`. Configure o secret `TAURI_SIGNING_PRIVATE_KEY` (e senha se houver) no repositório.

## Limitação atual

Enquanto **não** existir um Release com `latest.json` assinado, o botão **Verificar atualizações** informa que a infraestrutura de publicação ainda precisa do passo único acima. Isso não é um botão fictício — o código do updater é real.

## Segurança

- Nunca commite `.secrets/`, `*.key` ou a chave privada.
- O updater valida a assinatura com a pubkey embutida antes de instalar.
