# Atlas 0.5.3 — Developer Edition (Atlas Test)

Um único código, dois aplicativos independentes:

| | **Atlas Stable** (oficial) | **Atlas Test** (experimental) |
|---|---|---|
| Nome / janela | Atlas — Personal Learning System | Atlas Test — Developer Edition |
| Identificador | `com.atlas.pls` | `com.atlas.pls.test` |
| Executável | `atlas.exe` | `atlas-test.exe` |
| Instalação (NSIS, usuário atual) | `%LOCALAPPDATA%\Atlas\` | `%LOCALAPPDATA%\Atlas Test\` |
| Dados (banco, PDFs, configurações) | `%APPDATA%\com.atlas.pls\` | `%APPDATA%\com.atlas.pls.test\` |
| WebView2 (localStorage, cache) | `%LOCALAPPDATA%\com.atlas.pls\` | `%LOCALAPPDATA%\com.atlas.pls.test\` |
| Chaves de IA (Gerenciador de Credenciais) | serviço `com.atlas.pls.ai` | serviço `com.atlas.pls.test.ai` |
| Logs e ferramentas de desenvolvimento | — | `%APPDATA%\com.atlas.pls.test\devcenter\` |
| Ícone | "A" oficial | mesmo "A" em roxo-azulado com faixa **TEST** |
| Atualização | GitHub Releases (assinatura de produção) | **somente** pasta local, assinatura de teste |
| Developer Center / feature flags | não existem na build | sim |
| Build | `npm run tauri build` (inalterado) | `scripts\build-test-channel.ps1` |

A versão pública do Atlas Stable continua **0.5.2.6** (instalador 0.5.9) e nada nesta entrega altera a versão, a
identidade, o atualizador ou o pipeline de publicação do Stable. O Atlas Test mostra "0.5.3 — Developer Edition"
e o número da build; o semver interno do instalador é o mesmo do código (0.5.9).

## 1. Como os dois canais são separados

- **Rust:** feature Cargo `devcenter` (desligada por padrão). Sem ela, nenhum módulo `devcenter`, nenhum comando
  `dev_*` e nenhuma dependência extra (minisign-verify, sha2, regex, windows-sys) entra no executável.
- **Interface:** `vite build --mode atlas-test` define `__ATLAS_CHANNEL__ = "test"`; qualquer outro modo (inclusive
  o do Vitest) gera o canal Stable. Todo uso do Developer Center fora de `src/features/devcenter/` é um `import()`
  dinâmico dentro de `if (__ATLAS_CHANNEL__ === "test")`, que a build Stable elimina como código morto.
  - `npm run check:stable-bundle` (depois de `npm run build`) falha se qualquer marcador do canal Test aparecer em
    `dist/`. Foi verificado que o mesmo script **reprova** uma build `atlas-test`.
  - Um teste do Vitest proíbe import estático de `@/features/devcenter` fora da pasta.
- **Identidade verificada na partida** (`channel::validate_identity`): um executável com Developer Center recusa
  abrir com o identificador do Stable, e um executável Stable recusa abrir com o identificador do Test. Assim uma
  configuração trocada por engano nunca aponta o Developer Center para o banco oficial.
- **Feature flags:** `isFlagEnabled` devolve sempre `false` fora do canal Test, mesmo para flags ligadas por padrão.
- **Banco do Developer Center:** `devcenter.db` dentro dos dados do Atlas Test. O caminho é conferido
  (`guard_test_data_dir`): precisa estar sob uma pasta com o identificador do Test.

### Recursos compartilhados verificados

| Recurso | Situação |
|---|---|
| Portas | O app instalado não abre portas. A porta 3847 é só do servidor de desenvolvimento (`npm run dev`/`dev:test`), um de cada vez. |
| Instância única | Não há plugin de instância única nem mutex nomeado: os dois rodam juntos. |
| Credenciais | O serviço do keyring deriva do identificador (antes era fixo `com.atlas.pls.ai`). Stable mantém o mesmo nome, sem migração. |
| WebView2 / localStorage | Pasta por identificador (Tauri). Rascunhos de anotações e preferências da interface não se misturam. |
| Registro do Windows / desinstalação | Entradas NSIS por nome do produto: "Atlas" e "Atlas Test" aparecem separados em Aplicativos instalados. |
| Atalhos | "Atlas" e "Atlas Test" no menu Iniciar. |
| Associações de arquivo / deep links | Nenhuma em nenhum dos dois. |
| Pastas temporárias | Atualização local usa `%TEMP%\atlas-test-update-b<N>-<id>\` (nome exclusivo). |

## 2. Gerar uma build do Atlas Test

Pré-requisitos: Node e Rust (os mesmos do Stable), repositório na pasta principal.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-test-channel.ps1 -Notes "o que mudou"
```

