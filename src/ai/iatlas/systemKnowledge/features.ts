export type FeatureDesc = {
  id: string;
  title: string;
  description: string;
  route: string;
  status: "implemented" | "validated" | "planned" | "known_issue";
};

export const FEATURE_MAP: FeatureDesc[] = [
  {
    id: "academic",
    title: "Área Acadêmico",
    description:
      "Cadastre cursos, disciplinas, unidades e conteúdos. Hierarquia usada pelo IATLAS para escopo e listagens.",
    route: "/academic",
    status: "validated",
  },
  {
    id: "study-center",
    title: "Central de Estudos",
    description:
      "Ambiente unificado para anotações, dúvidas, exercícios, erros, simulados e flashcards, com filtros acadêmicos.",
    route: "/study",
    status: "validated",
  },
  {
    id: "library",
    title: "Biblioteca e PDFs",
    description:
      "Importe PDFs locais ou links. Use Processar IATLAS para extrair texto e indexar. Sem processar, a IA não lê o arquivo.",
    route: "/library",
    status: "implemented",
  },
  {
    id: "ai-hub",
    title: "Central de IA",
    description:
      "Chat com IATLAS (acervo local), GPT e Claude (API). Conversas com histórico e títulos renomeáveis.",
    route: "/ai",
    status: "implemented",
  },
  {
    id: "help",
    title: "Central de Dúvidas / Ajuda",
    description:
      "Tutoriais oficiais do Atlas em Configurações → Ajuda. O IATLAS consulta essa mesma fonte estruturada.",
    route: "/settings/help",
    status: "validated",
  },
  {
    id: "updates",
    title: "Atualizações",
    description:
      "Preferências → Atualizações verifica o GitHub Releases (latest.json). Também há Novidades e changelog.",
    route: "/settings",
    status: "implemented",
  },
  {
    id: "tools",
    title: "Ferramentas",
    description: "Calculadora científica, conversor, gráficos e utilitários de estudo.",
    route: "/tools",
    status: "validated",
  },
  {
    id: "mindmaps",
    title: "Mapas mentais",
    description: "Editor de mapas com conexões, zoom e layouts.",
    route: "/mindmaps",
    status: "validated",
  },
  {
    id: "backup",
    title: "Backup",
    description:
      "Exportação/restauração local. Credenciais de API não entram no backup acadêmico.",
    route: "/settings",
    status: "validated",
  },
];
