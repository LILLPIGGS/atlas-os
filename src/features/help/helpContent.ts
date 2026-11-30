export interface HelpTutorial {
  id: string;
  title: string;
  category: string;
  summary: string;
  route?: string;
  guideId?: string;
  sections: {
    heading: string;
    body: string;
  }[];
}

export const HELP_CATEGORIES = [
  "Primeiros passos",
  "Acadêmico",
  "Estudos",
  "Painel e widgets",
  "Flashcards",
  "Estatísticas",
  "Central de IA",
  "Dados e atualizações",
  "Problemas comuns",
] as const;

export const HELP_TUTORIALS: HelpTutorial[] = [
  {
    id: "getting-started",
    title: "Primeiros passos no Atlas",
    category: "Primeiros passos",
    summary: "Como começar a usar o Atlas do zero.",
    route: "/academic",
    sections: [
      {
        heading: "O que é",
        body: "O Atlas é um sistema pessoal de aprendizado offline que organiza disciplinas, conteúdos, exercícios, planejamento e revisão.",
      },
      {
        heading: "Para que serve",
        body: "Centralizar sua vida acadêmica em um só lugar, com dados locais e identidade visual estável.",
      },
      {
        heading: "Quando usar",
        body: "No início de um semestre, ao montar um plano de estudos ou quando quiser acompanhar domínio de conteúdos.",
      },
      {
        heading: "Onde encontrar",
        body: "Abra Acadêmico na barra lateral para cadastrar cursos e disciplinas. O Painel resume o estado atual.",
      },
      {
        heading: "Passo a passo",
        body: "1) Crie um curso em Acadêmico. 2) Adicione disciplinas. 3) Cadastre conteúdos. 4) Personalize o painel. 5) Faça um backup.",
      },
      {
        heading: "Exemplo",
        body: "Curso “Engenharia 2026” → disciplina “Cálculo II” → conteúdo “Integrais definidas”.",
      },
      {
        heading: "Erros comuns",
        body: "Começar só pelo Dashboard sem dados: o painel fica vazio até haver disciplinas e conteúdos.",
      },
      {
        heading: "Dicas",
        body: "Use a pesquisa global (Ctrl+K) para saltar entre conteúdos. Ative o tema claro/escuro em Configurações.",
      },
    ],
  },
  {
    id: "subjects",
    title: "Como cadastrar disciplinas",
    category: "Acadêmico",
    summary: "Crie e organize disciplinas dentro de um curso.",
    route: "/academic",
    sections: [
      {
        heading: "O que é",
        body: "Disciplinas são unidades acadêmicas (ex.: Física I) ligadas a um curso.",
      },
      {
        heading: "Passo a passo",
        body: "Em Acadêmico, selecione ou crie um curso → Nova disciplina → preencha nome, código, professor e cor.",
      },
      {
        heading: "Erros comuns",
        body: "Excluir uma disciplina remove conteúdos associados. Prefira arquivar o curso se for temporário.",
      },
      {
        heading: "Dicas",
        body: "Use cores distintas para reconhecer disciplinas no painel e no calendário de avaliações.",
      },
    ],
  },
  {
    id: "contents",
    title: "Como cadastrar conteúdos",
    category: "Acadêmico",
    summary: "Tópicos de estudo com domínio, notas e fórmulas.",
    route: "/study",
    sections: [
      {
        heading: "O que é",
        body: "Conteúdos são tópicos (ex.: “Teorema de Green”) com notas Markdown, fórmulas e nível de domínio.",
      },
      {
        heading: "Passo a passo",
        body: "Abra a disciplina → Novo conteúdo → defina título, dificuldade e mastery. Edite notas na Central de estudos.",
      },
      {
        heading: "Exemplo",
        body: "Conteúdo “Derivadas parciais” com mastery “estudando” e fórmulas em LaTeX ($\\\\partial f / \\\\partial x$).",
      },
    ],
  },
  {
    id: "organize",
    title: "Como organizar os estudos",
    category: "Estudos",
    summary: "Unidades, prioridade e domínio.",
    route: "/study",
    sections: [
      {
        heading: "Quando usar",
        body: "Quando a lista de tópicos cresce e você precisa priorizar o que estudar primeiro.",
      },
      {
        heading: "Passo a passo",
        body: "Ajuste prioridade e mastery em cada conteúdo. Use “Revisões recomendadas” no painel para o próximo reforço.",
      },
    ],
  },
  {
    id: "planning",
    title: "Como utilizar o planejamento",
    category: "Estudos",
    summary: "Tarefas, metas e planos de estudo.",
    route: "/planning",
    sections: [
      {
        heading: "O que é",
        body: "O módulo de Planejamento reúne tarefas, metas e planos com distribuição automática de conteúdos até uma data.",
      },
      {
        heading: "Passo a passo",
        body: "Crie tarefas com prazo → defina metas com progresso → gere um plano de estudo e redistribua se necessário.",
      },
    ],
  },
  {
    id: "notes",
    title: "Como criar anotações",
    category: "Estudos",
    summary: "Markdown, LaTeX e autosave nos conteúdos.",
    route: "/study",
    sections: [
      {
        heading: "Passo a passo",
        body: "Abra um conteúdo na Central de estudos → edite notas, resumo, fórmulas e exemplos. O salvamento é automático.",
      },
      {
        heading: "Dicas",
        body: "Use blocos $$ para equações em destaque. Exporte notas em Markdown pelo Backup.",
      },
    ],
  },
  {
    id: "exercises",
    title: "Como utilizar o banco de exercícios",
    category: "Estudos",
    summary: "Cadastre questões e registre tentativas.",
    route: "/exercises",
    sections: [
      {
        heading: "Passo a passo",
        body: "Em Exercícios, crie questões (objetiva/discursiva) → abra a questão → registre sua tentativa e consulte a resolução.",
      },
      {
        heading: "Erros comuns",
        body: "Sem tentativas, as estatísticas de acerto ficam vazias — isso é esperado.",
      },
    ],
  },
  {
    id: "progress",
    title: "Como registrar meu progresso",
    category: "Estudos",
    summary: "Mastery, tentativas e revisões.",
    route: "/study",
    sections: [
      {
        heading: "Passo a passo",
        body: "Atualize o domínio do conteúdo (não iniciado → dominado). Resolva exercícios. Revise flashcards. As estatísticas leem esses dados.",
      },
    ],
  },
  {
    id: "dashboard-customize",
    title: "Como personalizar o dashboard",
    category: "Painel e widgets",
    summary: "Modo de edição do painel.",
    route: "/",
    guideId: "widgets",
    sections: [
      {
        heading: "O que é",
        body: "O painel exibe widgets com dados reais. O modo de edição evita poluir a interface no uso diário.",
      },
      {
        heading: "Passo a passo",
        body: "Clique em Personalizar painel → arraste para reordenar → redimensione → abra a biblioteca para adicionar → Concluir edição.",
      },
      {
        heading: "Dicas",
        body: "Preferências são salvas automaticamente. Remover um widget não apaga dados acadêmicos.",
      },
    ],
  },
  {
    id: "widgets-add-remove",
    title: "Como adicionar e remover widgets",
    category: "Painel e widgets",
    summary: "Biblioteca visual e restauração.",
    route: "/",
    guideId: "widgets",
    sections: [
      {
        heading: "Passo a passo",
        body: "No modo edição, abra Adicionar widget → escolha na biblioteca → para remover, use Remover (o widget pode ser restaurado depois).",
      },
    ],
  },
  {
    id: "widgets-custom",
    title: "Como criar widgets personalizados",
    category: "Painel e widgets",
    summary: "Blocos seguros sem código arbitrário.",
    route: "/",
    sections: [
      {
        heading: "O que é",
        body: "Widgets criados por configuração visual (notas, tarefas, contagem regressiva, links, progresso, metas).",
      },
      {
        heading: "Passo a passo",
        body: "Personalizar painel → Criar widget personalizado → nome, ícone, cor, tipo e tamanho → Adicionar.",
      },
      {
        heading: "Segurança",
        body: "Não há execução de código: apenas configuração estruturada e dados do Atlas.",
      },
    ],
  },
  {
    id: "flashcards",
    title: "Como utilizar os flashcards",
    category: "Flashcards",
    summary: "Baralhos, cartões e importação.",
    route: "/flashcards",
    sections: [
      {
        heading: "Passo a passo",
        body: "Crie um baralho → adicione cartões (frente/verso Markdown) → revise com as quatro classificações → importe JSON da IA se quiser.",
      },
      {
        heading: "Exemplo",
        body: "Frente: “Defina integral definida”. Verso: enunciado formal + exemplo.",
      },
    ],
  },
  {
    id: "spaced-repetition",
    title: "Como funciona a repetição espaçada",
    category: "Flashcards",
    summary: "SM-2: Errei, Difícil, Bom, Fácil.",
    route: "/flashcards",
    sections: [
      {
        heading: "O que é",
        body: "O Atlas usa SM-2: cada classificação ajusta intervalo e fator de facilidade do cartão.",
      },
      {
        heading: "Quando usar",
        body: "Diariamente, revise só os cartões vencidos — a qualidade importa mais que a quantidade.",
      },
      {
        heading: "Erros comuns",
        body: "Marcar tudo como Fácil acelera intervalos demais. Seja honesto na classificação.",
      },
    ],
  },
  {
    id: "stats",
    title: "Como interpretar as estatísticas",
    category: "Estatísticas",
    summary: "Indicadores reais, sem dados inventados.",
    route: "/stats",
    sections: [
      {
        heading: "O que é",
        body: "A página agrega domínio, exercícios, flashcards e metas com filtros por período e disciplina.",
      },
      {
        heading: "Dicas",
        body: "Use gráficos vazios como sinal de onde começar — não como cobrança.",
      },
    ],
  },
  {
    id: "ai-hub",
    title: "Como utilizar a Central de IA",
    category: "Central de IA",
    summary: "Fluxo manual com Claude ou ChatGPT.",
    route: "/ai",
    sections: [
      {
        heading: "Fluxo",
        body: "1) Escolha o modelo. 2) Preencha disciplina/conteúdo. 3) Copie o prompt. 4) Envie ao Claude/ChatGPT. 5) Cole o JSON. 6) Pré-visualize. 7) Confirme.",
      },
      {
        heading: "Limitações",
        body: "Não há API paga embutida: a integração é manual e offline após a importação.",
      },
    ],
  },
  {
    id: "import",
    title: "Como importar materiais",
    category: "Central de IA",
    summary: "Formato atlas-ai-v1.",
    route: "/ai",
    sections: [
      {
        heading: "Passo a passo",
        body: "Cole o JSON (ou bloco ```json) → Validar e pré-visualizar → Confirmar importação. Flashcards criam um baralho “Importação IA”.",
      },
      {
        heading: "Erros comuns",
        body: "JSON inválido ou format diferente de atlas-ai-v1. Copie as instruções do formato na própria Central de IA.",
      },
    ],
  },
  {
    id: "export",
    title: "Como exportar informações",
    category: "Dados e atualizações",
    summary: "JSON, CSV e Markdown.",
    route: "/backup",
    sections: [
      {
        heading: "Passo a passo",
        body: "Em Backup, exporte JSON completo, notas Markdown ou CSV de tabelas selecionadas.",
      },
    ],
  },
  {
    id: "backup",
    title: "Como criar backups",
    category: "Dados e atualizações",
    summary: "Cópia do banco SQLite.",
    route: "/backup",
    sections: [
      {
        heading: "Passo a passo",
        body: "Abra Backup → Criar backup. Guarde o arquivo em local seguro (nuvem pessoal ou disco externo).",
      },
    ],
  },
  {
    id: "restore",
    title: "Como restaurar backups",
    category: "Dados e atualizações",
    summary: "Recuperar um .db anterior.",
    route: "/backup",
    sections: [
      {
        heading: "Passo a passo",
        body: "Use Restaurar no módulo Backup e selecione o arquivo. Reinicie se solicitado. Faça backup antes de restaurar.",
      },
      {
        heading: "Erros comuns",
        body: "Restaurar um arquivo corrompido ou de outra versão sem migração — o Atlas tenta migrar schemas versionados.",
      },
    ],
  },
  {
    id: "updates",
    title: "Como atualizar o Atlas",
    category: "Dados e atualizações",
    summary: "Atualizador integrado (Tauri Updater).",
    route: "/settings",
    sections: [
      {
        heading: "Passo a passo",
        body: "Configurações → Atualizações → Verificar → Baixar e instalar → Reiniciar. Dados em AppData são preservados.",
      },
      {
        heading: "Pré-requisito",
        body: "É necessário haver um GitHub Release assinado publicado. Veja docs/UPDATES.md se a verificação indicar configuração pendente.",
      },
    ],
  },
  {
    id: "troubleshooting",
    title: "Como resolver problemas comuns",
    category: "Problemas comuns",
    summary: "Painel vazio, importação falha, tema, atualização.",
    sections: [
      {
        heading: "Painel vazio",
        body: "Cadastre disciplinas/conteúdos ou importe pela Central de IA.",
      },
      {
        heading: "Importação rejeitada",
        body: "Valide o JSON; confirme format atlas-ai-v1 e version 1.",
      },
      {
        heading: "Atualização indisponível",
        body: "Sem release publicado o verificador mostra o guia de configuração única — isso é esperado.",
      },
      {
        heading: "Dados sumiram?",
        body: "No desktop os dados ficam em AppData (com.atlas.pls), não na pasta do instalador. Não reinstale apagando AppData.",
      },
    ],
  },
];

export const FAQ = [
  {
    q: "O Atlas precisa de internet?",
    a: "Não para estudar. Só a verificação/download de atualizações e o uso externo de Claude/ChatGPT precisam de rede.",
  },
  {
    q: "Onde ficam meus dados?",
    a: "No aplicativo desktop, em um banco SQLite na pasta de dados do app (AppData no Windows).",
  },
  {
    q: "Remover um widget apaga conteúdos?",
    a: "Não. Widgets só exibem dados; a remoção altera apenas o layout.",
  },
  {
    q: "Posso usar APIs oficiais de IA?",
    a: "Ainda não. A Central de IA é manual por design. Integrações oficiais estão no roadmap.",
  },
];
