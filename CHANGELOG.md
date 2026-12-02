# Changelog

## Não publicado — Estabilização Fase 0

**Integrado à `main` local em 2026-12-02 (`15166af`). Sem push, não publicado e sem número de versão.**
Implementado e validado por testes automatizados; **ainda não validado no aplicativo real**. Detalhes em `BUGS.md` e `HANDOFF.md`.

### Corrigido
- Fechamento do app com texto acentuado (panic UTF-8 na redação de segredos) ao processar PDFs e enviar mensagens (ATL-001, ATL-003)
- Banco inutilizado até reiniciar depois de qualquer falha interna (mutex envenenado). A recuperação agora verifica a integridade (ATL-002)
- Job de PDF preso em "processando"; indexação agora atômica e com status "parcial" explícito em vez de truncamento silencioso (ATL-007)
- Chat preso em "ocupado" depois de uma falha; o texto volta ao campo e o erro real aparece (ATL-005)
- Remover material falhava em silêncio; agora vai para a Lixeira, com confirmação e restauração completa (ATL-006)
- Lixeira do desktop sempre vazia e restaurar/excluir quebrados (ATL-031)

### Parcial
- Extração de PDF, importação e leitura de arquivos fora do thread da interface (ATL-004). Estouro de pilha/OOM ainda podem encerrar o app

### Infraestrutura de testes
- O Vitest ignora as cópias do código em pastas de worktrees de agentes (`.claude/`, `.cursor/`, `.codex/`, `.worktrees/`) (ATL-033)
- `npm test` funciona no Node ≥ 25 sem variáveis de ambiente (Web Storage do Node desligado nos workers de teste) (ATL-020)

## 0.5.2.2 — 2026-12-02 — Stability & AI Response Refinement

Tag/release: **v0.5.2.2**. Instalador/updater semver: **0.5.6**. UI: **0.5.2.2**. Sem roadmap 0.5.3.

### Causas reais dos crashes (auditoria)
1. **Processar:** pdf.js/worker + OCR no WebView; IPC/embeddings sob carga.
2. **Abrir PDF:** `read_library_file` enviava até ~100 MiB como `number[]` + pdf.js/canvas — mesma família de OOM.
3. **Chat:** reindexação lateral + KaTeX no streaming; ausência de ErrorBoundary de app.
4. **Rótulo:** `get_app_version` hardcoded em 0.5.1 (mentia após update).

### Correções 0.5.2.2
- Processar: host Rust com `catch_unwind` total; caps de tamanho/páginas/segmentos
- Abrir: `convertFileSrc` / asset protocol + “Abrir no sistema”; sem IPC gigante
- `AppErrorBoundary` + SafeMarkdown com reset e sanitização de math
- Atualizações mostram versão pública (não 0.5.6 interno)
- OCR e embeddings vetoriais fora do Processar

## 0.5.2.1 — 2026-12-02 — Stability (primeira passagem)

Host extract inicial + SafeMarkdown; rótulo 0.5.2.1; semver instalador 0.5.4/0.5.5.

## 0.5.2 — 2026-12-01 — Knowledge Engine & System Awareness

### Correção crítica (PDF)
- **Causa do crash 0.5.1:** OCR com `tesseract.js` + canvas em cascata em PDFs acadêmicos com pouco texto nativo (ex.: Química com geometria/polaridade) esgotava memória do WebView Tauri e encerrava o app
- OCR agora é **opt-in**, limitado (máx. 3 páginas, canvas limitado), com yield/cleanup e `try/catch` — falha vira mensagem, documento original preservado
- UI: checkbox “OCR ao processar”; processamento nativo é o padrão

### Knowledge Engine
- Embeddings locais determinísticos (feature hashing) + tabela `knowledge_vectors` (`009_phase52.sql`)
- Busca híbrida (lexical + semântica) com reranking
- Indexação incremental ao processar PDFs e ao consultar conteúdos
- RAG: só trechos relevantes entram no contexto; fontes com nome + página

### System Awareness
- Catálogo estruturado (não um prompt único): app, features, limitações, releases, validações
- Integração com Central de Dúvidas (`helpContent`) e versão instalada real
- Orienta testes (PDF, busca, rename, versão) sem afirmar validação sem evidência

### Chat
- Renomear conversas (Enter confirma / Esc cancela); `title_locked` impede sobrescrita automática

### Preservado
- Naturalidade do Conversation Engine 0.5.1
- Sem 0.5.3 Knowledge Graph / 0.5.4 Memory / 0.5.5 Tools / sync nuvem

## 0.5.1 — 2026-12-01 — Document Intelligence & IATLAS Refinement

### IATLAS
- Conversation Engine: cumprimentos, agradecimentos, meta, follow-ups, intenções acadêmicas
- Respostas naturais sem IDs/UUIDs/caminhos; distinção cadastrado vs em estudo
- Resumos extrativos de anotações/fórmulas; continuidade de conversa (“o segundo”)
- Funciona offline/sem API (motor local); GPT/Claude permanecem opcionais

