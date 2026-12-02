import { describe, expect, it } from "vitest";
import {
  buildIatlasDoubtMessage,
  doubtDetailPath,
  iatlasDraftState,
  readIatlasDraftState,
  safeReturnPath,
  scopeForDoubt,
} from "./doubtActions";

const ctx = {
  selectedText: "tendência periódica",
  courseId: "co",
  subjectId: "quim",
  unitId: "u1",
  contentId: "c1",
  subjectName: "Química",
  unitName: "Polaridade",
  contentTitle: "Eletronegatividade",
};

describe("dúvidas interativas — mensagem para a IATLAS", () => {
  it("usa o trecho como tema (exemplo do pedido)", () => {
    expect(buildIatlasDoubtMessage(ctx)).toBe(
      "Estou com dúvida sobre tendência periódica. Você pode me explicar esse conceito de forma didática?",
    );
  });

  it("inclui a pergunta registrada na dúvida", () => {
    expect(buildIatlasDoubtMessage({ ...ctx, question: "por que aumenta no período" })).toBe(
      "Estou com dúvida sobre tendência periódica. por que aumenta no período? Você pode me explicar de forma didática?",
    );
  });

  it("trecho longo vira citação curta, sem cortar palavra", () => {
    const long = "A eletronegatividade aumenta ao longo do período e diminui ao descer no grupo porque o raio atômico cresce e a atração nuclear efetiva sobre os elétrons de valência diminui";
    const msg = buildIatlasDoubtMessage({ ...ctx, selectedText: long });
    expect(msg).toMatch(/^Estou com dúvida sobre o trecho “A eletronegatividade aumenta/);
    expect(msg).toMatch(/…”\./);
    expect(msg.length).toBeLessThan(200);
  });

  it("disciplina, unidade e conteúdo vão no contexto interno, não poluem a mensagem", () => {
    const st = iatlasDraftState(ctx, "d1");
    expect(st.iatlasDraft).not.toMatch(/Química|Polaridade|Eletronegatividade/);
    expect(st.iatlasScope).toEqual({ mode: "subject", courseId: "co", subjectId: "quim" });
    expect(st.iatlasOrigin).toEqual({ contentId: "c1", contentTitle: "Eletronegatividade", doubtId: "d1" });
  });

  it("sem disciplina: busca em todo o acervo", () => {
    expect(scopeForDoubt({ selectedText: "x" })).toEqual({ mode: "all" });
  });

  it("estado de navegação inválido é ignorado", () => {
    expect(readIatlasDraftState(null)).toBeNull();
    expect(readIatlasDraftState({ iatlasDraft: "   " })).toBeNull();
    expect(readIatlasDraftState({ iatlasDraft: 42 })).toBeNull();
    expect(readIatlasDraftState({ iatlasDraft: "oi" })?.iatlasScope).toEqual({ mode: "all" });
  });
});

describe("dúvidas interativas — abrir a dúvida específica", () => {
  it("leva à dúvida certa e guarda o caminho de volta", () => {
    expect(doubtDetailPath("d1", "/study/c1?section=notes")).toBe(
      "/study/doubts?doubt=d1&from=%2Fstudy%2Fc1%3Fsection%3Dnotes",
    );
  });

  it("só aceita retorno para caminhos internos", () => {
    expect(safeReturnPath("/study/c1")).toBe("/study/c1");
    expect(safeReturnPath("https://exemplo.com")).toBeNull();
    expect(safeReturnPath("//exemplo.com")).toBeNull();
    expect(doubtDetailPath("d1", "javascript:alert(1)")).toBe("/study/doubts?doubt=d1");
  });
});
