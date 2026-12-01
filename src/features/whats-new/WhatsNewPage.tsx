import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";

const CURRENT = "0.3.6";

const RELEASES = [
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
  "Caderno de erros avançado (anotações e vínculos)",
  "Relatórios detalhados de simulados",
  "Biblioteca acadêmica e visualizador de PDFs",
];

const PLANNED = [
  "Gerenciamento de semestres e histórico de notas",
  "Ferramentas de engenharia",
  "Mapas mentais e relações entre conhecimentos",
  "Integrações oficiais com IA (opcionais)",
  "Gerenciamento de projetos acadêmicos",
];

export function WhatsNewPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Novidades e próximas atualizações</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Versão atual: <span className="font-mono text-[var(--color-text)]">{CURRENT}</span>
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Histórico de versões</h2>
        {RELEASES.map((r) => (
          <div
            key={r.version}
            className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
          >
            <div className="mb-2 flex items-center gap-2">
              <Badge tone="accent">v{r.version}</Badge>
              <span className="text-sm font-medium">{r.title}</span>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-muted)]">
              {r.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-2 text-sm font-semibold">Em desenvolvimento</h2>
        <p className="mb-2 text-xs text-[var(--color-text-faint)]">
          Não disponíveis ainda — marcados como trabalho em andamento.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-muted)]">
          {IN_PROGRESS.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-2 text-sm font-semibold">Em breve</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-muted)]">
          {PLANNED.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-[var(--color-text-faint)]">
          Detalhes técnicos em <Link className="text-[var(--color-accent)]" to="/help">Central de dúvidas</Link>.
        </p>
      </section>
    </div>
  );
}