### Documentos
- Extração de texto PDF local (pdf.js) por página
- OCR opcional no dispositivo (tesseract.js) para páginas sem texto
- Índice textual SQLite (`008_phase51.sql`) + busca; UI “Processar IATLAS” na Biblioteca
- Fontes com página; índice limpo ao remover documento

### Preservado
- Security Patch 0.5.0.1 (cofre, proxy, CSP, etc.)
- Sem push/release nesta entrega local

## 0.5.0.1 — 2026-12-01 — Security Patch

### Segurança
- Credenciais de API no cofre do SO (Credential Manager / Keychain) ou fallback AES-GCM em `app_data/secure/`
- Migração automática de chaves em texto puro fora do SQLite
- Chamadas OpenAI/Anthropic no host Tauri (URLs fixas); chave fora do webview no desktop
- `read_library_file` restrito à pasta da biblioteca; restore de backup valida SQLite
- Redação de secrets em logs/erros; CSP `connect-src` com allowlist
- `mathjs` 15.3.0; import atlas-ai-v1 com limite de tamanho e bloqueio de campos de secret
- `SECURITY_AUDIT.md` + roteiro Gitleaks local

### Não incluído
- Sem push/release GitHub; sem avanço 0.5.1; sem mudanças de UX do IATLAS

## 0.5.0 — 2026-12-01 — Intelligent Foundation

### Adicionado
- **IATLAS Alpha** — IA acadêmica de conhecimento fechado com recuperação estruturada/textual e fontes verificáveis
- Central de IA com chat real: IATLAS · GPT (OpenAI) · Claude (Anthropic), histórico, streaming, Markdown/LaTeX
- Camada modular de provedores + motor local sem API
- Diagnóstico em Configurações (versão, DB, biblioteca, provedores, erros)
- Migração `007_phase50.sql` (conversas/mensagens/log de erros de IA)
- Proteção de credenciais (mascaramento, exclusão de backups acadêmicos)

### Preservado
- Importação atlas-ai-v1, biblioteca PDF, mapas, ferramentas 0.4.5, dados existentes

### Limitações
- GPT/Claude exigem chave de API (assinatura web ≠ API)
- IATLAS Alpha sem OCR/embeddings/grafo (0.5.1+)
- Motor externo do IATLAS só envia contexto recuperado se o usuário autorizar

## 0.4.5 — 2026-12-01 — Mind Map Refinement & Usability Improvements

### Alterado
- Menu lateral reorganizado: Painel, Acadêmico, Semestre, Central de Estudos, Biblioteca, Ferramentas, Estatísticas, Central de IA, Configurações
- Central de Estudos unificada (anotações, dúvidas, exercícios, erros, simulados, flashcards) com filtros acadêmicos
- Mapas mentais: conexões reta/curva/ortogonal, waypoints, portas, grade/snap, alinhamento, distribuição, auto-layout com desfazer, zoom/pan
- Calculadora científica com teclado, histórico, Ans/memória, DEG/RAD (mathjs)
- Conversor de unidades ampliado (SI + elétricas + temperatura)
- Roadmap oficial da família 0.5.x / I Atlas (somente planejamento)

### Adicionado
- Construtor de gráficos (funções, tabela, dispersão, barras, salvar/exportar)
- Migração `006_phase045.sql` (`saved_graphs`)

### Preservado
- Dados, atlas-ai-v1, biblioteca PDF, identidade visual

## 0.4.1 — 2026-12-01 — Hotfix mapas mentais e PDF

### Corrigido

- **Mapas mentais**: criação por duplo clique na posição, edição imediata de texto, nós livres, arraste estável, arestas selecionáveis/apagáveis (Delete + menu), reconexão, estilo por nó (cores/forma), contraste e espessura de ligações, persistência completa do grafo
- **Biblioteca PDF**: visualizador não fica mais em tela azul vazia com caminhos locais Windows; erros explícitos para CORS/URL/arquivo ausente

### Adicionado

- **Importar PDF** copia o arquivo para `app_data/library/` (persiste após reinício mesmo se o original mudar de pasta); no browser usa IndexedDB
- Visualizador com loading, voltar, páginas, zoom e contagem (pdf.js) para arquivos importados; URLs https embutidas quando o site permite

### Preservado

- Identidade visual, dados existentes, Central de IA / atlas-ai-v1 / hierarquia acadêmica sem mudanças de roadmap

### Limitações

- URLs de sites que bloqueiam iframe/CORS ainda falham — use Importar PDF
- Roadmap suspenso nesta versão (só hotfix)

## 0.4.0 — 2026-12-01 — Active Learning Update

### Adicionado

