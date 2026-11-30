import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";

const CURRENT = "0.2.1";

const RELEASES = [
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
      "Atualizador integrado (Tauri Updater) em Configurações → Atualizações",
      "Widgets 2.0: modo de edição, biblioteca, personalizados, arrastar e redimensionar",
      "Módulo completo de flashcards com SM-2",
      "Módulo de estatísticas com filtros reais",
      "Central de dúvidas com tutoriais e visitas guiadas",
      "Melhorias na Central de IA (fluxo guiado e importação de flashcards)",
      "Página Novidades e i18n pt-BR centralizado",
    ],
  },
  {
    version: "0.1.0",
    title: "Núcleo funcional",
    items: [
      "App desktop Tauri 2 + React + SQLite",
      "Dashboard, Acadêmico, Estudos, Exercícios, Planejamento",
      "Central de IA manual, Backup, temas claro/escuro",
    ],
  },
];

const IN_PROGRESS = [
  "Publicação contínua de releases assinadas para o atualizador",
  "Caderno de erros avançado",
  "Simulados personalizados",
];

const PLANNED = [
  "Biblioteca acadêmica avançada e visualizador de PDFs",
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
            <li key={i}>
              <Badge tone="warning">Em breve</Badge> <span className="ml-1">{i}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="mb-2 text-sm font-semibold">Planejado</h2>
        <p className="mb-2 text-xs text-[var(--color-text-faint)]">
          Ideias do roadmap — sem datas fictícias de lançamento.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-muted)]">
          {PLANNED.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-[var(--color-text-muted)]">
        Veja também o <Link className="text-[var(--color-accent)]" to="/help">central de dúvidas</Link> e{" "}
        <Link className="text-[var(--color-accent)]" to="/settings">
          atualizações
        </Link>
        .
      </p>
    </div>
  );
}
