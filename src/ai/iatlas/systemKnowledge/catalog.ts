/**
 * Fonte estruturada de System Awareness (0.5.2).
 * Não é um prompt gigante: módulos tipados + bridge para Central de Dúvidas / versão.
 */
import { APP_FULL_LABEL, APP_VERSION, APP_VERSION_NAME } from "@/lib/appVersion";
import { HELP_TUTORIALS } from "@/features/help/helpContent";
import { RELEASE_NOTES, ROADMAP_NEXT } from "./releases";
import { VALIDATION_PROCEDURES } from "./validationProcedures";
import { FEATURE_MAP } from "./features";

export type SystemKnowledgeEntry = {
  id: string;
  kind: "app" | "feature" | "limitation" | "howto" | "release" | "validation" | "help";
  title: string;
  body: string;
  route?: string;
  version?: string;
  status?: "implemented" | "validated" | "planned" | "known_issue";
};

export function getInstalledVersionInfo() {
  return {
    version: APP_VERSION,
    name: APP_VERSION_NAME,
    label: APP_FULL_LABEL,
  };
}

export function buildSystemKnowledgeEntries(): SystemKnowledgeEntry[] {
  const entries: SystemKnowledgeEntry[] = [];
  const ver = getInstalledVersionInfo();

  entries.push({
    id: "app-purpose",
    kind: "app",
    title: "O que é o Atlas",
    body: "O ATLAS é um Personal Learning System desktop, offline-first: organiza cursos, disciplinas, conteúdos, biblioteca de PDFs, central de estudos, ferramentas e a Central de IA (IATLAS, GPT e Claude).",
    route: "/academic",
    status: "implemented",
    version: ver.version,
  });

  entries.push({
    id: "app-version",
    kind: "app",
    title: "Versão instalada",
    body: `Versão em execução: ${ver.label}. Use Configurações → Preferências → Atualizações para verificar instaladores. O IATLAS lê esta versão real do aplicativo, não inventa.`,
    route: "/settings",
    status: "validated",
    version: ver.version,
  });

  entries.push({
    id: "iatlas-capabilities",
    kind: "feature",
    title: "Capacidades do IATLAS",
    body: [
      "Consulta o acervo local: disciplinas, unidades, conteúdos, anotações, resumos, fórmulas, exemplos e PDFs processados.",
      "Explica conceitos, dá exemplos, compara dois assuntos, resume e aprofunda — sempre com frases dos seus materiais, citando a origem (disciplina, aula ou página do PDF).",
      "Entende perguntas complementares (“me dá um exemplo”, “qual a relação disso com…”) e percebe quando você muda de assunto.",
      "Explica o próprio Atlas via System Awareness e Central de Dúvidas.",
      "Funciona offline; não acessa internet; não inventa matéria; GPT/Claude são assistentes separados sem acervo automático.",
    ].join(" "),
    route: "/ai",
    status: "implemented",
    version: ver.version,
  });

  entries.push({
    id: "iatlas-limits",
    kind: "limitation",
    title: "Limitações do IATLAS",
    body: [
      "Só responde com base no que está no Atlas e processado/indexado.",
      "Não é um modelo de linguagem: seleciona e organiza frases dos seus materiais, não escreve explicações novas nem completa lacunas.",
      "A busca é por palavras (com variações e sem acentos), não por significado: sinônimos que não aparecem nos materiais podem não ser encontrados.",
      "PDF sem processamento não está disponível para leitura pela IA.",
      "OCR é opcional e limitado (evita travamentos); páginas só-imagem podem ficar parciais.",
      "Memória acadêmica avançada (0.5.5), ferramentas gerativas (0.5.6) e grafo de conhecimento (0.7.2) ainda não estão nesta versão.",
    ].join(" "),
    status: "known_issue",
    version: ver.version,
  });

  for (const f of FEATURE_MAP) {
    entries.push({
      id: `feature-${f.id}`,
      kind: "feature",
      title: f.title,
      body: f.description,
      route: f.route,
      status: f.status,
      version: ver.version,
    });
  }

  for (const r of RELEASE_NOTES) {
    entries.push({
      id: `release-${r.version}`,
      kind: "release",
      title: `Atualização ${r.version} — ${r.name}`,
      body: [
        `Status: ${r.validationStatus}.`,
        `Novidades: ${r.highlights.join("; ")}.`,
        r.fixes?.length ? `Correções: ${r.fixes.join("; ")}.` : "",
        r.pending?.length ? `Pendências: ${r.pending.join("; ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      version: r.version,
      status: r.validationStatus === "validated" ? "validated" : "implemented",
    });
  }

  for (const p of ROADMAP_NEXT) {
    entries.push({
      id: `roadmap-${p.id}`,
      kind: "release",
      title: `Planejado: ${p.title}`,
      body: p.body,
      status: "planned",
      version: p.version,
    });
  }

  for (const v of VALIDATION_PROCEDURES) {
    entries.push({
      id: `validation-${v.id}`,
      kind: "validation",
      title: v.title,
      body: v.steps.map((s, i) => `${i + 1}. ${s}`).join(" "),
      route: v.route,
      status: "implemented",
    });
  }

  for (const t of HELP_TUTORIALS) {
    const body = t.sections.map((s) => `${s.heading}: ${s.body}`).join(" ");
    entries.push({
      id: `help-${t.id}`,
      kind: "help",
      title: t.title,
      body: `${t.summary} ${body}`.slice(0, 1800),
      route: t.route || `/settings/help/${t.id}`,
      status: "implemented",
    });
  }

  return entries;
}

export function searchSystemKnowledge(query: string, limit = 6): SystemKnowledgeEntry[] {
  const q = query
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  const entries = buildSystemKnowledgeEntries();
  return entries
    .map((e) => {
      const blob = `${e.title} ${e.body} ${e.kind}`.toLowerCase();
      let score = 0;
      for (const t of tokens) if (blob.includes(t)) score += 1;
      if (blob.includes(q.slice(0, 40))) score += 2;
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.e);
}
