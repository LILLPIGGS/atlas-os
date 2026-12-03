# Roadmap — Atlas

## ATLAS 0.5.0 — Intelligent Foundation ✅

- [x] Auditoria / diagnóstico nas Configurações
- [x] Central de IA com IATLAS · GPT · Claude
- [x] Chat com histórico, streaming, Markdown/LaTeX
- [x] Integrações oficiais OpenAI / Anthropic (API, configuráveis)
- [x] IATLAS Core Alpha — conhecimento fechado + recuperação local
- [x] Credenciais fora de backups acadêmicos / listagens mascaradas

## ATLAS 0.5.0.1 — Security Patch ✅

- [x] Cofre de API keys + proxy Rust + hardening backup/biblioteca/CSP
- [x] `SECURITY_AUDIT.md` + comandos Gitleaks para o usuário

## ATLAS 0.5.1 — Document Intelligence & IATLAS Refinement ✅

- [x] Conversation Engine + naturalidade / sem IDs
- [x] Contexto acadêmico (cadastrado vs em estudo) + follow-ups
- [x] Extração PDF + OCR opcional + índice textual

## ATLAS 0.5.2 — Knowledge Engine & System Awareness ✅

- [x] Embeddings locais + vetores + busca híbrida + rerank + RAG
- [x] System Awareness estruturado + Central de Dúvidas + changelog
- [x] Procedimentos de validação + rename de conversas

## ATLAS 0.5.2.1 — Stability & AI Response Refinement ✅ (hotfix; semver instalador 0.5.3)

- [x] Crash PDF persistente (worker/IPC/embeddings) + diagnóstico por etapa
- [x] Crash no chat pós-falha de PDF (isolamento + SafeMarkdown)
- [x] Refinamento de respostas; OCR pausado até validação

## Estabilização (auditoria 2026-12-02) — prioridade sobre novas funcionalidades

Plano em fases definido a partir da auditoria técnica (problemas em [`BUGS.md`](BUGS.md), entregas em [`HANDOFF.md`](HANDOFF.md)).
Cada fase precisa de autorização do usuário para começar. Nenhuma fase conta como concluída sem validação no app real.

| Fase | Escopo | Estado |
|---|---|---|
| **0 — Crashes e integridade** | ATL-001–007 + ATL-031: UTF-8, mutex do banco, indexação atômica, PDF fora da UI, chat/anexos/Lixeira | Implementada, testada (automatizado) e integrada à `main` local (`15166af`, sem push); **aguardando revisão do Codex, revisão de integração do Cursor e validação no app** |
| 1 — Respostas e experiência do chat | ATL-008, 009, 011, 012, 021–023, 025, 029, 030 | Não iniciada |
| 2 — Segurança | ATL-010, 015, 016, 024, 026, 032 | Não iniciada |
| 3 — Estrutura e desempenho | ATL-004 (extração em processo separado), 013, 014, 017, 018, 019, 027, 028 | Não iniciada |

- [ ] Fase 0 validada no app real (roteiros em `TESTING.md` §4)
- [ ] **ATL-011 resolvido: bloqueia a próxima publicação**
- [ ] ATL-032: liberar o espaço da cópia gerenciada do PDF após a exclusão definitiva (sem tocar no original nem em arquivos compartilhados)

## ATLAS 0.5.2.5 — Intelligence & Stability Hotfix (semver instalador 0.5.8) — implementada, não validada

- [x] Recuperação por relevância com limiar e foco de disciplina (ATL-036)
- [x] Intenções e profundidade; "Explique…" não é follow-up (ATL-034)
- [x] Contexto da conversa: exemplo, aprofundar, comparar, trocar de assunto (ATL-037)
- [x] Markdown + LaTeX como formato interno; HTML convertido e nunca executado (ATL-035, ATL-008, ATL-025)
- [x] Pergunta visível na hora + fontes por resposta (ATL-023)
- [x] Busca em PDFs sem acentos e por relevância (ATL-018, parcial)
- [ ] Validação no app real com o acervo do usuário (`TESTING.md` §4b)
- [ ] Revisão do Cursor e do Codex

