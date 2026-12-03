import { beforeEach, describe, expect, it } from "vitest";
import { browserApi } from "@/services/db/browserStore";

const KEY = "atlas.browser.db.v1";

beforeEach(() => {
  localStorage.removeItem(KEY);
});

describe("importAtlasPayload com destino hierárquico", () => {
  it("recusa relacionamentos que o navegador não pode persistir antes de gravar o conteúdo", async () => {
    await expect(browserApi.importAtlasPayload({
      source: "teste", apply: true,
      payload: {
        format: "atlas-ai-v1", version: 1,
        contents: [{ ref: "c1", title: "Conteúdo com relações" }],
        exercises: [{ contentRef: "c1", title: "Exercício", stemMd: "Descreva.", kind: "discursive" }],
      },
    })).rejects.toThrow(/aplicativo desktop/);
    expect(await browserApi.listContents()).toHaveLength(0);
  });

  it("impede vincular um conteúdo a uma unidade de outra disciplina também fora da importação", async () => {
    const course = await browserApi.createCourse({ name: "Curso de teste", kind: "formal" });
    const chemistry = await browserApi.createSubject({ courseId: course.id, name: "Química" });
    const physics = await browserApi.createSubject({ courseId: course.id, name: "Física" });
    const unit = await browserApi.createUnit({ subjectId: chemistry.id, name: "Polaridade" });
    const content = await browserApi.createContent({ subjectId: chemistry.id, unitId: unit.id, title: "Ligações" });

    await expect(browserApi.createContent({ subjectId: physics.id, unitId: unit.id, title: "Vetores" }))
      .rejects.toThrow(/outra disciplina/);
    await expect(browserApi.updateContent(content.id, { subjectId: physics.id, title: content.title }))
      .rejects.toThrow(/outra disciplina/);
    expect(await browserApi.getContent(content.id)).toMatchObject({ subjectId: chemistry.id, unitId: unit.id });
  });

  it("cria disciplina dentro de curso existente sem duplicar o curso", async () => {
    const course = await browserApi.createCourse({
      name: "Estudo simulado",
      kind: "formal",
    });
    const before = (await browserApi.listCourses()).length;

    await browserApi.importAtlasPayload({
      source: "test",
      promptTemplate: "full_subject",
      apply: true,
      destination: {
        placement: "existing_course",
        courseId: course.id,
        courseName: course.name,
      },
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        subjects: [
          {
            name: "Química",
            units: [
              {
                name: "Geometria molecular",
                contents: [{ title: "Polaridade", notesMd: "Momento dipolar" }],
              },
            ],
          },
        ],
      },
    });

    expect((await browserApi.listCourses()).length).toBe(before);
    const subjects = await browserApi.listSubjects(course.id);
    expect(subjects.some((s) => s.name === "Química")).toBe(true);
  });

  it("adiciona unidade em disciplina existente", async () => {
    const course = await browserApi.createCourse({ name: "Curso A", kind: "formal" });
    const subject = await browserApi.createSubject({
      courseId: course.id,
      name: "Química",
    });

    await browserApi.importAtlasPayload({
      source: "test",
      apply: true,
      destination: {
        placement: "existing_subject",
        courseId: course.id,
        subjectId: subject.id,
        subjectName: subject.name,
      },
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        subjects: [
          {
            name: "Química (IA inventou outro nome)",
            units: [{ name: "Ligações químicas", contents: [{ title: "Iônicas" }] }],
          },
        ],
      },
    });

    const units = await browserApi.listUnits(subject.id);
    expect(units.some((u) => u.name === "Ligações químicas")).toBe(true);
    const subjects = await browserApi.listSubjects(course.id);
    expect(subjects.filter((s) => s.name.toLowerCase().includes("química")).length).toBe(1);
  });

  it("mescla fórmulas em conteúdo existente sem apagar anotações", async () => {
    const course = await browserApi.createCourse({ name: "Curso B", kind: "formal" });
    const subject = await browserApi.createSubject({ courseId: course.id, name: "Química" });
    const content = await browserApi.createContent({
      subjectId: subject.id,
      title: "Polaridade",
      notesMd: "Minhas anotações pessoais",
    });

    await browserApi.importAtlasPayload({
      source: "test",
      apply: true,
      mergeMode: "append",
      destination: {
        placement: "existing_content",
        courseId: course.id,
        subjectId: subject.id,
        contentId: content.id,
        contentTitle: content.title,
      },
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        contents: [
          {
            title: "Polaridade",
            formulasMd: "$$\\mu = q \\times d$$",
          },
        ],
      },
    });

    const updated = await browserApi.getContent(content.id);
    expect(updated?.notesMd).toContain("Minhas anotações pessoais");
    expect(updated?.formulasMd).toContain("mu");
    const contents = await browserApi.listContents(subject.id);
    expect(contents.filter((c) => c.title === "Polaridade").length).toBe(1);
  });

  it("adiciona exercícios sem recriar disciplina (mesmos nomes em cursos diferentes)", async () => {
    const c1 = await browserApi.createCourse({ name: "Curso 1", kind: "formal" });
    const c2 = await browserApi.createCourse({ name: "Curso 2", kind: "formal" });
    const s1 = await browserApi.createSubject({ courseId: c1.id, name: "Química" });
    const s2 = await browserApi.createSubject({ courseId: c2.id, name: "Química" });
    const content = await browserApi.createContent({
      subjectId: s2.id,
      title: "Ácidos",
    });

    await browserApi.importAtlasPayload({
      source: "test",
      apply: true,
      destination: {
        placement: "existing_content",
        courseId: c2.id,
        subjectId: s2.id,
        contentId: content.id,
      },
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        exercises: [
          {
            title: "pH",
            stemMd: "Calcule o pH",
            kind: "calculation",
            subjectName: "Química",
            contentTitle: "Ácidos",
          },
        ],
      },
    });

    const exS1 = await browserApi.listExercises(s1.id);
    const exS2 = await browserApi.listExercises(s2.id);
    expect(exS1.length).toBe(0);
    expect(exS2.some((e) => e.title === "pH" && e.contentId === content.id)).toBe(true);
  });

  it("importa JSON antigo sem destination", async () => {
    const result = await browserApi.importAtlasPayload({
      source: "legacy",
      apply: true,
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        subjects: [{ name: "História", contents: [{ title: "Brasil Colônia", summaryMd: "..." }] }],
      },
    });
    expect(result.status).toBe("applied");
    expect((result as { created: { subjects: number } }).created.subjects).toBeGreaterThanOrEqual(1);
  });

  it("pacote de estudo acrescenta materiais a conteúdo com anotações", async () => {
    const course = await browserApi.createCourse({ name: "Pack Course", kind: "formal" });
    const subject = await browserApi.createSubject({ courseId: course.id, name: "Bio" });
    const content = await browserApi.createContent({
      subjectId: subject.id,
      title: "Mitose",
      notesMd: "Anotação prévia do aluno",
    });

    await browserApi.importAtlasPayload({
      source: "test",
      apply: true,
      mergeMode: "append",
      destination: {
        placement: "existing_content",
        courseId: course.id,
        subjectId: subject.id,
        contentId: content.id,
      },
      payload: {
        format: "atlas-ai-v1",
        version: 1,
        contents: [
          {
            title: "Mitose",
            summaryMd: "Resumo IA",
            examplesMd: "Exemplo IA",
          },
        ],
        exercises: [
          {
            title: "Fases",
            stemMd: "Liste as fases",
            kind: "discursive",
          },
        ],
        flashcards: [{ frontMd: "Prófase?", backMd: "Condensação cromossômica" }],
      },
    });

    const updated = await browserApi.getContent(content.id);
    expect(updated?.notesMd).toBe("Anotação prévia do aluno");
    expect(updated?.summaryMd).toContain("Resumo IA");
    expect((await browserApi.listExercises(subject.id)).length).toBe(1);
  });
});
