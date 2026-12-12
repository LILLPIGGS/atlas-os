import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { APP_VERSION } from "@/lib/appVersion";

const CURRENT = APP_VERSION;

export const RELEASES = [
  {
    version: "0.5.5",
    title: "Mini Atlas",
    items: [
      "Mini Atlas: janela interna flutuante (botão no topo ou Ctrl+Shift+M) com anotações, Central de IA, ferramentas, fórmulas, biblioteca, pesquisa e exercícios, sem sair da tela em que você está",
      "Mini Atlas: mova, redimensione pelas bordas e cantos, minimize, maximize ou fixe na lateral; as abas e a posição voltam como estavam",
      "Uma anotação aberta no Atlas principal e no Mini Atlas é a mesma: o que você escreve aparece nas duas na hora e é salvo automaticamente",
      "Selecione um trecho no Atlas principal para anotá-lo em outra anotação (com a origem), pedir explicação à IA (nada é enviado sozinho), pesquisar ou buscar fórmulas",
      "Exercícios de vários conteúdos: escolha um, vários ou todos os conteúdos da disciplina ou unidade (até 40 por geração); a quantidade é o total da sessão, distribuída de forma equilibrada",
      "Cada exercício mostra todos os conteúdos que aborda; o filtro por conteúdo e as sessões incluem os exercícios ligados a ele",
      "Estatísticas ganham “Desempenho por conteúdo”, que segue o período escolhido",
      "Chaves de IA guardadas de verdade no cofre do Windows. Se o Atlas pedir a chave de novo, cadastre-a uma vez",
      "Backup mais seguro: inclui o que acabou de ser salvo e nunca sobrescreve outro backup do mesmo segundo",
      "Restauração: o Atlas não substitui mais o banco aberto; a tela Backup explica como restaurar com o Atlas fechado",
      "Exportar JSON diz o que não inclui; cancelar o diálogo de salvar não baixa nada",
    ],
  },
  {
    version: "0.5.4.1",
    title: "Math & Formulas — correção",
    items: [
      "Importação atlas-ai-v1: pacotes com exemplos de código (Python e outros) nos conteúdos não são mais recusados como “JSON inválido”",
      "Continua aceitando o JSON puro ou a resposta da IA cercada por ```json",
    ],
  },
  {
    version: "0.5.4",
    title: "Math & Formulas",
    items: [
      "Fórmulas matemáticas renderizadas em todo o Atlas: anotações, exercícios e alternativas, flashcards, simulados, mapas mentais, dúvidas, registro de erros, busca e assistentes",
      "Clique numa fórmula do editor para ver, copiar ou editar o LaTeX original; o botão Fórmula insere em linha ou em destaque",
      "Anotações antigas com fórmulas em LaTeX aparecem renderizadas sem reimportar; valores como R$ 10,00 continuam texto",
      "Importação atlas-ai-v1 mais tolerante (LaTeX com barra única) e com amostra das fórmulas antes de importar",
      "Correções: alternativas sem identificador e lista da busca escondida atrás dos cartões do Painel",
    ],
  },
  {
    version: "0.5.2.6",
    title: "Study Flow & Stability",
    items: [
      "Sessões de exercícios e flashcards com resultado, itens para rever e próximos passos",
      "Domínio automático: erro volta para Compreendido; Dominado só após sessão completa sem erros",
      "Dúvidas interativas: abrir, perguntar à IATLAS (sem enviar sozinho) ou remover a marcação",
      "Anterior/próximo e “Voltar à unidade” na ordem acadêmica",
      "Ferramentas › Cálculos: fórmulas com escolha da incógnita, unidades e resolução passo a passo",
      "Importação atlas-ai-v1 com referências locais, materiais relacionados e mapas mentais",
      "Atualizações: versão real do aplicativo e mensagens honestas quando a verificação falha",
    ],
  },
  {
    version: "0.5.2.5",
    title: "Intelligence & Stability Hotfix",
    items: [
      "IATLAS responde ao que foi perguntado: busca por relevância, sem misturar disciplinas",
      "Respostas sem tags HTML: anotações do editor convertidas para texto formatado",
      "Perguntas complementares: “me dá um exemplo”, “qual a relação disso com…”",
      "Quando não encontra o assunto nos seus materiais, a IATLAS diz isso claramente",
      "Mensagens mais legíveis: títulos, listas, tabelas e fórmulas; fontes abaixo da resposta",
    ],
  },
  {
    version: "0.5.2.2",
    title: "Stability & AI Response Refinement",
    items: [
      "Fase 0: UTF-8/acentos, banco após falha, PDF atômico, chat sem travar, Lixeira",
      "Processar IATLAS no host Rust; Abrir PDF via asset://",
      "ErrorBoundary + Markdown/LaTeX seguros",
      "Versão no app e no GitHub: 0.5.2.2 (não confundir com o número do arquivo .exe)",
    ],
  },
  {
    version: "0.5.2.1",
    title: "Stability (primeira passagem)",
    items: [
      "Extração PDF no host; SafeMarkdown; chat sem reindexação lateral",
      "Correção do get_app_version hardcoded em 0.5.1",
    ],
  },
  {
    version: "0.5.2",
    title: "Knowledge Engine & System Awareness",
    items: [
      "Busca híbrida com embeddings locais e indexação incremental",
      "IATLAS conhece o próprio Atlas, Central de Dúvidas, changelog e roteiros de teste",
      "Renomear conversas com título personalizado protegido",
    ],
  },
  {
    version: "0.5.1",
    title: "Document Intelligence & IATLAS Refinement",
    items: [
      "IATLAS mais natural: cumprimentos, follow-ups e respostas sem IDs internos",
      "Distinção entre disciplinas cadastradas e conteúdos em estudo",
      "Processamento local de PDFs (texto + OCR opcional) na Biblioteca",
      "Consulta a trechos indexados com fontes por página",
    ],
  },
  {
    version: "0.5.0.1",
    title: "Security Patch",
    items: [
      "Credenciais de API no cofre do SO (não mais em texto puro no SQLite)",
      "Chamadas OpenAI/Anthropic via host Tauri (chave fora do webview)",
      "Hardening de backup, biblioteca, logs e CSP",
      "Documento SECURITY_AUDIT.md e roteiro Gitleaks local",
    ],
  },
  {
    version: "0.5.0",
    title: "Intelligent Foundation",
    items: [
      "IATLAS Alpha — IA de conhecimento fechado com fontes do seu acervo",
      "Chat com GPT (OpenAI) e Claude (Anthropic) via API oficial",
      "Histórico de conversas, streaming, Markdown e fórmulas",
      "Diagnóstico e configuração segura de chaves de API",
      "Importação atlas-ai-v1 preservada na Central de IA",
    ],
  },
  {
    version: "0.4.5",
    title: "Mind Map Refinement & Usability",
    items: [
      "Menu lateral agrupado: Estudos, Ferramentas e Configurações",
      "Central de Estudos unificada com abas e filtros acadêmicos",
      "Mapas mentais profissionais (ortogonal/curva, pontos, grade, auto-layout)",
      "Calculadora científica, construtor de gráficos e conversor SI",
      "Roadmap 0.5.x / I Atlas publicado (planejamento)",
    ],
  },
  {
    version: "0.4.1",
    title: "Hotfix — mapas mentais e PDF",
    items: [
      "Editor de mapas: duplo clique cria nó, Delete, menu de contexto, estilos e ligações selecionáveis",
      "Biblioteca: Importar PDF copia para pasta do Atlas; visualizador com páginas, zoom e erros claros",
      "Corrige tela azul vazia ao abrir caminhos locais no Windows",
    ],
  },
  {
    version: "0.4.0",
    title: "Active Learning Update",
    items: [
      "Símbolo oficial do Atlas (executável, instalador e interface)",
      "Seta de voltar e navegação contínua entre aulas (salvar e avançar)",
      "Não iniciado → Em estudo automático ao abrir a aula (com desfazer)",
      "Caderno de Dúvidas com marcações no editor e prompts para a IA",
      "Edição rápida de nome/cor da disciplina",
      "Biblioteca acadêmica, mapas mentais, ferramentas de engenharia",
      "Semestres e notas; erros/simulados/relatórios aprofundados",
    ],
  },
  {
    version: "0.3.6",
    title: "Destino hierárquico na Central de IA",
    items: [
      "Produção e destino separados: escolha o que gerar e onde adicionar",
      "Seletores Curso → Disciplina → Unidade → Conteúdo + pacote com checkboxes",
      "Prompts e importador respeitam IDs reais; prévia com correção de destino",
      "Merge append — não sobrescreve anotações/progresso existentes",
    ],
  },
  {
    version: "0.3.5",
    title: "Refinamento e Integração",
    items: [
      "Central de IA com modos de geração e contrato atlas-ai-v1 unificado",
      "Importação hierárquica (curso → unidade → conteúdo) com prévia em árvore",
      "Editor visual na Central de Estudos + Comentário da IA recolhível",
      "Páginas de unidade, lixeira com restauração, exclusão em massa de exercícios",
      "Arquivar/excluir planos; widgets com espaços vazios preservados",
    ],
  },
  {
    version: "0.3.1",
    title: "Correção do build de release",
    items: ["Corrige compilação do Caderno de erros no Windows CI"],
  },
  {
    version: "0.3.0",
    title: "Usabilidade & organização",
    items: [
      "Painel com arrastar/soltar fluido, prévia de posição e redimensionamento",
      "Cores distintas para cada estado de aprendizado",
      "Interface sem jargão técnico desnecessário",
      "Exclusão de planos de estudo com confirmação",
      "Caderno de erros e simulados cronometrados",
    ],
  },
  {
    version: "0.2.1",
    title: "Marca na barra lateral",
    items: [
      "Símbolo do Atlas no canto superior esquerdo (no lugar da letra A)",
      "Teste do canal de atualizações in-app",
    ],
  },
  {
    version: "0.2.0",
    title: "Learning & Personalization",
    items: [
      "Atualizador integrado em Configurações → Atualizações",
      "Widgets 2.0, flashcards, estatísticas e central de dúvidas",
      "Melhorias na Central de IA e página Novidades",
    ],
  },
  {
    version: "0.1.0",
    title: "Núcleo funcional",
    items: [
      "App desktop com painel, acadêmico, estudos, exercícios e planejamento",
      "Central de IA manual, backup e temas",
    ],
  },
];

