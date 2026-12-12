/** Destino hierárquico da Central de IA — produção × onde adicionar. */

import type { GenerationMode } from "./atlasContract";
import type { SelectedContentRef } from "./exerciseSelection";

export type PackMaterial =
  | "notes"
  | "summary"
  | "formulas"
  | "examples"
  | "exercises"
  | "flashcards"
  | "tasks"
  | "studyPlan";

export const PACK_MATERIALS: { id: PackMaterial; label: string }[] = [
  { id: "notes", label: "Anotações detalhadas" },
  { id: "summary", label: "Resumos" },
  { id: "formulas", label: "Fórmulas" },
  { id: "examples", label: "Exemplos resolvidos" },
  { id: "exercises", label: "Exercícios" },
  { id: "flashcards", label: "Flashcards" },
  { id: "tasks", label: "Atividades" },
  { id: "studyPlan", label: "Plano de estudos" },
];

export type DestinationPlacement =
  | "new_course"
  | "existing_course"
  | "independent_subject"
  | "existing_subject"
  | "existing_unit"
  | "existing_content";

export interface AiDestination {
  placement: DestinationPlacement;
  courseId?: string;
  courseName?: string;
  subjectId?: string;
  subjectName?: string;
  unitId?: string;
  unitName?: string;
  contentId?: string;
  contentTitle?: string;
  /**
   * 0.6.0: conteúdos existentes escolhidos para gerar exercícios (um, vários ou todos). Cada um tem
   * uma referência local (`sel-N`) que a IA usa em contentRef/contentRefs; o importador a troca
   * pelo ID real. Com mais de um conteúdo, `contentId` fica vazio.
   */
  contents?: SelectedContentRef[];
}

/** Níveis exigidos na UI conforme a modalidade. */
export function destinationLevelsForMode(mode: GenerationMode): {
  placements: DestinationPlacement[];
  needsCourse: boolean;
  needsSubject: boolean;
  needsUnit: boolean;
  needsContent: boolean;
  hint: string;
} {
  switch (mode) {
    case "full_course":
      return {
        placements: ["new_course"],
        needsCourse: false,
        needsSubject: false,
        needsUnit: false,
        needsContent: false,
        hint: "Será criado um curso novo (ou reutilizado se o nome coincidir).",
      };
    case "full_subject":
      return {
        placements: ["existing_course", "new_course", "independent_subject"],
        needsCourse: true,
        needsSubject: false,
        needsUnit: false,
        needsContent: false,
        hint: "Escolha o curso onde a disciplina será adicionada.",
      };
    case "unit":
      return {
        placements: ["existing_subject"],
        needsCourse: true,
        needsSubject: true,
        needsUnit: false,
        needsContent: false,
        hint: "A unidade será criada dentro da disciplina selecionada.",
      };
    case "content":
      return {
        placements: ["existing_unit", "existing_subject"],
        needsCourse: true,
        needsSubject: true,
        needsUnit: false,
        needsContent: false,
        hint: "Conteúdo em uma disciplina (opcionalmente em uma unidade).",
      };
    case "full_study_pack":
    case "notes_only":
    case "summaries_only":
    case "formulas_only":
    case "examples_only":
    case "complement_content":
      return {
        placements: ["existing_content"],
        needsCourse: true,
        needsSubject: true,
        needsUnit: false,
        needsContent: true,
        hint: "Materiais serão associados ao conteúdo existente selecionado.",
      };
    case "exercises_only":
    case "flashcards_only":
    case "tasks_only":
      return {
        placements: ["existing_content", "existing_subject", "existing_unit"],
        needsCourse: true,
        needsSubject: true,
        needsUnit: false,
        needsContent: false,
        hint: "Associe à disciplina, unidade ou conteúdo existente.",
      };
    case "study_plan_only":
      return {
        placements: ["existing_course", "existing_subject"],
        needsCourse: true,
        needsSubject: false,
        needsUnit: false,
        needsContent: false,
        hint: "O plano usa conteúdos do curso/disciplina selecionados.",
      };
    default:
      return {
        placements: ["existing_course"],
        needsCourse: true,
        needsSubject: false,
        needsUnit: false,
        needsContent: false,
        hint: "Selecione o destino acadêmico.",
      };
  }
}

export const PLACEMENT_LABELS: Record<DestinationPlacement, string> = {
  new_course: "Criar em um novo curso",
  existing_course: "Adicionar a um curso existente",
  independent_subject: "Disciplina em curso padrão (Estudos pessoais)",
  existing_subject: "Dentro de uma disciplina existente",
  existing_unit: "Dentro de uma unidade existente",
  existing_content: "Em um conteúdo existente",
};

