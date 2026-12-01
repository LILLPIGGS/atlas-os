/** Reasoning Engine local — respostas determinísticas a partir do Knowledge Engine. */
import type { AiSource } from "@/ai/types";
import type { RetrievedBundle } from "./knowledgeEngine";

export type LocalAnswer = {
  content: string;
  sources: AiSource[];
  grounded: boolean;
};

function wantsListSubjects(q: string): boolean {
  return /disciplina|mat[eé]ria|estudando|cursando/.test(q);
}
function wantsListContents(q: string): boolean {
  return /conte[uú]do|unidade|anota|resumo|f[oó]rmula|material/.test(q);
}
function wantsSummary(q: string): boolean {
  return /resum|explique|explicar|explique|com base|somente minhas/.test(q);
}

export function reasonLocally(bundle: RetrievedBundle): LocalAnswer {
  const q = bundle.query.toLowerCase();
  const sources = bundle.sources.filter((s) => s.type === "content" || s.type === "subject");

  if (wantsListSubjects(q) && bundle.subjects.length) {
    const lines = bundle.subjects.map((s) => `- ${s.name} (\`${s.id}\`)`);
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "subject"),
      content: [
        "Com base no seu cadastro acadêmico, estas são as disciplinas no escopo atual:",
        "",
        ...lines,
        "",
        "_IATLAS Alpha — conhecimento fechado (somente materiais do Atlas)._",
      ].join("\n"),
    };
  }

  if ((wantsListContents(q) || wantsSummary(q)) && bundle.contents.length) {
    if (wantsSummary(q)) {
      const parts = bundle.contents.slice(0, 5).map((c) => {
        const note =
          (c.notesMd || c.summaryMd || c.formulasMd || "")
            .replace(/[#>*_`]/g, "")
            .trim()
            .slice(0, 500) || "(sem texto armazenado)";
        return `### ${c.title}\n${note}`;
      });
      return {
        grounded: true,
        sources: sources.filter((s) => s.type === "content"),
        content: [
          "Resumo a partir **apenas** das suas anotações/materiais recuperados:",
          "",
          ...parts,
          "",
          "Fontes utilizadas abaixo. Se faltar detalhe, adicione anotações no conteúdo correspondente.",
        ].join("\n"),
      };
    }
    const lines = bundle.contents.map((c) => `- ${c.title} → \`#/study/${c.id}\``);
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "content"),
      content: [
        "Conteúdos encontrados no acervo (escopo atual):",
        "",
        ...lines,
      ].join("\n"),
    };
  }

  if (bundle.contents.length) {
    const top = bundle.contents[0];
    const excerpt =
      (top.notesMd || top.summaryMd || "").replace(/[#>*_`]/g, " ").trim().slice(0, 700) ||
      "(sem anotações textuais)";
    return {
      grounded: true,
      sources: sources.filter((s) => s.id === top.id),
      content: [
        `Encontrei material relacionado: **${top.title}**.`,
        "",
        excerpt,
        "",
        "Posso resumir ou listar mais conteúdos se você restringir disciplina/unidade no contexto.",
      ].join("\n"),
    };
  }

  if (bundle.subjects.length && !bundle.contents.length) {
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "subject"),
      content: [
        "Há disciplinas no escopo, mas não encontrei anotações/conteúdos textuais que respondam à pergunta.",
        "Disciplinas:",
        ...bundle.subjects.map((s) => `- ${s.name}`),
        "",
        "Adicione anotações nos conteúdos ou importe materiais para eu fundamentar a resposta.",
      ].join("\n"),
    };
  }

  return {
    grounded: false,
    sources: [],
    content:
      "Não encontrei informações suficientes nos seus materiais para responder a essa pergunta. Você pode adicionar um documento ou uma anotação sobre esse conteúdo.\n\n_IATLAS não consulta a internet nem GPT/Claude para completar lacunas._",
  };
}
