# IATLAS — documentação interna (0.5.2.5)

A IATLAS é a assistente **local e offline** do Atlas. Ela **não é um modelo de linguagem**: não gera texto novo.
Ela encontra, nos materiais do usuário, os trechos que respondem à pergunta e os organiza numa resposta.
GPT e Claude são assistentes separados e opcionais. Eles só recebem o acervo se o usuário configurar o
`iatlasEngine` externo e permitir `allowExternalReasoning`.

## Fluxo de uma pergunta

```
ChatPanel.send ──► orchestrator.runAssistantTurn
                     │
                     ├─ conversationEngine.classifyIntent   (intenção + profundidade)
                     ├─ knowledgeEngine.retrieve            (monta o RetrievedBundle)
                     │     ├─ intenções de sistema/listagem → fluxo estruturado (catálogo, listas, versão)
                     │     └─ intenções acadêmicas → buildAcademicPlan
                     │           ├─ dialogue.resolveTurnTopics    (tema do turno, follow-up, troca de assunto)
                     │           ├─ loadAcademicPassages          (conteúdos → passages, por disciplina)
                     │           ├─ loadDocumentPassages          (PDFs → search_document_segments no Rust)
                     │           └─ retrieval.rankPassages        (BM25F + limiares + foco de disciplina)
                     └─ localReasoner.answer
                           └─ composer.composeAcademicAnswer      (Markdown final + fontes usadas)
```

## Módulos (`src/ai/iatlas/`)

| Arquivo | Responsabilidade |
|---|---|
| `text/ptText.ts` | Normalização do português: `fold` (sem acentos), stopwords, palavras do pedido ("explique", "um pouco"…), radical leve (`stemPt`), `topicTerms`, `splitSentences` (protege fórmulas e abreviações) |
| `conversationEngine.ts` | `classifyIntent`: saudação, ajuda do Atlas (só com vocabulário do Atlas), listagens, `define`, `explain`, `example`, `compare`, `summarize`, `deepen`, follow-up; `detectDepth` (breve/normal/detalhada) |
| `dialogue.ts` | Tema do turno a partir da pergunta e das últimas 8 mensagens do usuário; anáforas ("isso", "e o…"); comparação "X e Y"; troca de assunto. Nomes de disciplina não viram termos do tema |
| `passages.ts` | Corta conteúdos em trechos de até 900 caracteres, por seção Markdown, com metadados (disciplina, unidade, conteúdo, campo, página). PDFs são sanitizados (HTML → texto, hifenização) |
| `retrieval.ts` | Peso dos termos (IDF; genéricos ×0,4; qualificadores; posição; termo ausente do acervo), BM25F (título pesa mais), cobertura ponderada mínima 0,5, limiar relativo 0,2 do melhor, foco na disciplina dominante + alternativas (ambiguidade), deduplicação por Jaccard |
| `composer.ts` | Escolhe frases: definição, continuação, exemplo e relação, com orçamento por profundidade. Modos: explicar, exemplo, comparar, resumir, aprofundar (sem repetir a resposta anterior). Quando nada passa do limiar: "Não encontrei…" + material mais próximo |
| `knowledgeEngine.ts` | Orquestra a recuperação; erros por disciplina/PDF não derrubam a resposta |
| `localReasoner.ts` | Respostas de sistema e acadêmicas; as fontes são **só** os trechos efetivamente usados |

Rust: `src-tauri/src/commands/document_search.rs`: BM25 sobre `document_segments`, sem acentos, termos como
prefixo, só documentos fora da Lixeira, filtro opcional por disciplina. Somente leitura.

## Formato das mensagens

- **Formato interno único: Markdown + LaTeX** (`$…$` e `$$…$$`).
- Anotações do editor (HTML do TipTap) passam por `src/lib/richText.ts` (`richTextToMarkdown`) antes de entrar
  em trechos ou respostas.
- O `SafeMarkdown` chama `normalizeMessageMarkdown`: mensagens antigas com HTML são convertidas na exibição,
  sem tocar em blocos de código (exemplos de HTML continuam aparecendo como código).
- **Nenhum HTML é executado:** `react-markdown` sem `rehype-raw`; o parser descarta `script`, `style`, `iframe`,
  `object`, `embed`, `svg`… com o conteúdo; links só `http(s)`.

## Regras que não podem mudar sem decisão do usuário

1. Offline por padrão; nada sai do computador sem o usuário habilitar um provedor externo.
2. Não inventar: toda frase da resposta acadêmica vem de um trecho recuperado, e as fontes listadas são as usadas.
3. Dizer quando não encontrou, em vez de responder com o material "mais parecido" de outro assunto.
4. Modelos pesados (embeddings neurais, LLM local) exigem apresentar impacto (download, RAM, CPU) e autorização.

## Pedidos de busca em PDF (ATL-053, 0.5.2.6)

`ptText.topicTerms` ignora as palavras de pedido ("busque", "procure", "encontre", "localize", "pesquise", "pdf",
"pdfs" e flexões). Quando a pergunta tem uma fonte ou um verbo de busca seguido de um marcador de assunto
("sobre", "acerca de", "a respeito de", "que fala/trata/menciona/aborda/explica"), só o que vem depois do
marcador é assunto. Antes, "Busque no meu PDF a frase sobre polaridade sintetica" virava a consulta
`busqu pdf fras polar sintet`. Os termos do pedido não existem no PDF e derrubavam a cobertura abaixo de
`MIN_COVERAGE` (0,5). Os limiares de `retrieval.ts` **não** mudaram. Sem assunto depois do marcador, a IATLAS
continua sem responder com o material (não inventa). Testes: `src/ai/iatlas/atl053.pdfQuery.test.ts`.

## Limitações conhecidas (0.5.2.5)

- **Busca por palavras, não por significado:** sinônimos que não aparecem nos materiais não são encontrados
  (ex.: perguntar "afinidade eletrônica" quando a anotação só diz "eletronegatividade").
- **Respostas extrativas:** a qualidade depende de as anotações terem frases de definição/exemplo claras.
  Anotações em tópicos soltos geram respostas em tópicos.
- **Desempenho:** cada pergunta acadêmica lista os conteúdos de cada disciplina (uma chamada IPC por disciplina,
  ATL-019) e lê todos os trechos de PDF ativos no Rust (ATL-018 parcial, sem índice).
- Os vetores por hash da 0.5.2 (`knowledge_vectors`, ATL-013) não são usados pelo fluxo acadêmico.

## Evolução possível (precisa de autorização)

| Opção | Ganho | Custo |
|---|---|---|
| Índice FTS5 para `document_segments` | Busca em PDFs sem ler tudo | Migração de banco (precisa ser atômica, ver ATL-017) |
| Embeddings neurais locais (ex.: modelo multilíngue pequeno via ONNX) | Busca por significado/sinônimos | Download de dezenas a centenas de MB, RAM, tempo de indexação |
| LLM local | Explicações redigidas | Download de GB, hardware, risco de inventar (exige verificação de fontes) |

## Testes

- `src/ai/iatlas/iatlas.functional.test.ts`: 24 testes de ponta a ponta via `runAssistantTurn`, com o acervo
  sintético `__fixtures__/academicCorpus.ts` (Química, Português e Matemática, com armadilhas de palavras em comum).
- `src/lib/richText.test.ts`, `src/components/SafeMarkdown.render.test.tsx`, `src/features/ai-hub/ChatPanel.regression.test.tsx`.
- Rust: `commands::document_search::tests` (6).
