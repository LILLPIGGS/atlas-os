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