export function formatDestinationPath(dest: AiDestination): string {
  const many = !dest.contentId && (dest.contents?.length ?? 0) > 1;
  const parts = [
    dest.courseName,
    dest.subjectName,
    dest.unitName,
    many ? `${dest.contents!.length} conteúdos` : dest.contentTitle,
  ].filter(Boolean);
  return parts.length ? parts.join(" → ") : "Destino ainda não definido";
}

export function describeDestinationForPrompt(dest: AiDestination, mode: GenerationMode): string {
  const path = formatDestinationPath(dest);
  const ids = [
    dest.courseId && `courseId="${dest.courseId}"`,
    dest.subjectId && `subjectId="${dest.subjectId}"`,
    dest.unitId && `unitId="${dest.unitId}"`,
    dest.contentId && `contentId="${dest.contentId}"`,
  ]
    .filter(Boolean)
    .join(", ");

  const lines: string[] = [
    `DESTINO OBRIGATÓRIO (não altere): ${path}`,
    ids ? `Identificadores reais: ${ids}` : "",
  ];

  switch (mode) {
    case "full_subject":
      if (dest.placement === "existing_course" && dest.courseName) {
        lines.push(
          `Crie UMA disciplina completa dentro do curso existente "${dest.courseName}". Não crie outro curso. Use subjectId do destino quando aplicável.`,
        );
      } else if (dest.placement === "independent_subject") {
        lines.push(
          `Crie uma disciplina no curso padrão "Estudos pessoais". Não invente outro curso.`,
        );
      }
      break;
    case "unit":
      lines.push(
        `Crie uma unidade dentro da disciplina existente "${dest.subjectName}". Não crie nova disciplina nem curso.`,
      );
      break;
    case "content":
      lines.push(
        dest.unitId
          ? `Crie um conteúdo na unidade "${dest.unitName}" da disciplina "${dest.subjectName}".`
          : `Crie um conteúdo na disciplina "${dest.subjectName}" (sem nova disciplina).`,
      );
      break;
    case "formulas_only":
    case "notes_only":
    case "summaries_only":
    case "examples_only":
    case "complement_content":
    case "full_study_pack":
      lines.push(
        `Gere material APENAS para o conteúdo existente "${dest.contentTitle}" (contentId=${dest.contentId}). Não crie novos conteúdos, unidades, disciplinas ou cursos. Use subjectId/contentId nos exercícios e flashcards.`,
      );
      break;
    case "exercises_only":
    case "flashcards_only":
    case "tasks_only":
      if (!dest.contentId && dest.contents?.length) {
        lines.push(
          `Associe cada item aos conteúdos selecionados abaixo pelas referências ${dest.contents.map((c) => c.ref).join(", ")} (disciplina "${dest.subjectName}", subjectId=${dest.subjectId}). Não crie conteúdos, unidades nem disciplinas.`,
        );
        break;
      }
      lines.push(
        dest.contentId
          ? `Associe tudo ao conteúdo "${dest.contentTitle}" (contentId=${dest.contentId}, subjectId=${dest.subjectId}). Não recrire a disciplina.`
          : `Associe à disciplina "${dest.subjectName}" (subjectId=${dest.subjectId}). Não crie nova disciplina.`,
      );
      break;
    default:
      break;
  }

  return lines.filter(Boolean).join("\n");
}

export function describePackMaterials(selected: PackMaterial[]): string {
  if (!selected.length) return "Gere os materiais padrão da modalidade.";
  const labels = PACK_MATERIALS.filter((m) => selected.includes(m.id)).map((m) => m.label);
  return `Gere SOMENTE estes materiais: ${labels.join(", ")}. Omita os demais campos de material.`;
}

/** Serializa destino para persistir entre prompt e importação. */
export function destinationToImportHint(dest: AiDestination): Record<string, string | undefined> {
  return {
    courseId: dest.courseId,
    courseName: dest.courseName,
    subjectId: dest.subjectId,
    subjectName: dest.subjectName,
    unitId: dest.unitId,
    unitName: dest.unitName,
    contentId: dest.contentId,
    contentTitle: dest.contentTitle,
    placement: dest.placement,
  };
}

/**
 * Destino gravado no pacote e enviado ao importador. A seleção (`contents`, com os IDs reais) vem
 * sempre da tela, nunca do que a IA ecoou.
 */
export function destinationForImport(dest: AiDestination): Record<string, unknown> {
  return {
    ...destinationToImportHint(dest),
    contents: dest.contents?.length ? dest.contents.map((c) => ({ ref: c.ref, contentId: c.contentId, title: c.title })) : undefined,
  };
}