- **Símbolo oficial** do Atlas (branding/, ICO/PNG, ícones Tauri, sidebar, favicon)
- **Seta de voltar** contextual nas páginas internas
- **Navegação contínua** entre aulas (anterior/próxima, progresso, salvar e avançar)
- **Auto Em estudo** ao abrir conteúdo “Não iniciado” (com desfazer)
- **Caderno de Dúvidas**: seleção no editor, marcações, página dedicada, prompts IA
- **Edição rápida** de nome/cor da disciplina (lápis)
- **Biblioteca acadêmica** com visualizador por URL/arquivo
- **Mapas mentais** interativos (nós, ligações, persistência)
- **Ferramentas de engenharia** (calculadora, unidades, bases, constantes)
- **Semestres e notas** com médias ponderadas
- Migração `005_phase40.sql` (dúvidas, biblioteca, mapas, erros, simulados, notas, `started_at`)

### Alterado

- Roadmap Fase 3 (expansão acadêmica) marcada como entregue em 0.4.0
- Central de Ajuda e Novidades atualizadas

### Preservado

- Temas, widgets, lixeira, Central de IA com destino hierárquico (0.3.6)
- Compatibilidade `atlas-ai-v1` e atualizador in-app

### Limitações conhecidas

- Visualizador PDF depende de URL/caminho acessível (anotações densas/OCR ficam para depois)
- Cache de ícones do Windows pode exigir limpeza manual após instalar
- Projetos acadêmicos avançados e sync entre dispositivos permanecem no roadmap futuro

## 0.3.6 — 2026-11-30 — Destino hierárquico na Central de IA

### Adicionado

- Separação **O que produzir** × **Onde adicionar** na Central de IA
- Seletores hierárquicos Curso → Disciplina → Unidade → Conteúdo, dinâmicos por modalidade
- Personalização do **pacote completo de estudo** com checkboxes de materiais
- Prompt gerado com destino, IDs reais, materiais selecionados e instruções anti-duplicação
- Campo opcional `destination` (e IDs em subject/content) no contrato `atlas-ai-v1`
- Prévia de importação com **correção de destino** sem regenerar o JSON
- Importador (browser + Rust) prioriza IDs do destino; merge append sem sobrescrever materiais

### Alterado

- Modalidades ampliadas (anotações, resumos, fórmulas, exemplos, tarefas, plano, complementação…)
- Associação por nome passa a respeitar o curso/disciplina de destino (homônimos em cursos distintos)

### Preservado

- Compatibilidade com JSONs `atlas-ai-v1` anteriores sem `destination`
- Progresso, anotações e exercícios existentes

## 0.3.5 — 2026-11-30 — Refinamento e Integração

### Corrigido / aprofundado (pós-lançamento na mesma versão)

- Reordenação de conteúdos com `position` persistente (migração `004`)
- Comparação visual IA × edição do usuário (manter / acrescentar / substituir)
- Editor de fórmulas com MathLive (montagem visual + presets + opção avançada)

### Adicionado

- **Contrato centralizado `atlas-ai-v1`**: esquema, validação Zod e geração de prompts a partir da mesma fonte (`atlasContract` + `atlasFormat`)
- **Modos de geração na Central de IA**: curso, disciplina, unidade, conteúdo, pacote completo, somente exercícios/flashcards/resumos/fórmulas, complementar conteúdo
- **Prévia de importação em árvore** com seleção de seções e aviso de conflitos por nome
- **Importação hierárquica**: cursos → períodos → disciplinas → unidades → conteúdos → materiais, com reutilização por nome e criação de `*_ai_md`
- **Página própria de unidade** (`/units/:id`) com objetivos, conteúdos, progresso e navegação hierárquica
- **Editor visual TipTap** na Central de Estudos (anotações, resumo, fórmulas, exemplos) com inserção de fórmulas por presets
- **Comentário da IA** recolhível (preserva original importado; edições do usuário são a fonte principal)
- **Lixeira** com restauração e exclusão definitiva (conteúdos, unidades, exercícios, flashcards, planos)
- **Exclusão em massa** no Banco de Exercícios (seleção, filtrados, por disciplina)
- **Arquivar / exclusão múltipla** de planos de estudo (sem apagar conteúdos)
- Migração versionada `003_phase35.sql` (soft-delete, unidades enriquecidas, campos de origem IA)

### Alterado

- Widgets do painel: prévia de destino, empurrão de colisões sem compactação forçada (espaços vazios preservados)
- Tutoriais da Central de Dúvidas alinhados à interface 0.3.5
- Mensagens de erro com opção de copiar detalhes técnicos (Central de Estudos)
- Interface acadêmica sem jargão técnico desnecessário

### Preservado

- Compatibilidade com pacotes `atlas-ai-v1` existentes
- Temas, identidade visual, atualizador, flashcards e histórico de estudos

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
