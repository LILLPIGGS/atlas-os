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
    id: "academic-hierarchy",
    title: "Hierarquia acadêmica",
    category: "Acadêmico",
    summary: "Curso → Disciplina → Unidade → Conteúdo.",
    route: "/academic",
    sections: [
      {
        heading: "O que é",
        body: "O Atlas organiza o estudo em camadas: curso, disciplina, unidade temática e conteúdo (tópico).",
      },
      {
        heading: "Passo a passo",
        body: "1) Crie um curso. 2) Adicione disciplinas. 3) Crie unidades dentro da disciplina. 4) Cadastre conteúdos em cada unidade (ou avulsos). 5) Abra a unidade em /units para ver progresso e materiais relacionados.",
      },
      {
        heading: "Dicas",
        body: "Na página da disciplina, expanda unidades para ver os tópicos. Clique no nome da unidade para abrir a página completa.",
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
        body: "Conteúdos são tópicos (ex.: “Teorema de Green”) com anotações, resumo, fórmulas, exemplos e nível de domínio.",
      },
      {
        heading: "Passo a passo",
        body: "Abra a disciplina (ou unidade) → Novo conteúdo → defina título, dificuldade e estado de aprendizado. Edite o material na Central de estudos.",
      },
      {
        heading: "Exemplo",
        body: "Conteúdo “Derivadas parciais” com estado “Em estudo” e fórmulas escritas normalmente no editor.",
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
        body: "Agrupe tópicos em unidades. Ajuste prioridade e estado de aprendizado em cada conteúdo. Use “Revisões recomendadas” no painel para o próximo reforço.",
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
    summary: "Editor visual e salvamento automático.",
    route: "/study",
    sections: [
      {
        heading: "Passo a passo",
        body: "Abra um conteúdo na Central de estudos → use o editor visual nas abas Anotações, Resumo, Fórmulas e Exemplos. O salvamento é automático.",
      },
      {
        heading: "Comentário da IA",
        body: "Se o material veio de uma importação, a seção “Comentário da IA” mostra a versão original recolhida — suas edições no editor não são sobrescritas.",
      },
      {
        heading: "Dicas",
        body: "Exporte suas anotações pelo módulo Backup quando quiser uma cópia externa.",
      },
    ],
  },
  {
    id: "visual-editor",
    title: "Editor visual de conteúdo",
    category: "Estudos",
    summary: "Escreva e formate sem se preocupar com sintaxe.",
    route: "/study",
    sections: [
      {
        heading: "O que é",
        body: "O editor visual permite formatar texto, listas, tabelas e fórmulas de forma amigável na página do conteúdo.",
      },
      {
        heading: "Passo a passo",
        body: "Abra um conteúdo → escolha a aba → escreva normalmente. Formatação e fórmulas são salvas automaticamente.",
      },
    ],
  },
  {
    id: "ai-comment",
    title: "Comentário da IA",
    category: "Estudos",
    summary: "Material original importado, separado das suas edições.",
    route: "/study",
    sections: [
      {
        heading: "Quando aparece",
        body: "Após importar um pacote pela Central de IA, cada área (anotações, resumo, etc.) pode ter um comentário da IA com o texto original.",
      },
      {
        heading: "Dicas",
        body: "Use o comentário como referência; edite livremente no editor principal sem medo de perder o original.",
      },
    ],
  },
  {
    id: "exercises",
    title: "Como utilizar o banco de exercícios",
    category: "Estudos",
    summary: "Cadastre questões, selecione em lote e registre tentativas.",
    route: "/exercises",
    sections: [
      {
        heading: "Passo a passo",
        body: "Em Exercícios, crie questões → abra a questão → registre sua tentativa e consulte a resolução.",
      },
      {
        heading: "Exclusão em lote",
        body: "Marque vários exercícios (ou “Selecionar todos”), confirme a exclusão com a contagem, ou use “Excluir todos da disciplina” com o filtro ativo. Itens vão para a Lixeira.",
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
    summary: "Estado de aprendizado, tentativas e revisões.",
    route: "/study",
    sections: [
      {
        heading: "Passo a passo",
        body: "Atualize o estado do conteúdo (não iniciado → dominado). Resolva exercícios. Revise flashcards. As estatísticas leem esses dados.",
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
        body: "Clique em Personalizar painel → arraste para reposicionar → redimensione → abra a biblioteca para adicionar → Concluir edição. Espaços vazios no layout são preservados.",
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
        body: "Crie um baralho → adicione cartões (frente/verso) → revise com as quatro classificações → importe pela Central de IA se quiser.",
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
    summary: "Errei, Difícil, Bom, Fácil.",
    route: "/flashcards",
    sections: [
      {
        heading: "O que é",
        body: "Cada classificação ajusta quando o cartão volta: respostas fáceis alongam o intervalo; erros encurtam.",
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
    id: "study-nav",
    title: "Navegar entre aulas",
    category: "Estudos",
    summary: "Voltar, avançar e salvar progresso.",
    route: "/study",
    sections: [
      {
        heading: "Seta de voltar",
        body: "Use a seta à esquerda no topo das páginas internas. Ela retorna ao contexto anterior (unidade, disciplina ou tela de origem).",
      },
      {
        heading: "Aula anterior / próxima",
        body: "Na Central de Estudos, avance sequencialmente pelos conteúdos da unidade. “Salvar e avançar” grava o material e abre a próxima aula.",
      },
      {
        heading: "Estado de aprendizado",
        body: "Ao abrir uma aula “Não iniciado”, o Atlas marca “Em estudo” automaticamente. Você pode desfazer. No fim da aula, escolha Em estudo / Revisão / Compreendido / Dominado.",
      },
    ],
  },
  {
    id: "doubts-notebook",
    title: "Caderno de Dúvidas",
    category: "Estudos",
    summary: "Registrar trechos que ainda não compreendeu.",
    route: "/doubts",
    sections: [
      {
        heading: "Registrar",
        body: "Selecione um trecho no editor → barra rápida ou botão Dúvida → salve. O trecho fica marcado em amarelo/laranja.",
      },
      {
        heading: "Localizar e resolver",
        body: "Em Caderno de Dúvidas, use “Ir para o trecho” ou “Agora entendi”. Dúvidas resolvidas ficam no histórico e podem ser reabertas.",
      },
      {
        heading: "IA",
        body: "Copie o prompt de esclarecimento (chat) ou o prompt de material (JSON atlas-ai-v1). A importação não marca a dúvida como resolvida sozinha.",
      },
    ],
  },
  {
    id: "quick-edit-subject",
    title: "Editar nome e cor da disciplina",
    category: "Acadêmico",
    summary: "Lápis ao lado do título.",
    route: "/academic",
    sections: [
      {
        heading: "Como",
        body: "Abra a disciplina → clique no lápis → altere nome e cor → Salvar. O identificador interno e todas as associações são preservados.",
      },
    ],
  },
  {
    id: "mind-maps",
    title: "Mapas mentais",
    category: "Estudos",
    summary: "Nós livres, ligações e estilos persistentes.",
    route: "/mindmaps",
    sections: [
      {
        heading: "Criar e editar",
        body: "Duplo clique no fundo cria um nó na posição do cursor e abre a edição de texto. Arraste para mover. Delete/Backspace remove o item selecionado.",
      },
      {
        heading: "Ligações",
        body: "Botão direito no nó → Ligar, ou use Propriedades. Clique numa ligação para selecionar; reconecte origem/destino pelo menu ou painel. Espessura e cor da aresta são editáveis.",
      },
      {
        heading: "Estilo do nó",
        body: "No painel Propriedades: texto, fundo, cor do texto, borda e forma (retângulo, arredondado, oval).",
      },
    ],
  },
  {
    id: "library-pdf",
    title: "Biblioteca e PDFs",
    category: "Estudos",
    summary: "Importar, processar para o IATLAS e consultar com fontes por página.",
    route: "/library",
    sections: [
      {
        heading: "Importar PDF",
        body: "Use Importar PDF. O arquivo é copiado para o armazenamento do Atlas e continua abrindo depois de reiniciar. Evite colar caminhos C:\\… no campo de URL.",
      },
      {
        heading: "Processar IATLAS",
        body: "Depois de importar, clique em Processar IATLAS. No desktop a extração roda no host Rust (fora do WebView). OCR pausado por estabilidade; o status mostra a etapa (init/extract/done). Abrir PDF usa asset:// (sem carregar o arquivo inteiro na memória do app). Se falhar, o original permanece, o chat continua usable e você pode tentar de novo.",
      },
      {
        heading: "Como o IATLAS usa o PDF",
        body: "Só documentos processados entram na busca. Pergunte no chat; respostas citam o nome do arquivo e a página quando disponíveis. Sem processar, a IA não afirma ter lido o PDF.",
      },
      {
        heading: "Visualizador",
        body: "PDFs importados abrem com páginas, zoom e contagem. Links https abrem embutidos quando o site permite; se falhar (CORS), importe o arquivo.",
      },
    ],
  },
  {
    id: "ai-hub",
    title: "Como utilizar a Central de IA",
    category: "Central de IA",
    summary: "IATLAS, GPT, Claude, rename de conversas e conhecimento do Atlas.",
    route: "/ai",
    sections: [
      {
        heading: "IATLAS",
        body: "Consulta o acervo local (anotações, fórmulas, PDFs processados) com busca híbrida. Também explica o próprio Atlas, a Central de Dúvidas, a versão instalada e roteiros de teste. Não usa internet.",
      },
      {
        heading: "Renomear conversas",
        body: "Na lista lateral, use o lápis, digite o título, Enter confirma e Esc cancela. Títulos personalizados não são sobrescritos pelas primeiras mensagens.",
      },
      {
        heading: "Produção e destino (importação)",
        body: "Escolha o que produzir e onde adicionar na hierarquia Curso → Disciplina → Unidade → Conteúdo. O caminho do destino aparece abaixo dos seletores.",
      },
      {
        heading: "GPT e Claude",
        body: "Assistentes externos via API oficial. Não recebem automaticamente o acervo do Atlas. Configure chaves em Diagnóstico / IA.",
      },
    ],
  },
  {
    id: "import",
    title: "Como importar materiais",
    category: "Central de IA",
    summary: "Prévia com destino editável e IDs reais.",
    route: "/ai",
    sections: [
      {
        heading: "Passo a passo",
        body: "Cole a resposta da IA → Validar e pré-visualizar → confira o destino final e a árvore → corrija curso/disciplina na prévia se necessário → marque seções → Confirmar. Materiais existentes são acrescidos, não sobrescritos automaticamente.",
      },
      {
        heading: "Destino e conflitos",
        body: "O destino selecionado na Central de IA tem prioridade sobre nomes do JSON. Disciplinas com o mesmo nome em cursos diferentes não se misturam: a associação usa courseId/subjectId/contentId.",
      },
      {
        heading: "Nota técnica (formato)",
        body: "Resposta atlas-ai-v1; campo opcional destination e IDs (subjectId, contentId…). Pacotes antigos sem destination continuam válidos. Use “Copiar instruções do formato” na Central de IA.",
      },
      {
        heading: "Erros comuns",
        body: "Resposta com texto fora do objeto ou formato inválido. Copie as instruções do formato e peça à IA para responder só com o pacote.",
      },
    ],
  },
  {
    id: "trash",
    title: "Lixeira",
    category: "Dados e atualizações",
    summary: "Restaurar ou excluir permanentemente.",
    route: "/trash",
    sections: [
      {
        heading: "O que é",
        body: "Conteúdos, exercícios, unidades e planos excluídos vão para a Lixeira em vez de sumirem na hora.",
      },
      {
        heading: "Passo a passo",
        body: "Abra Lixeira na barra lateral → Restaurar para recuperar → Excluir para remover de forma permanente (com confirmação).",
      },
    ],
  },
  {
    id: "export",
    title: "Como exportar informações",
    category: "Dados e atualizações",
    summary: "Pacote completo, notas e tabelas.",
    route: "/backup",
    sections: [
      {
        heading: "Passo a passo",
        body: "Em Backup, exporte o pacote completo, as anotações ou tabelas selecionadas.",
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
