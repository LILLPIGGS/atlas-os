# ATLAS 0.5.2.1 — Relatório de estabilidade

## Causas reais dos crashes

### 1) Processar PDF
- **0.5.1:** OCR (tesseract + canvas) → OOM no WebView.
- **0.5.2:** OCR opt-in não bastou (worker pdf.js / IPC).
- **0.5.2.1 (1ª passagem):** mitigação JS — **ainda crashava** no Processar (confirmado pelo usuário); chat já estável.
- **0.5.2.1 (2ª passagem):** extração **no Rust** (`pdf-extract`), comando `process_library_pdf_host` — WebView não carrega o PDF para indexar; `panic=unwind` + `catch_unwind`.

### 2) Chat IATLAS após falha de PDF
- Reindexação de conteúdos **durante** `retrieveAcademicKnowledge` (side-effect perigoso)
- Falhas em busca vetorial/híbrida sem degradação adequada
- **KaTeX** em Markdown incompleto no **streaming** → erro React sem boundary → UI/WebView podia fechar
- **0.5.2.1:** remove side-effect; try/catch no orchestrator; `SafeMarkdown` + streaming em texto puro

## Componentes principais alterados
- `src/ai/iatlas/pdfProcessor.ts`, `src/lib/pdfjs.ts`
- `src/ai/iatlas/knowledgeEngine.ts`, `hybridSearch.ts`, `localReasoner.ts`
- `src/ai/orchestrator.ts`
- `src/components/SafeMarkdown.tsx`, `ChatPanel.tsx`, `Markdown.tsx`
- `src-tauri/src/commands/knowledge.rs` (busca vetorial mais defensiva)

## Testes executados (agente)
- Vitest (suite existente + regressões)
- `tsc --noEmit`
- `cargo check`
- **Não** reproduzido GUI Windows com o PDF de Química neste ambiente

## Validação manual sugerida
1. Preferências → versão **0.5.2.1** (instalador 0.5.3)
2. Biblioteca → Processar IATLAS (OCR desativado) → app **não** fecha; job mostra `[etapa]`
3. Após falha/partial → Central de IA → “Olá” e pergunta simples → app **não** fecha
4. Markdown/fórmulas em resposta final; streaming não deve travar
5. Renomear conversa; reiniciar app; conversas preservadas

## Limitações
- OCR pausado
- Embeddings locais limitados (hashing)
- Roadmap 0.5.3+ suspenso até validação desta hotfix
