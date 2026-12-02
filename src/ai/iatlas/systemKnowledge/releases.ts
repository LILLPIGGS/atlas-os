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
    version: "0.5.2",
    name: "Knowledge Engine & System Awareness",
    highlights: [
      "Busca híbrida + embeddings locais e indexação incremental",
      "System Awareness + Central de Dúvidas + changelog para o IATLAS",
      "Procedimentos de validação guiados",
      "Renomear conversas com título personalizado protegido",
    ],
    fixes: [
      "Crash ao Processar IATLAS em PDFs acadêmicos (OCR em cascata / OOM no WebView)",
      "Processamento falha com mensagem clara e documento original preservado",
      "OCR limitado e opt-in",
    ],
    pending: [
      "Validação manual do usuário no Windows com o PDF de Química",
      "Confirmar updater apontando Latest para 0.5.2 (evitar tag security concorrente)",
    ],
    validationStatus: "user_pending",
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
    id: "053",
    version: "0.5.3",
    title: "Knowledge Graph",
    body: "Relações acadêmicas e mapas gerados — ainda não disponível.",
  },
  {
    id: "054",
    version: "0.5.4",
    title: "Academic Memory",
    body: "Memória acadêmica avançada — ainda não disponível.",
  },
  {
    id: "055",
    version: "0.5.5",
    title: "Academic AI Tools",
    body: "Geração de exercícios/simulados/flashcards pela IA — ainda não disponível.",
  },
];