## ATLAS 0.5.2.6 — Study Flow & Stability (semver instalador 0.5.9) — implementada, não validada

- [x] Atualizações: versão real do executável e mensagens honestas (ATL-011, ATL-041)
- [x] Dúvidas interativas: abrir, perguntar à IATLAS sem envio automático, remover marcação (ATL-040)
- [x] Anterior/próximo e Voltar à unidade pela ordem acadêmica
- [x] Ferramentas › Cálculos (matemática, eletrônica, eletricidade, física, química, conversões) — local, sem IA
- [x] Materiais relacionados (exercícios, flashcards, mapas) e importação atlas-ai-v1 com referências locais
- [x] Sessões de exercícios e flashcards com resultado e próximos passos; domínio automático no host
- [x] Estabilidade: migrações atômicas (ATL-017), trava do extrator de PDF (ATL-039)
- [~] ATL-038: causa provável corrigida; confirmar com o acervo real
- [ ] Revisão do Codex e do Cursor
- [ ] Validação no app real (`TESTING.md` §4c)
- [ ] Publicação (Cursor, só depois da validação)

## IATLAS 0.6.0 — planejamento (não iniciado)

Objetivo: a IATLAS deixa de só **recuperar** trechos e passa a **organizar explicações** a partir do acervo do usuário,
continuando **local** e **sem serviços externos obrigatórios**. Cada item precisa de desenho técnico aprovado antes de começar.

- [ ] **Assimilação contextual:** entender a pergunta em relação ao que o usuário está estudando (conteúdo aberto, unidade, sessão recente)
- [ ] **Recuperação melhor:** índice local (FTS5 ou termos, ATL-018), sinônimos acadêmicos, trechos com contexto vizinho
- [ ] **Relacionamento entre conceitos:** usar as relações entre materiais (0.5.2.6) e pré-requisitos para encadear explicações
- [ ] **Explicações progressivas:** do essencial ao detalhe, com o usuário pedindo para aprofundar
- [ ] **Exemplos contextualizados:** priorizar exemplos e exercícios do próprio acervo
- [ ] **Adaptação ao nível:** usar o domínio (Não iniciado → Dominado) e os erros recentes para ajustar a explicação
- [ ] **Recuperar × organizar:** separar "o que os materiais dizem" (citado) de "como a IATLAS organizou" (sem inventar fatos)
- [ ] **Anotações e PDFs:** entender melhor a estrutura (títulos, fórmulas, tabelas, páginas) das anotações e dos PDFs processados
- [ ] **Lacunas de conhecimento:** apontar pré-requisitos não estudados e dúvidas em aberto ligadas ao tema
- [ ] **Respostas fundamentadas:** toda afirmação com fonte (disciplina › unidade › conteúdo ou documento e página); sem fonte, dizer que não encontrou
- [ ] **Restrições:** tudo offline; modelos neurais locais só com autorização explícita do usuário (download e hardware); GPT/Claude continuam opcionais e separados

## Família 0.5.x (planejado — 0.5.3 Knowledge Graph suspenso até estabilidade)

### 0.5.3 — Knowledge Graph
Relações acadêmicas, mapas gerados — **não iniciar enquanto 0.5.2.1 não for validada**

### 0.5.4 — Academic Memory
Memória avançada, erros inteligentes

### 0.5.5 — Academic Tools
Geração de exercícios/simulados/flashcards

### 0.5.6 — Foundation Refinement
PDF avançado, projetos, desempenho, segurança, acessibilidade

## IATLAS — diretrizes (permanentes)

Conhecimento fechado no acervo do usuário. Sem internet. Sem inventar fontes. GPT/Claude separados e sem acervo automático.

## Entregue até 0.4.5

Núcleo desktop, aprendizado ativo, biblioteca PDF, mapas, calculadora, gráficos, conversor, navegação reorganizada.
