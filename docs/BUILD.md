# Compilação e instalação

## Desenvolvimento

```bash
npm install
npm run tauri dev
```

## Release Windows

No Windows, com Rust + WebView2 + VS Build Tools:

```bash
npm install
npm run tauri build
```

Saídas:

- Executável: `src-tauri/target/release/atlas.exe`
- Instaladores: `src-tauri/target/release/bundle/nsis/` e/ou `msi/`

## Release Linux

```bash
npm run tauri build
```

Requer dependências GTK/WebKit do guia Tauri.

## Notas de ambiente CI/cloud

Ambientes Linux sem toolchain de cross-compile Windows **não** geram `.exe` nativo. Use o PC Windows do usuário ou um workflow CI Windows (`windows-latest`).

Há um workflow de exemplo em `.github/workflows/build-windows.yml`.

## Dados do usuário

Persistidos fora do instalador. Atualizar/reinstalar o binário não deve apagar `atlas.db`.

## Assinatura de atualizações

Para gerar `.sig` e publicar o atualizador:

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat /caminho/seguro/atlas.key)"
npm run tauri build
```

Detalhes em `docs/UPDATES.md`. Nunca versionar a chave privada.
