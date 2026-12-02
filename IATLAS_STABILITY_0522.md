# IATLAS Stability 0.5.2.2

Suspende roadmap. Foco: não derrubar o app no Processar/Abrir/Chat.

## Causas reais
- Processar no WebView (pdf.js/OCR) → OOM/abort
- Abrir PDF via `read_library_file` + pdf.js → mesmo padrão
- Chat: side-effects + KaTeX streaming + sem boundary de app
- UI mentia versão (hardcode 0.5.1)

## Correções
Ver `CHANGELOG.md` e relatório em store `internal/atlas-0522-stability-report.md`.
