# Atlas — Personal Learning System

Aplicativo desktop de gerenciamento acadêmico e aprendizado pessoal. Offline-first, com dados locais em SQLite.

## Versão atual: 0.5.1 — Document Intelligence & IATLAS Refinement

(Base 0.5.0 + Security Patch 0.5.0.1 preservado. Entrega local — publicar só com autorização.)

- Símbolo oficial do Atlas no app e no instalador
- Navegação contínua entre aulas + Caderno de Dúvidas
- Biblioteca, mapas mentais, ferramentas de engenharia, semestres/notas
- Central de IA com destino hierárquico (0.3.6) preservada
- Editor visual, lixeira, flashcards, widgets, atualizador in-app
- Backup / exportação, temas escuro/claro, pesquisa (`Ctrl+K`), pt-BR

## Stack

| Camada | Tecnologia |
|--------|------------|
| Desktop | Tauri 2 |
| UI | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| Banco | SQLite (`rusqlite`, bundled) |
| Gráficos | Recharts |
| Matemática | KaTeX |
| Ícones | Lucide |

## Pré-requisitos

- Node.js 20+
- Rust (stable) + [pré-requisitos Tauri](https://tauri.app/start/prerequisites/)
- Windows: Visual Studio Build Tools (C++) para gerar o instalador

## Desenvolvimento

```bash
npm install
npm run tauri dev
```

Somente frontend (modo navegador com `localStorage`, útil para UI):

```bash
npm run dev
```

Testes de domínio:

```bash
npm test
```

## Compilar / instalar

### Windows (recomendado no seu PC)

```bash
npm install
npm run tauri build
```

Artefatos típicos:

- `src-tauri/target/release/atlas.exe`
- Instalador NSIS/MSI em `src-tauri/target/release/bundle/`

### Linux

```bash
npm run tauri build
```

Gera AppImage/deb conforme o ambiente.

Os dados **não** ficam junto do executável: usam o diretório de dados do app (ex.: `%APPDATA%/com.atlas.pls` no Windows). Reinstalar o app não apaga o histórico.

## Backup

1. Abra **Backup** no app → **Criar backup agora** (copia `atlas.db` para `backups/`).
2. Exporte JSON/Markdown/CSV quando quiser uma cópia legível.
3. Antes de restaurar um `.db`, feche o Atlas e substitua o arquivo do banco (ou use a pasta de backups).

## Inteligência Artificial (0.5.0 / patch 0.5.0.1)

- **IATLAS Alpha** — conhecimento fechado no seu acervo (motor local por padrão)
- **GPT / Claude** — APIs oficiais OpenAI e Anthropic (chave em Configurações → Diagnóstico / IA)
- Assinatura ChatGPT/Claude web **não** implica créditos de API
- **0.5.0.1:** chaves no cofre do SO; chamadas via host Tauri; ver `SECURITY_AUDIT.md`

## Importação IA

Veja `docs/ATLAS_AI_FORMAT.md`. Na **Central de IA**, copie um prompt, cole a resposta JSON, valide a prévia e confirme.

## Documentação

- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [ROADMAP.md](./ROADMAP.md)
- [CHANGELOG.md](./CHANGELOG.md)
- [AGENTS.md](./AGENTS.md)
- [docs/DATABASE.md](./docs/DATABASE.md)
- [docs/ATLAS_AI_FORMAT.md](./docs/ATLAS_AI_FORMAT.md)
- [docs/BUILD.md](./docs/BUILD.md)
- [docs/PHASE1_REPORT.md](./docs/PHASE1_REPORT.md)

## Licença

Uso pessoal do autor do projeto.