const IN_PROGRESS = [
  "Sincronização opcional entre dispositivos",
  "Anotações manuscritas em tablet",
  "Integrações oficiais de IA (opcionais)",
];

const PLANNED = [
  "Projetos acadêmicos avançados",
  "Visualizador PDF com anotações densas e OCR",
  "Mapas mentais gerados a partir da hierarquia acadêmica",
  "Hardening de desempenho e acessibilidade",
];

export function WhatsNewPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Novidades e próximas atualizações</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Versão atual: <Badge tone="accent">{CURRENT}</Badge>
        </p>
      </div>

      <section className="space-y-4">
        {RELEASES.map((r) => (
          <article
            key={r.version}
            className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
          >
            <div className="mb-2 flex items-center gap-2">
              <Badge>{r.version}</Badge>
              <h2 className="font-semibold">{r.title}</h2>
            </div>
            <ul className="list-inside list-disc space-y-1 text-sm text-[var(--color-text-muted)]">
              {r.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Em andamento</h2>
        <ul className="list-inside list-disc text-sm text-[var(--color-text-muted)]">
          {IN_PROGRESS.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Em breve</h2>
        <ul className="list-inside list-disc text-sm text-[var(--color-text-muted)]">
          {PLANNED.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-[var(--color-text-faint)]">
        Tutoriais: <Link className="text-[var(--color-accent)]" to="/help">Central de Ajuda</Link>
      </p>
    </div>
  );
}
