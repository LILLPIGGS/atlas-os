export const ptBR = {
  appName: "Atlas",
  nav: {
    dashboard: "Painel",
    academic: "Acadêmico",
    study: "Central de estudos",
    exercises: "Exercícios",
    errors: "Caderno de erros",
    simulados: "Simulados",
    planning: "Planejamento",
    flashcards: "Flashcards",
    stats: "Estatísticas",
    ai: "Central de IA",
    trash: "Lixeira",
    help: "Dúvidas",
    backup: "Backup",
    settings: "Configurações",
    whatsNew: "Novidades",
    comingSoon: "Em breve",
  },
  widgets: {
    customize: "Personalizar painel",
    doneEditing: "Concluir edição",
    addWidget: "Adicionar widget",
    removeWidget: "Remover widget",
    hideWidget: "Ocultar widget",
    restoreWidget: "Restaurar widget",
    resetLayout: "Restaurar layout padrão",
    library: "Biblioteca de widgets",
    createCustom: "Criar widget personalizado",
    alreadyAdded: "Já no painel",
    empty: "Nenhum widget visível. Entre no modo de edição para adicionar.",
    catalog: {
      continue_study: {
        name: "Continuar estudando",
        description: "Atalho para o último conteúdo em estudo.",
      },
      upcoming_assessments: {
        name: "Próximas avaliações",
        description: "Provas e trabalhos com prazo próximo.",
      },
      active_subjects: {
        name: "Disciplinas em andamento",
        description: "Disciplinas ativas do seu curso.",
      },
      pending_contents: {
        name: "Conteúdos pendentes",
        description: "Tópicos ainda não iniciados ou em estudo.",
      },
      recommended_reviews: {
        name: "Revisões recomendadas",
        description: "Conteúdos que merecem reforço.",
      },
      goals: {
        name: "Metas pessoais",
        description: "Acompanhe o progresso das suas metas.",
      },
      recent_performance: {
        name: "Desempenho em exercícios",
        description: "Últimas tentativas e acertos/erros.",
      },
      subject_progress: {
        name: "Progresso acadêmico",
        description: "Domínio por disciplina em gráfico.",
      },
      recent_activity: {
        name: "Atividades recentes",
        description: "Histórico das últimas ações no Atlas.",
      },
      flashcards_due: {
        name: "Flashcards para revisar",
        description: "Cartões vencidos pela repetição espaçada.",
      },
      tasks_today: {
        name: "Lista de tarefas",
        description: "Tarefas pendentes do planejamento.",
      },
      countdown_next_exam: {
        name: "Contagem regressiva",
        description: "Dias restantes até a próxima prova.",
      },
      weekly_stats: {
        name: "Estatísticas semanais",
        description: "Resumo da última semana de estudos.",
      },
      hardest_contents: {
        name: "Maior dificuldade",
        description: "Conteúdos com mais erros ou dificuldade alta.",
      },
      pending_doubts: {
        name: "Dúvidas pendentes",
        description: "Trechos marcados no Caderno de Dúvidas.",
      },
    },
  },
  updates: {
    title: "Atualizações",
    current: "Versão instalada",
    latest: "Última disponível",
    check: "Verificar atualizações",
    download: "Baixar e instalar atualização",
    history: "Histórico de versões",
    notes: "Notas da atualização",
    lastCheck: "Última verificação",
    auto: "Verificar automaticamente ao abrir",
    progress: "Progresso do download",
    restart: "Reiniciar o Atlas",
    checking: "Verificando atualizações…",
    upToDate: "Você está atualizado.",
    available: "Atualização disponível",
    checkFailed: "Não foi possível verificar atualizações.",
    unavailable: "A verificação de atualizações só funciona no aplicativo instalado (não no modo navegador).",
  },
} as const;

export type Dictionary = typeof ptBR;

export function t(): Dictionary {
  return ptBR;
}
