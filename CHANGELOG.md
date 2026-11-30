# Changelog

## 0.3.1 — 2026-11-30

### Corrigido

- Build do Release: import `Serialize` em `list_incorrect_attempts`

## 0.3.0 — 2026-11-30

### Adicionado

- **Grade de widgets reformulada**: arrastar fluido, prévia da posição, reorganização automática dos vizinhos, redimensionamento e persistência do layout (incluindo com rolagem)
- **Cores de domínio** globais: Não iniciado (cinza), Em estudo (azul), Precisa de revisão (âmbar), Compreendido (verde), Dominado (violeta) — com texto + cor em todo o app
- **Exclusão de planos de estudo** com confirmação (preserva disciplinas, conteúdos e anotações)
- **Caderno de erros**: lista tentativas incorretas, filtros e marcação de revisado
- **Simulados**: sessão cronometrada a partir do banco de exercícios

### Alterado

- Removidos rótulos técnicos desnecessários da interface (Markdown/LaTeX/SM-2 etc. na UI); formatação e fórmulas continuam funcionando
- Publicação contínua via GitHub Actions documentada como fluxo padrão do atualizador
- Roadmap e página Novidades atualizados

## 0.2.1 — 2026-11-30

### Alterado

- Marca do Atlas na barra lateral: ícone do app no lugar da letra "A" (teste do atualizador)

## 0.2.0 — 2026-11-30

### Adicionado

- **Atualizador integrado** (Tauri Updater) em Configurações → Atualizações: verificação, download com progresso, instalação, reinício, histórico e verificação automática
- **Widgets 2.0**: modo de edição, biblioteca em pt-BR, arrastar/redimensionar, ocultar/restaurar, widgets personalizados seguros, persistência em `dashboard_items`
- **Flashcards**: baralhos, editor, import/export, revisão espaçada, histórico no SQLite
- **Estatísticas**: indicadores reais, gráficos, filtros por disciplina e período, estados vazios honestos
- **Central de dúvidas**: tutoriais offline, FAQ, pesquisa, ajuda contextual, visita guiada do painel
- **Novidades e próximas atualizações** (`/whats-new`)
- Melhorias na **Central de IA**: fluxo em 9 passos, exemplos, mais modelos de prompt, importação real de flashcards
- Migração versionada `002_phase2.sql` com preservação do layout legado
- Documentação `docs/UPDATES.md` (publicação assinada em GitHub Releases)
- i18n centralizado em `src/i18n/pt-BR.ts`

### Alterado

- Removido “Em breve” de Flashcards e Estatísticas (agora módulos ativos)
- Roadmap atualizado com próximos módulos planejados
- Versão do app: `0.2.0`

### Segurança

- Chaves privadas de assinatura fora do repositório (`.secrets/`, `*.key` no `.gitignore`)
- Updater valida assinatura com pubkey embutida

## 0.1.0 — 2026-11-30

### Adicionado

- Aplicativo Atlas (Tauri 2 + React + SQLite)
- Dashboard com widgets configuráveis
- Módulos: Acadêmico, Central de estudos, Exercícios, Planejamento, Central de IA, Backup, Configurações
- Formato de importação `atlas-ai-v1`
- Exportação JSON / Markdown / CSV e backup do banco
- Temas escuro (padrão) e claro
- Pesquisa global (`Ctrl+K`)
- Testes de domínio (médias, planos, schema IA)
- Documentação de arquitetura, banco, build e roadmap
