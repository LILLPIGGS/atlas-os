/** Notas de versão estruturadas — fonte única para IATLAS (não confundir com “já validado pelo usuário”). */
export type ReleaseNote = {
  version: string;
  name: string;
  highlights: string[];
  fixes?: string[];
  pending?: string[];
  /** implemented = no código; validated = testes automatizados/locais do agente; user_pending = aguarda confirmação do usuário */
  validationStatus: "implemented" | "validated" | "user_pending";
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.5.5",
    name: "Mini Atlas",
    highlights: [
      "Mini Atlas: janela interna flutuante e não modal (botão no topo ou Ctrl+Shift+M) com abas de Anotações, Central de IA, Ferramentas, Fórmulas, Biblioteca, Pesquisa e Exercícios",
      "Mini Atlas usa o mesmo banco e as mesmas regras do Atlas principal: a mesma anotação aberta nos dois é sincronizada na hora dentro deste computador e salva automaticamente",
      "Ações sobre trecho selecionado: anotar em outra anotação com a origem, explicar com a IA (só preenche, não envia), pesquisar, buscar fórmula",
      "Contas Atlas: ficam para a 0.6.0; nesta versão estão desligadas no Atlas normal e só aparecem na edição de testes",
      "Exercícios a partir de vários conteúdos (Central de IA › Somente exercícios): um, vários (selecionar/desmarcar todos) ou todos da disciplina/unidade, até 40 por geração; semestre no caminho quando o curso tem semestres",
      "Quantidade = total da sessão (ou por conteúdo, se escolhido), distribuição equilibrada, exercícios que relacionam conteúdos e trechos do material como referência no prompt atlas-ai-v1",
      "Cada exercício fica ligado a todos os conteúdos que aborda; a lista de exercícios e as sessões filtradas por conteúdo incluem os exercícios vinculados",
      "Estatísticas › Desempenho por conteúdo: conta cada exercício uma vez em cada conteúdo e segue o período escolhido; regras de domínio inalteradas",
          ],
    fixes: [
      "Chaves de IA não ficavam guardadas no cofre do Windows e se perdiam ao fechar o Atlas: agora são gravadas e conferidas (pode ser preciso cadastrá-las uma vez)",
      "Backup podia perder alterações recentes e dois backups no mesmo segundo se sobrescreviam (agora VACUUM INTO, nome único e verificação de integridade)",
      "Restaurar backup com o Atlas aberto podia corromper o banco: a restauração pelo app foi removida e a tela explica o procedimento seguro",
      "“Exportar JSON completo” não incluía PDFs, mapas mentais, conversas da IATLAS e simulados: o botão agora diz o que exporta",
      "Cancelar o diálogo de exportação iniciava um download",
    ],
    validationStatus: "user_pending",
  },
  {
    version: "0.5.4.1",
    name: "Math & Formulas",
    highlights: [
      "Correção da importação atlas-ai-v1: pacotes com exemplos de código (```python …```) dentro dos conteúdos são aceitos",
    ],
    fixes: [
      "JSON válido com bloco de código Markdown nas strings era recusado como \"JSON inválido\" (ATL-062)",
    ],
    validationStatus: "validated",
  },
  {
    version: "0.5.4",
    name: "Math & Formulas",
    highlights: [
      "Fórmulas renderizadas (KaTeX, local) em anotações, resumos, exercícios e alternativas, flashcards, simulados, mapas mentais, dúvidas, registro de erros, prévia de importação, busca e respostas dos assistentes",
      "Aceita $…$, $$…$$, \\(…\\) e \\[…\\]; cifrões de dinheiro (R$ 10,00) e código nunca viram fórmula",
      "Editor: fórmulas renderizadas também nas anotações antigas; clique para ver, copiar ou editar o LaTeX original; botão Fórmula insere em linha ou em destaque",
      "Importação atlas-ai-v1 aceita LaTeX com barra única e mostra uma amostra renderizada; o esquema não mudou",
    ],
    fixes: [
      "Fórmulas apareciam com $, \\frac e \\lim crus (ATL-059)",
      "Alternativas importadas sem id: escolher uma destacava todas e a correção comparava com a primeira (ATL-060)",
      "Cartões do Painel cobriam a lista da busca global (ATL-061)",
    ],
    pending: ["Roteiro manual de fórmulas (TESTING.md §4d): passos 3 e 6–11"],
    validationStatus: "validated",
  },
  {
    version: "0.5.2.6",
    name: "Study Flow & Stability",
    highlights: [
      "Sessões de estudo (exercícios e flashcards) com resultado, itens para rever e próximos passos sem repetição em loop",
      "Regras de domínio no host: erro → Compreendido; Dominado só com sessão do conteúdo completa e sem erros",
      "Menu da dúvida marcada: abrir no Caderno, perguntar à IATLAS (rascunho, sem envio automático) ou remover",
      "Navegação anterior/próximo e Voltar à unidade pela ordem acadêmica",
      "Ferramentas › Cálculos: matemática (integrais, derivadas, somatórios), eletrônica, eletricidade, física, química e conversões — local, sem IA",
      "atlas-ai-v1: referências locais (ref/contentRef), materiais relacionados, âncoras e mapas mentais",
    ],
    fixes: [
      "Tela de atualizações mostrava 0.5.2.2 e 'mais recente' com o 0.5.2.5 instalado (versão fixa no código)",
      "Falha de rede/manifesto na verificação de atualização aparecia como problema de chave de assinatura",
      "Remover uma dúvida tirava também a marcação de outras dúvidas sobrepostas",
      "Migrações do banco agora são atômicas (ATL-017); falso 'outro PDF sendo extraído' (ATL-039)",
      "Importação podia gravar conteúdo numa unidade de outra disciplina, invisível na página da unidade (ATL-038, causa provável)",
    ],
    pending: [
      "Validação manual no app real (roteiro em TESTING.md)",
      "ATL-038: confirmar com o acervo do usuário",
      "Publicação da versão (responsabilidade do Cursor, após revisão do Codex)",
    ],
    validationStatus: "user_pending",
  },
  {
    version: "0.5.2.5",
    name: "Intelligence & Stability Hotfix",
    highlights: [
      "Recuperação por relevância: trechos com disciplina/unidade, BM25, limiar mínimo e foco de disciplina",
      "Respostas montadas a partir das frases que respondem à pergunta (definição, exemplo, relação)",
      "Contexto da conversa: exemplos, aprofundamento, comparação e troca de assunto",
      "Anotações do editor convertidas de HTML para Markdown; mensagens antigas também",
      "Busca em PDFs processados sem diferenciar acentos e ordenada por relevância",
    ],
    fixes: [
      "Resposta com conteúdos de outra disciplina (ex.: eletronegatividade × uso da vírgula)",
      "Tags HTML (<h2>, <p>) aparecendo nas respostas",
      "'Explique…' tratado como follow-up e 'como funciona X' tratado como ajuda do app",
    ],
    pending: [
      "Validação manual no app com o acervo real do usuário",
      "Navegação de unidades que não mostra conteúdos (reservado para 0.5.2.6)",
      "Busca semântica com modelo neural local (exige autorização: download e hardware)",
    ],
    validationStatus: "user_pending",
  },
  {
    version: "0.5.2.2",
    name: "Stability & AI Response Refinement",
    highlights: [
      "Processar IATLAS 100% no host Rust com catch_unwind total",
      "Abrir PDF sem IPC number[] (asset protocol + leitor do sistema)",
      "AppErrorBoundary + SafeMarkdown com reset e math sanitizado",
      "Versão pública correta na UI (sem hardcode 0.5.1)",
    ],
    fixes: [
      "Crash ao Abrir/Processar PDF (pdf.js + bytes via invoke)",
      "Crash de chat pós-PDF (isolamento + boundary)",
      "Rótulo mentiroso 0.5.1 / 0.5.4 no painel de Atualizações",
      "OCR pausado; embeddings vetoriais fora do Processar",
    ],
    pending: [
      "Validação manual Windows: Processar + Abrir + chat após falha",
      "Reativar OCR/embeddings com caminho isolado",
    ],
    validationStatus: "user_pending",
  },
  {
    version: "0.5.2.1",
    name: "Stability (primeira passagem)",
    highlights: [
      "Extração PDF no host; SafeMarkdown; chat sem reindex lateral",
    ],
    fixes: ["Mitigações iniciais Processar/chat"],
    pending: ["Superseded by 0.5.2.2"],
    validationStatus: "implemented",
  },
  {
    version: "0.5.2",
    name: "Knowledge Engine & System Awareness",
    highlights: [
      "Busca híbrida + embeddings locais e indexação incremental",
      "System Awareness + Central de Dúvidas + changelog para o IATLAS",
      "Procedimentos de validação guiados",
      "Renomear conversas com título personalizado protegido",
    ],
    fixes: [
      "Mitigações OCR/OOM (insuficientes sozinhas — ver 0.5.2.1)",
    ],
    pending: ["Substituída pela hotfix 0.5.2.1 para estabilidade"],
    validationStatus: "implemented",
  },
  {
    version: "0.5.1",
    name: "Document Intelligence & IATLAS Refinement",
    highlights: [
      "Conversation Engine mais natural",
      "Extração PDF + índice textual",
      "Fontes com página",
    ],
    fixes: [],
    pending: ["Crash de processamento PDF — corrigido em 0.5.2"],
    validationStatus: "implemented",
  },
  {
    version: "0.5.0.1",
    name: "Security Patch",
    highlights: ["Cofre de API keys", "Proxy host", "Hardening biblioteca/CSP"],
    validationStatus: "validated",
  },
  {
    version: "0.5.0",
    name: "Intelligent Foundation",
    highlights: ["IATLAS Alpha", "Chat multi-assistente", "Diagnóstico"],
    validationStatus: "validated",
  },
];

export const ROADMAP_NEXT = [
  {
    id: "055",
    version: "0.5.5",
    title: "Academic Memory",
    body: "Memória acadêmica avançada — ainda não disponível.",
  },
  {
    id: "056",
    version: "0.5.6",
    title: "Academic AI Tools",
    body: "Geração de exercícios/simulados/flashcards pela IA — ainda não disponível.",
  },
  {
    id: "072",
    version: "0.7.2",
    title: "Knowledge Graph",
    body: "Relações acadêmicas e mapas gerados — ainda não disponível.",
  },
];
