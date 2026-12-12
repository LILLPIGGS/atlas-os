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
  {
    id: "multi-content-exercises",
    title: "Exercícios de vários conteúdos",
    description:
      "Central de IA › Importar materiais › Somente exercícios: escolha um conteúdo, vários (com selecionar/desmarcar todos) ou todos os da disciplina ou unidade. A quantidade é o total da sessão (ou por conteúdo, se escolhido); o prompt pede distribuição equilibrada e exercícios que podem relacionar conteúdos. Cada exercício fica ligado a todos os conteúdos que aborda; Estatísticas › Desempenho por conteúdo conta cada exercício uma vez em cada conteúdo. Quem gera os exercícios é a IA externa (GPT, Claude ou outra) com o prompt atlas-ai-v1; a IATLAS local não cria exercícios.",
    route: "/ai",
    status: "implemented",
  },
  {
    id: "accounts",
    title: "Conta Atlas (opcional)",
    description:
      "Configurações › Minha conta: criar conta, entrar, sair, recuperar a senha. Cada conta tem os próprios dados neste computador; o modo local continua disponível. Ainda não há sincronização entre computadores. Na 0.5.5 a conta está desligada no Atlas normal (sem Minha conta nem login) e só aparece na edição de testes; chega ao Atlas normal na 0.6.0.",
    route: "/settings/account",
    status: "implemented",
  },
  {
    id: "mini-atlas",
    title: "Mini Atlas",
    description:
      "Janela interna flutuante (botão Mini Atlas no topo ou Ctrl+Shift+M) para estudar sem sair da tela atual: anotações de qualquer curso, Central de IA, ferramentas (calculadora, cálculos, gráficos, conversor, constantes), fórmulas, biblioteca, pesquisa e exercícios. Move, redimensiona, minimiza, maximiza e fixa na lateral; abas e posição são lembradas por conta. Usa o mesmo banco do Atlas principal: uma anotação aberta nos dois é a mesma e é salva automaticamente. A sincronização é só dentro deste computador (não é sincronização em nuvem). Mapas mentais e Configurações abrem no Atlas principal.",
    route: "",
    status: "implemented",
  },
];
