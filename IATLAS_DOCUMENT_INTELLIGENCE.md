# IATLAS — Document Intelligence & Refinement (0.5.1)

> Continuação em **0.5.2**: ver `IATLAS_KNOWLEDGE_ENGINE.md` (crash OCR corrigido, embeddings/híbrido, System Awareness).

## Arquitetura

| Componente | Papel em 0.5.1 |
|------------|----------------|
| Conversation Engine | Intenções (social, listagens, resumo, follow-up, docs) |
| Knowledge Engine | Recuperação acadêmica + hits documentais |
| Reasoning (local) | Respostas naturais determinísticas sem API |
| Document Engine | Orquestra processar PDF → índice |
| pdfProcessor | pdf.js (texto) + tesseract.js opcional (OCR local) |
| Source Validation | Só fontes do bundle recuperado |
| Security | Preserva 0.5.0.1; docs tratados como dados |

## Conversation Engine

Classifica a pergunta antes de recuperar dados. Cumprimentos/agradecimentos **não** disparam busca. Follow-ups usam a última lista do assistente (“o segundo”).

## Document Engine

1. Usuário clica **Processar IATLAS** na Biblioteca.  
2. Bytes do PDF lidos só de `app_data/library`.  
3. Cada página: `getTextContent`; se pobre, OCR local opcional.  
4. Segmentos gravados em SQLite (`document_pages` / `document_segments` / jobs).  
5. IATLAS busca com LIKE parametrizado (sem embeddings — 0.5.2).

## OCR

- Biblioteca: `tesseract.js` (WASM no dispositivo).  
- Idiomas: `por+eng`.  
- Não envia imagens a APIs externas na configuração padrão.  
- Primeira execução pode baixar dados de idioma do pacote npm; documente ambiente offline se necessário.  
- Manuscritos/fórmulas/gráficos: qualidade **não** garantida.

## Capacidades sem API / offline

- Cumprimentos e meta  
- Listar disciplinas/unidades/conteúdos  
- Em estudo vs cadastrado  
- Resumos extrativos de anotações  
- Busca em PDFs já indexados  

## Capacidades com motor externo (opcional)

- Reformulação generativa do contexto recuperado, se o usuário autorizar e configurar chave (Security Patch).

## Limitações

- Sem embeddings/vetores (0.5.2)  
- Sem grafo (0.5.3) / memória acadêmica avançada (0.5.4)  
- OCR best-effort  
- Cancelamento AbortSignal no proxy Rust externo ainda residual  

## Dependências novas

- `tesseract.js`  
- Migração `008_phase51.sql`  

## Segurança

Preserva cofre de API keys, proxy Tauri, path confinement da biblioteca, redação de logs (`SECURITY_AUDIT.md`).

## Testes locais (dev)

```bash
npm test
npm run lint
cargo check --manifest-path src-tauri/Cargo.toml
```

Casos manuais: Olá; disciplinas cadastradas vs em estudo; processar PDF; perguntar trecho; remover PDF e confirmar índice limpo.

## Próximo (não iniciar sem autorização)

0.5.2 — Knowledge Engine (embeddings / busca semântica).
