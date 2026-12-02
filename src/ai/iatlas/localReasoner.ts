/** Reasoning Engine local — respostas a partir do Knowledge Engine (0.5.2.5). */
import type { AiSource } from "@/ai/types";
import { markdownToPlain, richTextToMarkdown } from "@/lib/richText";
import { passageToSource, type RetrievedBundle } from "./knowledgeEngine";
import { socialReply } from "./conversationEngine";
import { composeAcademicAnswer } from "./composer";

export type LocalAnswer = {
  content: string;
  sources: AiSource[];
  grounded: boolean;
};

function bullets(titles: string[]): string {
  return titles.map((t) => `- ${t}.`).join("\n");
}

function extractiveSummary(text: string, maxSentences = 4): string {
  // ATL-035: anotações do editor são HTML — converter antes de resumir (nunca copiar tags).
  const plain = markdownToPlain(richTextToMarkdown(text)).replace(/\s+/g, " ").trim();
  if (!plain) return "";
  const parts = plain.split(/(?<=[.!?])\s+/).filter((s) => s.length > 20);
  if (!parts.length) return plain.slice(0, 600);
  return parts.slice(0, maxSentences).join(" ");
}

function answerFromSystem(bundle: RetrievedBundle): LocalAnswer {
  const { intent, systemHits, sources, versionLabel } = bundle;
  const sysSources = sources.filter((s) => s.type === "system" || s.type === "help");

  if (intent.kind === "meta") {
    const caps = systemHits.find((h) => h.id === "iatlas-capabilities");
    const limits = systemHits.find((h) => h.id === "iatlas-limits");
    return {
      grounded: true,
      sources: sysSources,
      content: [
        socialReply("meta"),
        "",
        `Versão em execução: ${versionLabel}.`,
        caps ? caps.body : "",
        limits ? `Limitações: ${limits.body}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  }

  if (intent.kind === "version_info") {
    const releases = systemHits.filter((h) => h.kind === "release");
    if (!releases.length) {
      return {
        grounded: true,
        sources: sysSources,
        content: `A versão instalada é **${versionLabel}**. Não encontrei notas extras na base interna — confira também Novidades no menu.`,
      };
    }
    const lines = releases.slice(0, 5).map((r) => {
      const st =
        r.status === "planned"
          ? "planejado"
          : r.status === "validated"
            ? "validado nos testes internos"
            : r.status === "known_issue"
              ? "com ressalvas"
              : "implementado (confirmação manual do usuário pode estar pendente)";
      return `- **${r.title}** (${st}): ${r.body.slice(0, 320)}`;
    });
    return {
      grounded: true,
      sources: sysSources,
      content: [
        `Versão em execução: **${versionLabel}**.`,
        "",
        "O que a base interna do Atlas registra:",
        "",
        ...lines,
        "",
        "Não trato “está no changelog” como prova de que o instalador no seu PC já foi atualizado — confira Preferências → Atualizações / Novidades.",
      ].join("\n"),
    };
  }

  if (intent.kind === "validation_help") {
    const procs = systemHits.filter((h) => h.kind === "validation");
    if (!procs.length) {
      return {
        grounded: false,
        sources: [],
        content:
          "Ainda não tenho um roteiro interno para esse teste. Em geral: Biblioteca → Processar IATLAS → perguntar no chat citando o tema do PDF.",
      };
    }
    return {
      grounded: true,
      sources: sysSources,
      content: [
        "Posso te guiar nos testes. Procedimentos disponíveis:",
        "",
        ...procs.slice(0, 3).map((p) => `### ${p.title}\n${p.body}`),
        "",
        "Se eu não conseguir ler o estado real de um documento, digo isso claramente.",
      ].join("\n"),
    };
  }

  // system_help
  if (!systemHits.length) {
    return {
      grounded: false,
      sources: [],
      content:
        "Não encontrei esse tópico na Central de Dúvidas. Tente perguntar de outro jeito ou abra Configurações → Ajuda.",
    };
  }
  const top = systemHits.slice(0, 2);
  return {
    grounded: true,
    sources: sysSources,
    content: [
      top.map((h) => `**${h.title}**\n${h.body.slice(0, 650)}`).join("\n\n"),
      top[0]?.route ? `\nNo app: ${top[0].route}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function reasonLocally(bundle: RetrievedBundle): LocalAnswer {
  const {
    intent,
    subjects,
    studyingSubjects,
    units,
    contents,
    studyingContents,
    documentHits,
    hybridHits,
    sources,
  } = bundle;

  if (
    intent.kind === "greeting" ||
    intent.kind === "farewell" ||
    intent.kind === "thanks" ||
    intent.kind === "ambiguous"
  ) {
    return {
      grounded: false,
      sources: [],
      content: socialReply(intent.kind),
    };
  }

  if (
    intent.kind === "meta" ||
    intent.kind === "system_help" ||
    intent.kind === "version_info" ||
    intent.kind === "validation_help"
  ) {
    return answerFromSystem(bundle);
  }

  // 0.5.2.5: perguntas acadêmicas — composição a partir dos trechos relevantes.
  if (bundle.academic) {
    const plan = bundle.academic;
    const composed = composeAcademicAnswer({
      mode: plan.mode,
      depth: plan.depth,
      evidence: plan.evidence,
      previousAnswer: plan.previousAnswer,
      wantsFormula: plan.wantsFormula,
    });
    const used: AiSource[] = [];
    for (const sp of composed.used) {
      const s = passageToSource(sp);
      if (!used.some((x) => x.type === s.type && x.id === s.id)) used.push(s);
    }
    return { content: composed.content, sources: used, grounded: composed.grounded && used.length > 0 };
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
      const text = markdownToPlain(richTextToMarkdown(c.notesMd || c.summaryMd || ""));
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

    const parts = contents.slice(0, 3).map((c) => {
      const raw = c.notesMd || c.summaryMd || c.examplesMd || "";
      const summary = extractiveSummary(raw, intent.kind === "explain" ? 5 : 3);
      return summary
        ? `**${c.title}**\n${summary}`
        : `**${c.title}** — ainda sem anotações textuais suficientes.`;
    });
    const docParts = documentHits.slice(0, 2).map(
      (d) => `**${d.title}** (p. ${d.page})\n${d.excerpt}`,
    );
    return {
      grounded: true,
      sources,
      content: [...parts, ...docParts].filter(Boolean).join("\n\n"),
    };
  }

  if (intent.kind === "search_documents") {
    if (!documentHits.length) {
      return {
        grounded: false,
        sources: [],
        content:
          "Não tenho trechos indexados desse documento ainda. Na Biblioteca, use **Processar IATLAS** no PDF e tente de novo — sem processar, eu não leio o arquivo. (OCR está pausado nesta versão por estabilidade.)",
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

  if (hybridHits?.length && !contents.length && !documentHits.length) {
    const parts = hybridHits.slice(0, 5).map((h) => {
      const page = h.page ? ` (p. ${h.page})` : "";
      return `- **${h.title}**${page}: ${h.excerpt.slice(0, 200)}`;
    });
    return {
      grounded: true,
      sources,
      content: [
        "Encontrei estes trechos via busca híbrida no seu acervo:",
        "",
        ...parts,
        "",
        "Se algo parecer fora do contexto, refine a pergunta ou o escopo (disciplina).",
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
