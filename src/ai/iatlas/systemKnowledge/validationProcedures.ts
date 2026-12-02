export type ValidationProcedure = {
  id: string;
  title: string;
  route?: string;
  steps: string[];
};

export const VALIDATION_PROCEDURES: ValidationProcedure[] = [
  {
    id: "pdf-process",
    title: "Como testar a leitura de PDFs",
    route: "/library",
    steps: [
      "Abra Biblioteca e adicione o PDF (arquivo local).",
      "Clique em Processar IATLAS (OCR fica desligado por padrão; ligue só se precisar).",
      "Aguarde o status: completed, partial ou failed — o app não deve fechar.",
      "Confira o badge IATLAS com páginas indexadas.",
      "Na Central de IA (IATLAS), pergunte algo que só exista nesse PDF.",
      "A resposta deve citar o nome do documento e a página, se indexado.",
      "Se falhar, a mensagem deve ser clara e o arquivo original continua na Biblioteca.",
    ],
  },
  {
    id: "hybrid-search",
    title: "Como testar busca semântica / híbrida",
    route: "/ai",
    steps: [
      "Processe ao menos um PDF e tenha anotações em um conteúdo.",
      "Pergunte ao IATLAS com termos parafrásticos (não só a palavra exata).",
      "Verifique se as fontes apontam para documento/página ou conteúdo certo.",
      "Pergunte algo fora do acervo — a IA deve admitir que não tem a informação.",
    ],
  },
  {
    id: "system-awareness",
    title: "Como testar conhecimento do Atlas",
    route: "/ai",
    steps: [
      "Pergunte: O que você consegue fazer?",
      "Pergunte: Como adiciono um PDF?",
      "Pergunte: O que mudou na 0.5.2?",
      "Confira se a versão citada bate com Configurações → Preferências.",
      "Pergunte algo planejado (ex.: knowledge graph) — deve dizer que ainda não está disponível.",
    ],
  },
  {
    id: "rename-chat",
    title: "Como testar renomear conversas",
    route: "/ai",
    steps: [
      "Na barra lateral do chat, use o ícone de lápis na conversa.",
      "Digite um título, confirme com Enter (Esc cancela).",
      "Feche e reabra o Atlas — o título deve permanecer.",
      "Envie novas mensagens — o título personalizado não deve ser sobrescrito.",
    ],
  },
  {
    id: "version-check",
    title: "Como verificar se a atualização funcionou",
    route: "/settings",
    steps: [
      "Em Preferências, confira Versão instalada = 0.5.2.",
      "Abra Novidades e veja a entrada 0.5.2.",
      "Pergunte ao IATLAS a versão atual e o que mudou.",
      "Não confie só no changelog do GitHub: o instalador precisa ser o da tag v0.5.2.",
    ],
  },
];
