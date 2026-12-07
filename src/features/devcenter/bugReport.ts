/** Relatório de bug em Markdown, pronto para enviar ao Claude ou ao Cursor (0.5.3). */
import type { BugDetail, BuildInfo } from "./devApi";
import { sanitize } from "./sanitize";

export const SEVERITY_LABEL: Record<string, string> = {
  critica: "Crítica",
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export const STATUS_LABEL: Record<string, string> = {
  aberto: "Aberto",
  investigando: "Investigando",
  corrigido: "Corrigido",
  validado: "Validado",
  descartado: "Descartado",
};

export const CATEGORY_LABEL: Record<string, string> = {
  estudos: "Estudos",
  editor: "Editor",
  ia: "IATLAS / IA",
  biblioteca: "Biblioteca / PDF",
  calculos: "Cálculos",
  dados: "Dados / banco",
  atualizacao: "Atualização",
  interface: "Interface",
  outro: "Outro",
};

function section(title: string, body?: string | null): string {
  const text = body?.trim();
  return `## ${title}\n\n${text ? sanitize(text) : "_Não informado._"}\n`;
}

export function bugToMarkdown(detail: BugDetail, build?: BuildInfo | null): string {
  const b = detail.bug;
  const lines = [
    `# Bug: ${sanitize(b.title)}`,
    "",
    `| Campo | Valor |`,
    `|---|---|`,
    `| Gravidade | ${SEVERITY_LABEL[b.severity] ?? b.severity} |`,
    `| Status | ${STATUS_LABEL[b.status] ?? b.status} |`,
    `| Categoria | ${CATEGORY_LABEL[b.category] ?? b.category} |`,
    `| Versão afetada | ${b.affectedVersion ? sanitize(b.affectedVersion) : "não informada"} |`,
    `| Identificado em | ${b.identifiedAt} |`,
    `| ID | \`${b.id}\` |`,
  ];
  if (build) {
    lines.push(
      `| Build do relatório | ${build.version} · build ${build.buildNumber ?? "não informada"} · commit ${build.commit ?? "não informado"} (canal ${build.channel}) |`,
    );
  }
  lines.push(
    "",
    section("Descrição", b.description),
    section("Passos para reproduzir", b.steps),
    section("Comportamento esperado", b.expected),
    section("Comportamento observado", b.observed),
  );
  lines.push("## Logs associados\n");
  if (detail.logs.length === 0) lines.push("_Nenhum log associado._\n");
  else lines.push("```text", ...detail.logs.map((l) => sanitize(l.snapshot)), "```", "");
  lines.push("## Anexos\n");
  if (detail.attachments.length === 0) lines.push("_Nenhum anexo._");
  else
    lines.push(
      ...detail.attachments.map(
        (a) => `- ${a.fileName} (${(a.size / 1024).toFixed(1)} KB) — pasta \`devcenter/attachments/${b.id}/\` do Atlas Test`,
      ),
    );
  lines.push("", "---", "_Relatório gerado pelo Atlas Developer Center (dados sanitizados: sem chaves, tokens, e-mails ou caminhos pessoais)._");
  return lines.join("\n");
}
