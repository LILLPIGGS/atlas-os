/** Reasoning Engine local — respostas naturais a partir do Knowledge Engine (0.5.1). */
import type { AiSource } from "@/ai/types";
import type { RetrievedBundle } from "./knowledgeEngine";
import { socialReply } from "./conversationEngine";

export type LocalAnswer = {
  content: string;
  sources: AiSource[];
  grounded: boolean;
};

function bullets(titles: string[]): string {
  return titles.map((t) => `- ${t}.`).join("\n");
}

function extractiveSummary(text: string, maxSentences = 4): string {
  const plain = text.replace(/[#>*_`]/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return "";
  const parts = plain.split(/(?<=[.!?])\s+/).filter((s) => s.length > 20);
  if (!parts.length) return plain.slice(0, 600);
  return parts.slice(0, maxSentences).join(" ");
}

export function reasonLocally(bundle: RetrievedBundle): LocalAnswer {
  const { intent, subjects, studyingSubjects, units, contents, studyingContents, documentHits, sources } =
    bundle;

  if (intent.social || intent.kind === "greeting" || intent.kind === "farewell" || intent.kind === "thanks" || intent.kind === "meta" || intent.kind === "ambiguous") {
    return {
      grounded: false,
      sources: [],
      content: socialReply(intent.kind === "ambiguous" ? "ambiguous" : intent.kind),
    };
  }

  if (intent.kind === "list_studying") {
    const activeContents = studyingContents.length ? studyingContents : [];
    const activeSubjects =
      studyingSubjects.length > 0
        ? studyingSubjects
        : subjects.filter((s) => activeContents.some((c) => c.subjectId === s.id));

    if (activeSubjects.length || activeContents.length) {
      const lines: string[] = [];
      if (activeSubjects.length) {
        lines.push(
          activeSubjects.length === 1
            ? `No momento, a disciplina em destaque nos seus estudos é **${activeSubjects[0].name}**.`
            : `Estas são as disciplinas ligadas ao que você está estudando agora:`,
        );
        if (activeSubjects.length > 1) lines.push("", bullets(activeSubjects.map((s) => s.name)));
      }
      if (activeContents.length) {
        lines.push("", "Conteúdos em andamento:");
        lines.push(bullets(activeContents.slice(0, 12).map((c) => c.title)));
      }
      lines.push("", "Quer que eu resuma as anotações de algum deles?");
      return {
        grounded: true,
        sources: sources.filter((s) => s.type === "subject" || s.type === "content"),
        content: lines.join("\n"),
      };
    }
    if (subjects.length) {
      return {
        grounded: true,
        sources: sources.filter((s) => s.type === "subject"),
        content: [
          "Ainda não há conteúdos marcados como *em estudo* (com progresso iniciado).",
          "Disciplinas cadastradas no escopo:",
          "",
          bullets(subjects.map((s) => s.name)),
          "",
          "Quando você abrir uma aula, o Atlas pode marcá-la como em estudo — aí eu separo melhor o que está em andamento.",
        ].join("\n"),
      };
    }
    return {
      grounded: false,
      sources: [],
      content:
        "Não encontrei disciplinas cadastradas neste escopo. Cadastre um curso e disciplinas na área Acadêmico para eu poder ajudar.",
    };
  }

  if (intent.kind === "list_subjects") {
    if (!subjects.length) {
      return {
        grounded: false,
        sources: [],
        content: "Não há disciplinas cadastradas neste escopo ainda.",
      };
    }
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "subject"),
      content: [
        subjects.length === 1
          ? `Você tem a disciplina **${subjects[0].name}** cadastrada neste escopo.`
          : `Você tem ${subjects.length} disciplinas cadastradas:`,
        subjects.length > 1 ? "" : "",
        subjects.length > 1 ? bullets(subjects.map((s) => s.name)) : "",
        "",
        "Posso listar unidades, conteúdos ou anotações de alguma delas.",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  if (intent.kind === "list_units") {
    if (!units.length) {
      return {
        grounded: false,
        sources: [],
        content: intent.subjectHint
          ? `Não encontrei unidades para **${intent.subjectHint}** neste escopo.`
          : "Não encontrei unidades neste escopo. Selecione uma disciplina no contexto ou pergunte pelo nome dela.",
      };
    }
    const bySubject = new Map<string, string[]>();
    for (const u of units) {
      const sub = subjects.find((s) => s.id === u.subjectId)?.name || "Disciplina";
      const arr = bySubject.get(sub) || [];
      arr.push(u.name);
      bySubject.set(sub, arr);
    }
    const parts: string[] = ["Unidades encontradas:"];
    for (const [sub, names] of bySubject) {
      parts.push("", `**${sub}**`, bullets(names));
    }
    parts.push("", "Quer ver os conteúdos de alguma unidade?");
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "unit" || s.type === "subject"),
      content: parts.join("\n"),
    };
  }

  if (intent.kind === "list_contents") {
    if (!contents.length) {
      return {
        grounded: false,
        sources: [],
        content: intent.subjectHint
          ? `Não há conteúdos cadastrados para **${intent.subjectHint}** neste escopo.`
          : "Não encontrei conteúdos neste escopo.",
      };
    }
    const intro = intent.subjectHint
      ? `Conteúdos de **${intent.subjectHint}**:`
      : `Encontrei ${contents.length} conteúdo(s):`;
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "content"),
      content: [
        intro,
        "",
        bullets(contents.slice(0, 20).map((c) => c.title)),
        "",
        "Posso resumir as anotações de algum deles — diga o nome ou “o segundo”.",
      ].join("\n"),
    };
  }

  if (intent.kind === "list_formulas") {
    const withF = contents.filter((c) => (c.formulasMd || "").trim());
    if (!withF.length) {
      return {
        grounded: false,
        sources: [],
        content:
          "Não encontrei fórmulas cadastradas nas anotações deste escopo. Você pode registrá-las no campo de fórmulas de cada conteúdo.",
      };
    }
    const parts = withF.slice(0, 6).map((c) => {
      const body = (c.formulasMd || "").trim().slice(0, 800);
      return `### ${c.title}\n${body}`;
    });
    return {
      grounded: true,
      sources: sources.filter((s) => withF.some((c) => c.id === s.id)),
      content: ["Fórmulas que encontrei nas suas anotações:", "", ...parts].join("\n"),
    };
  }

  if (intent.kind === "summarize_notes" || intent.kind === "search_notes" || intent.kind === "explain" || intent.kind === "follow_up") {
    if (!contents.length && !documentHits.length) {
      return {
        grounded: false,
        sources: [],
        content:
          "Não encontrei anotações suficientes para isso. Abra o conteúdo no Atlas e registre notas, ou processe um PDF na Biblioteca.",
      };
    }
    if (intent.reformat === "shorter" && contents[0]) {
      const c = contents[0];
      const summary = extractiveSummary(c.notesMd || c.summaryMd || c.title, 2);
      return {
        grounded: true,
        sources: sources.filter((s) => s.id === c.id),
        content: `Em resumo, sobre **${c.title}**: ${summary || "há pouco texto nas anotações."}`,
      };
    }
    if (intent.reformat === "bullets" && contents[0]) {
      const c = contents[0];
      const text = (c.notesMd || c.summaryMd || "").replace(/[#>*_`]/g, " ");
      const bits = text
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 25)
        .slice(0, 3);
      return {
        grounded: true,
        sources: sources.filter((s) => s.id === c.id),
        content: [
          `Três pontos de **${c.title}** (a partir das suas anotações):`,
          "",
          bits.length ? bullets(bits.map((b) => b.replace(/\.$/, ""))) : "- (anotações ainda curtas)",
        ].join("\n"),
      };
    }

    const parts = contents.slice(0, 4).map((c) => {
      const raw = c.notesMd || c.summaryMd || c.examplesMd || "";
      const summary = extractiveSummary(raw, 4);
      return summary
        ? `### ${c.title}\n${summary}`
        : `### ${c.title}\n_(Sem anotações textuais ainda — só o título está cadastrado.)_`;
    });
    const docParts = documentHits.slice(0, 3).map((d) => `### ${d.title} — página ${d.page}\n${d.excerpt}`);
    return {
      grounded: true,
      sources,
      content: [
        intent.kind === "explain"
          ? "Com base **somente** no que está no seu acervo:"
          : "Resumo a partir das suas anotações e/ou documentos processados:",
        "",
        ...parts,
        ...docParts,
        "",
        "As fontes clicáveis ficam ao lado da conversa. Se algo faltar, complete as anotações ou processe o PDF.",
      ].join("\n"),
    };
  }

  if (intent.kind === "search_documents") {
    if (!documentHits.length) {
      return {
        grounded: false,
        sources: [],
        content:
          "Ainda não há trechos indexados que respondam a isso. Na Biblioteca, use **Processar para IATLAS** em um PDF e tente de novo.",
      };
    }
    const parts = documentHits.map(
      (d) => `- **${d.title}** (página ${d.page}): ${d.excerpt.slice(0, 220)}${d.excerpt.length > 220 ? "…" : ""}`,
    );
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "library"),
      content: [
        "Encontrei estes trechos nos documentos processados:",
        "",
        ...parts,
        "",
        "Posso tentar organizar os pontos principais se você pedir um resumo.",
      ].join("\n"),
    };
  }

  if (contents.length) {
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "content"),
      content: [
        `Encontrei material relacionado a **${contents[0].title}**.`,
        "",
        extractiveSummary(contents[0].notesMd || contents[0].summaryMd || "", 3) ||
          "Há pouco texto nas anotações desse conteúdo.",
        "",
        "Quer um resumo maior, as fórmulas, ou a lista completa de conteúdos da disciplina?",
      ].join("\n"),
    };
  }

  if (subjects.length) {
    return {
      grounded: true,
      sources: sources.filter((s) => s.type === "subject"),
      content: [
        "Tenho disciplinas neste escopo, mas não achei anotações que respondam diretamente à pergunta:",
        "",
        bullets(subjects.map((s) => s.name)),
        "",
        "Diga uma disciplina ou peça para listar os conteúdos.",
      ].join("\n"),
    };
  }

  return {
    grounded: false,
    sources: [],
    content:
      "Não encontrei informações suficientes nos seus materiais para responder a essa pergunta. Você pode adicionar uma anotação ou processar um documento na Biblioteca.",
  };
}
