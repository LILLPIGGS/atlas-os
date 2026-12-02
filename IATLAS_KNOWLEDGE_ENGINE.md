# IATLAS 0.5.2 — Knowledge Engine & System Awareness

## Crash PDF (0.5.1) — causa e correção

**Causa identificada:** ao clicar em “Processar IATLAS” com OCR ligado por padrão, PDFs acadêmicos com pouco texto selecionável (fórmulas, figuras de geometria molecular, etc.) disparavam OCR página a página via `tesseract.js` + canvas. O consumo de memória derrubava o WebView Tauri (fechamento inesperado), sem indexar o documento.

**Correção:** OCR **opt-in** e limitado (máx. 3 páginas, escala/pixels limitados), yield entre páginas, `page.cleanup()`, destruição do PDF, `try/catch` global, mensagens de falha e preservação do arquivo original. Extração nativa (pdf.js) permanece o caminho padrão.

## Knowledge Engine

| Peça | Implementação |
|------|----------------|
| Embeddings | Feature hashing TF local (`embeddings.ts`, dim 256) — offline, sem download de modelo |
| Vetores | SQLite `knowledge_vectors` + espelho browser |
| Híbrido | Lexical (segmentos) + cosseno + rerank (`hybridSearch.ts`) |
| Incremental | Ao processar PDF e ao focar conteúdos na recuperação |
| RAG | Só top-k no contexto; cita título + página quando houver |

## System Awareness

Fonte estruturada em `src/ai/iatlas/systemKnowledge/` (features, releases, validações) + bridge para `HELP_TUTORIALS` e `APP_VERSION`. Não é um único prompt estático.

## Testes internos (agente)

- Vitest: embeddings, conversation intents, reasoner, security
- Typecheck / build front
- Validação manual Windows do PDF de Química: **pendente no usuário**

## Limitações

- Embeddings não são um modelo neural grande
- OCR continua limitado de propósito (estabilidade)
- 0.5.3+ (grafo, memória acadêmica, tools gerativas) fora de escopo