O script:

1. Cria, na primeira vez, a **chave de assinatura de teste** em `%USERPROFILE%\.atlas-dev\updater-test.key`
   (com senha aleatória em `updater-test.password`, ao lado). Recusa continuar se a chave pública for igual à de
   produção. A chave de produção não é lida nem usada.
2. Calcula o próximo número de build (contador + pasta de builds), o commit (`abc1234+N` quando há N arquivos não
   commitados) e a data.
3. Compila com `--config src-tauri/tauri.test.conf.json --features devcenter --bundles nsis`, em
   `src-tauri\target\test-channel` (não mistura com o cache do Stable). A interface do Test vai para `dist-test\`,
   nunca para o `dist\` do Stable (na build 1 elas dividiam a pasta e um `cargo build` direto embutiria a
   interface do Test no executável oficial). O número da build, o commit e a chave pública de teste ficam
   embutidos no executável; o plugin do GitHub do Test também recebe só a chave de teste.
4. Copia o instalador para a **pasta de builds**, copia a build anterior para `history\b<N>\` (instalador, `.sig`
   e `manifest.json`), troca o `latest.json` de forma atômica e só então tira a build anterior da raiz. Se o script
   falhar no meio, o `latest.json` anterior continua apontando para um instalador existente.

Pasta de builds: `%USERPROFILE%\AtlasBuilds\test\` (fora do repositório e fora das pastas de dados). Para usar outra,
defina `ATLAS_TEST_BUILDS_DIR` **antes de compilar** — o caminho é lido pelo app em tempo de execução, mas o script
e o app precisam apontar para a mesma pasta.

Primeira instalação: execute o instalador da pasta de builds (por exemplo
`%USERPROFILE%\AtlasBuilds\test\atlas-test_b1_0.5.9_x64-setup.exe`). As seguintes podem vir pelo atualizador local.

### Manifesto (`latest.json`, esquema 1)

```json
{
  "schema": 1, "channel": "test", "identifier": "com.atlas.pls.test",
  "version": "0.5.9", "build": 2, "commit": "60109db+3", "builtAt": "2026-12-04T20:00:00Z",
  "target": "windows", "arch": "x86_64",
  "installer": "atlas-test_b2_0.5.9_x64-setup.exe",
  "sha256": "<64 hex>", "size": 12345678,
  "signature": "<conteúdo do .sig gerado pelo Tauri>",
  "notes": "o que mudou"
}
```

## 3. Atualizador local

**Por que não o `tauri-plugin-updater` direto:** o plugin só aceita endpoints HTTP(S). Usá-lo exigiria um servidor
HTTP local (porta aberta, mais superfície de ataque, outro processo para manter). O Atlas Test usa código próprio em
Rust com **a mesma verificação criptográfica do plugin** (minisign com a chave pública embutida) e **a mesma forma de
instalar** (instalador NSIS com `/P /R /UPDATE`). O atualizador do GitHub continua intacto no Stable e fica sem
endpoints no Test.

Verificações antes de instalar (qualquer falha recusa a build e nada é executado):

1. Manifesto legível, esquema 1, canal `test` e identificador `com.atlas.pls.test` (build do Stable é recusada).
2. Sistema e arquitetura iguais aos do computador.
3. Nome do instalador sem caminho (`..`, `\`, `:`) e terminado em `-setup.exe`.
4. Tamanho e SHA-256 iguais aos do manifesto (pacote incompleto ou corrompido é recusado).
5. Assinatura minisign válida com a **chave de teste** embutida. Assinatura de outra chave é recusada com mensagem
   própria. Sem chave embutida, o atualizador fica desligado.
6. Build mais antiga só com confirmação explícita ("Reinstalar build anterior").
7. A cópia em `%TEMP%` é verificada de novo depois de copiada (o arquivo executado é o que foi verificado).

Fluxo: Configurações › Atualização local (ou Developer Center › Atualização local) → "Verificar agora" → detalhes da
build → "Instalar build N" → confirmação → o Atlas grava o WAL do banco, registra `install-started`, inicia o
instalador e fecha. O instalador substitui só os arquivos do programa em `%LOCALAPPDATA%\Atlas Test\` e reabre o app.
Na partida seguinte, o evento vira `installed` (build nova em execução) ou `install-failed` (mesma build de antes).
**Nenhum dado é apagado em nenhuma etapa.**

## 4. Recuperação

| Situação | O que fazer |
|---|---|
| Instalação interrompida ou build nova não abre | Executar manualmente o instalador da build anterior em `%USERPROFILE%\AtlasBuilds\test\history\b<N>\`. Os dados ficam em `%APPDATA%\com.atlas.pls.test\`, intocados. |
| Build recusada (corrompida, assinatura, outra chave) | Gerar de novo com o script. Não editar `latest.json` à mão. |
| Banco do Atlas Test com problema | Developer Center › Banco de dados › restaurar backup (validado; aplicado na próxima partida; o banco atual vai antes para `devcenter\backups\pre-restore-<data>\`). |
| Feature flag deixou o app instável | Developer Center › Feature Flags › "Restaurar padrões", ou apagar a linha em `feature_flags` do `devcenter.db`. |
| Remover o Atlas Test | Desinstalar "Atlas Test" em Aplicativos instalados. Os dados do Test ficam em `%APPDATA%\com.atlas.pls.test\` e `%LOCALAPPDATA%\com.atlas.pls.test\` até você apagá-los. O Atlas Stable não é afetado. |
| Perdeu a chave de teste | Apague `%USERPROFILE%\.atlas-dev\updater-test.*`, gere uma build nova e **instale-a manualmente** (a build instalada só confia na chave antiga). |

## 5. Developer Center (só no Atlas Test)

- **Painel:** build, tempo de inicialização, erros (24 h e total), falhas recentes, bugs abertos, flags ativas,
  última atualização local, resumo do banco.
- **Debug Console:** registros em tempo real (erros e avisos do console, falhas de IPC, exceções não tratadas,
  quedas da interface, pânicos do Rust). Filtros por nível (INFO/WARNING/ERROR), categoria e texto. Horário e origem
  em cada linha. Exportação Markdown/JSON já sanitizada. Limpar exige digitar `LIMPAR`. Retém as 5 000 linhas mais novas.
- **Bug Tracker:** título, descrição, categoria, gravidade, status, versão afetada, passos, esperado, observado, data,
  anexos (cópia para `devcenter\attachments\<bug>\`, até 20 MB, extensões permitidas), logs associados
  (cópia sanitizada) e exportação Markdown.
- **Feature Flags:** liga/desliga, estágio (experimental / em desenvolvimento), restaurar padrões, histórico de
  mudanças, aviso de reinício. Nunca ativas no Stable.
- **Banco de dados:** somente leitura por padrão (conexão `SQLITE_OPEN_READ_ONLY`). Tabelas, contagens, integridade
  (`integrity_check` + chaves estrangeiras), registros inconsistentes, migrações, tamanho, backups (`VACUUM INTO`) e
  restauração agendada com confirmação `RESTAURAR`. Só enxerga o banco do Atlas Test.
- **Dados fictícios:** volumes pequeno (77 registros), médio (853) e grande (7 432) com cursos, semestres,
  disciplinas, unidades, conteúdos com anotações, exercícios, flashcards, simulados, mapas mentais, dúvidas e
  materiais de biblioteca. Títulos com `[TESTE]`, cada registro rastreado. A remoção apaga só o que foi gerado e é
  recusada se houver registro manual dependendo de um gerado.
- **Desempenho:** memória real do processo e dos processos WebView2 (Windows), tempo de inicialização, latência
  medida do banco, tempo de carregamento por tela, chamadas IPC (média, p95, máximo, falhas), documentos e IATLAS.
  Sem números estimados: o que não foi medido aparece como "—".
- **Testes:** só suítes predefinidas (Vitest, TypeScript, cargo Stable, cargo Developer Center e quatro verificações
  internas). Sem terminal livre. Suítes externas precisam do repositório (`ATLAS_REPO_DIR`) e das ferramentas.
- **Release Readiness:** itens automáticos (derivados de execuções reais e do banco; não podem ser marcados à mão)
  e manuais (com nota). O botão "Publicar no GitHub" fica sempre desabilitado nesta versão.

## 6. Fluxo de desenvolvimento

1. Implementar na `main` local, com testes (`TESTING.md`).
2. Gerar a build do Atlas Test (`scripts\build-test-channel.ps1`) e atualizar pelo atualizador local.
3. Usar o Atlas Test no dia a dia; registrar problemas no Bug Tracker.
4. Rodar as suítes no Developer Center › Testes e conferir o Release Readiness.
5. Revisão do Codex (testes e validação) e do Cursor (funcional).
6. **Aprovação do usuário.** Só então: subir a versão do Stable, build oficial, tag e publicação (Cursor).
   Nenhum passo deste fluxo publica nada automaticamente.

## 7. Arquitetura planejada (a 0.6.0 já foi implementada; o resto é só documentação)

- **0.6.0 Account & Authentication — implementada** (ver [`ACCOUNTS.md`](ACCOUNTS.md)): conta opcional com
  e-mail e senha no Supabase Auth, chamadas feitas no Rust, refresh token no Gerenciador de Credenciais, perfis
  locais por conta. OAuth com provedores externos (PKCE + loopback) ficou para depois. No Atlas Test, o projeto
  Supabase de desenvolvimento é configurado pela tela Minha conta ([`SUPABASE_SETUP.md`](SUPABASE_SETUP.md)).
- **0.6.1 Sync:** SQLite continua a fonte da verdade (local-first). Sincronização por registros com `updated_at`,
  identificador de dispositivo e lápides para exclusões; conflitos resolvidos por campo, com histórico. Row Level
  Security no Supabase por usuário. Conteúdo acadêmico só sai do computador com opt-in explícito.
- **0.6.2 Drive:** PDFs e anexos no Google Drive do próprio usuário (escopo `drive.file`, só arquivos criados pelo
  Atlas). O banco guarda referência e hash. Sem Drive, tudo continua local.
- **0.6.3 Cloud Reliability:** fila offline, novas tentativas com recuo, verificação de integridade por hash,
  recuperação de sincronização interrompida, painel de estado.
- **0.7.0 Knowledge Engine / 0.7.1 Semantic Search / 0.7.2 Knowledge Graph:** IATLAS sobre o acervo local, índice
  semântico local, grafo de conceitos. Nuvem nunca é obrigatória para a IATLAS.

O Atlas Test é o lugar para validar cada uma dessas fases antes do Stable (com dados fictícios e contas de teste).
