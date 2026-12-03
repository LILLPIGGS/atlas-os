import type {
  Assessment,
  Content,
  Course,
  DashboardData,
  Exercise,
  ExerciseAttempt,
  Goal,
  Semester,
  StudyPlan,
  StudyPlanItem,
  Subject,
  Task,
  TrashEntityType,
  TrashItem,
  Unit,
} from "@/types/models";
import { distributeContents } from "@/domain/studyPlan";
import { nowIso, uid } from "@/lib/utils";
import {
  parseAtlasPayload,
  summarizeAtlasPayload,
  type AtlasAiPayload,
} from "@/domain/atlasFormat";
import { browserV2 } from "@/services/db/browserV2";
import { contentRefsOf } from "@/domain/atlasRefs";

function isActive<T extends { deletedAt?: string | null }>(item: T): boolean {
  return !item.deletedAt;
}

const KEY = "atlas.browser.db.v1";

interface Store {
  courses: Course[];
  semesters: Semester[];
  subjects: Subject[];
  units: Unit[];
  contents: Content[];
  assessments: Assessment[];
  exercises: Exercise[];
  attempts: ExerciseAttempt[];
  tasks: Task[];
  goals: Goal[];
  studyPlans: StudyPlan[];
  studyPlanItems: StudyPlanItem[];
  activity: { id: string; kind: string; title: string; entityType?: string; entityId?: string; createdAt: string }[];
  settings: Record<string, string>;
  widgets: { id: string; widgetKey: string; enabled: boolean; position: number }[];
}

function emptyStore(): Store {
  return {
    courses: [],
    semesters: [],
    subjects: [],
    units: [],
    contents: [],
    assessments: [],
    exercises: [],
    attempts: [],
    tasks: [],
    goals: [],
    studyPlans: [],
    studyPlanItems: [],
    activity: [],
    settings: { theme: "dark", locale: "pt-BR", auto_backup: "false" },
    widgets: [
      "upcoming_assessments",
      "active_subjects",
      "pending_contents",
      "recommended_reviews",
      "recent_performance",
      "goals",
      "subject_progress",
      "continue_study",
      "recent_activity",
    ].map((widgetKey, position) => ({
      id: uid(),
      widgetKey,
      enabled: true,
      position,
    })),
  };
}

function validateContentUnit(store: Store, subjectId: string, unitId?: string | null) {
  if (!unitId) return;
  const unit = store.units.find((candidate) => candidate.id === unitId && isActive(candidate));
  if (!unit) throw new Error("A unidade não existe ou está na Lixeira.");
  if (unit.subjectId !== subjectId) throw new Error("A unidade pertence a outra disciplina.");
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyStore();
    return { ...emptyStore(), ...JSON.parse(raw) };
  } catch {
    return emptyStore();
  }
}

function save(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

function log(store: Store, kind: string, title: string, entityType?: string, entityId?: string) {
  store.activity.unshift({
    id: uid(),
    kind,
    title,
    entityType,
    entityId,
    createdAt: nowIso(),
  });
  store.activity = store.activity.slice(0, 100);
}

export const browserApi = {
  async listCourses(includeArchived = false) {
    const s = load();
    return s.courses.filter((c) => includeArchived || !c.archived);
  },
  async createCourse(input: { name: string; description?: string; kind?: string }) {
    const s = load();
    const course: Course = {
      id: uid(),
      name: input.name,
      description: input.description,
      kind: input.kind ?? "formal",
      archived: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.courses.push(course);
    log(s, "create", `Curso criado: ${course.name}`, "course", course.id);
    save(s);
    return course;
  },
  async updateCourse(id: string, input: { name: string; description?: string; kind?: string }) {
    const s = load();
    const c = s.courses.find((x) => x.id === id);
    if (!c) throw new Error("Curso não encontrado");
    Object.assign(c, { ...input, kind: input.kind ?? c.kind, updatedAt: nowIso() });
    save(s);
    return c;
  },
  async deleteCourse(id: string) {
    const s = load();
    s.courses = s.courses.filter((c) => c.id !== id);
    s.subjects = s.subjects.filter((sub) => sub.courseId !== id);
    save(s);
  },
  async archiveCourse(id: string, archived: boolean) {
    const s = load();
    const c = s.courses.find((x) => x.id === id);
    if (c) {
      c.archived = archived;
      c.updatedAt = nowIso();
      save(s);
    }
  },
  async listSemesters(courseId: string) {
    const s = load();
    if (!Array.isArray(s.semesters)) s.semesters = [];
    return s.semesters.filter((sem) => sem.courseId === courseId && !sem.archived);
  },
  async createSemester(input: {
    courseId: string;
    name: string;
    startDate?: string;
    endDate?: string;
  }) {
    const s = load();
    if (!Array.isArray(s.semesters)) s.semesters = [];
    const sem: Semester = {
      id: uid(),
      courseId: input.courseId,
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate,
      archived: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.semesters.push(sem);
    save(s);
    return sem;
  },
  async listSubjects(courseId?: string, status?: string) {
    const s = load();
    return s.subjects.filter((sub) => {
      if (courseId && sub.courseId !== courseId) return false;
      if (status) return sub.status === status;
      return sub.status !== "archived";
    });
  },
  async getSubject(id: string) {
    return load().subjects.find((s) => s.id === id) ?? null;
  },
  async createSubject(input: {
    courseId: string;
    name: string;
    code?: string;
    professor?: string;
    syllabus?: string;
    color?: string;
    semesterId?: string;
  }) {
    const s = load();
    const subject: Subject = {
      id: uid(),
      courseId: input.courseId,
      semesterId: input.semesterId,
      name: input.name,
      code: input.code,
      professor: input.professor,
      syllabus: input.syllabus,
      color: input.color,
      status: "active",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.subjects.push(subject);
    log(s, "create", `Disciplina criada: ${subject.name}`, "subject", subject.id);
    save(s);
    return subject;
  },
  async updateSubject(
    id: string,
    input: {
      courseId: string;
      name: string;
      code?: string;
      professor?: string;
      syllabus?: string;
      color?: string;
      semesterId?: string;
    },
  ) {
    const s = load();
    const sub = s.subjects.find((x) => x.id === id);
    if (!sub) throw new Error("Disciplina não encontrada");
    Object.assign(sub, { ...input, updatedAt: nowIso() });
    save(s);
    return sub;
  },
  async deleteSubject(id: string) {
    const s = load();
    s.subjects = s.subjects.filter((x) => x.id !== id);
    s.contents = s.contents.filter((c) => c.subjectId !== id);
    save(s);
  },
  async listUnits(subjectId: string) {
    return load().units.filter((u) => u.subjectId === subjectId && isActive(u));
  },
  async getUnit(id: string) {
    const u = load().units.find((x) => x.id === id);
    return u && isActive(u) ? u : null;
  },
  async createUnit(input: {
    subjectId: string;
    name: string;
    position?: number;
    description?: string;
    objectivesMd?: string;
  }) {
    const s = load();
    const unit: Unit = {
      id: uid(),
      subjectId: input.subjectId,
      name: input.name,
      description: input.description,
      objectivesMd: input.objectivesMd,
      position: input.position ?? 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.units.push(unit);
    save(s);
    return unit;
  },
  async updateUnit(
    id: string,
    input: {
      name: string;
      description?: string | null;
      objectivesMd?: string | null;
      position?: number;
    },
  ) {
    const s = load();
    const unit = s.units.find((x) => x.id === id && isActive(x));
    if (!unit) throw new Error("Unidade não encontrada");
    Object.assign(unit, {
      name: input.name,
      description: input.description !== undefined ? input.description : unit.description,
      objectivesMd: input.objectivesMd !== undefined ? input.objectivesMd : unit.objectivesMd,
      position: input.position ?? unit.position,
      updatedAt: nowIso(),
    });
    save(s);
    return unit;
  },
  async deleteUnit(id: string) {
    const s = load();
    const unit = s.units.find((x) => x.id === id);
    if (unit) {
      unit.deletedAt = nowIso();
      unit.updatedAt = nowIso();
      save(s);
    }
  },
  async listContents(subjectId?: string, mastery?: string) {
    return load()
      .contents.filter((c) => {
        if (!isActive(c)) return false;
        if (subjectId && c.subjectId !== subjectId) return false;
        if (mastery && c.mastery !== mastery) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (a.position ?? 0) - (b.position ?? 0) ||
          b.priority - a.priority ||
          a.title.localeCompare(b.title),
      );
  },
  async getContent(id: string) {
    const c = load().contents.find((x) => x.id === id);
    return c && isActive(c) ? c : null;
  },
  async createContent(input: Partial<Content> & { subjectId: string; title: string }) {
    const s = load();
    validateContentUnit(s, input.subjectId, input.unitId);
    const siblings = s.contents.filter((c) => c.subjectId === input.subjectId && isActive(c));
    const nextPos =
      input.position ??
      (siblings.reduce((m, c) => Math.max(m, c.position ?? 0), -1) + 1);
    const content: Content = {
      id: uid(),
      subjectId: input.subjectId,
      unitId: input.unitId,
      title: input.title,
      description: input.description,
      difficulty: input.difficulty ?? 3,
      priority: input.priority ?? 3,
      position: nextPos,
      mastery: input.mastery ?? "not_started",
      confidence: input.confidence,
      notesMd: input.notesMd,
      summaryMd: input.summaryMd,
      formulasMd: input.formulasMd,
      examplesMd: input.examplesMd,
      notesAiMd: input.notesAiMd,
      summaryAiMd: input.summaryAiMd,
      formulasAiMd: input.formulasAiMd,
      examplesAiMd: input.examplesAiMd,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.contents.push(content);
    log(s, "create", `Conteúdo criado: ${content.title}`, "content", content.id);
    save(s);
    return content;
  },
  async reorderContents(contentIds: string[]) {
    const s = load();
    const ts = nowIso();
    contentIds.forEach((id, position) => {
      const c = s.contents.find((x) => x.id === id);
      if (c) {
        c.position = position;
        c.updatedAt = ts;
      }
    });
    save(s);
  },
  async updateContent(id: string, input: Partial<Content> & { subjectId: string; title: string }) {
    const s = load();
    const c = s.contents.find((x) => x.id === id);
    if (!c) throw new Error("Conteúdo não encontrado");
    const nextUnit = input.unitId === undefined ? c.unitId : input.unitId;
    if (input.subjectId !== c.subjectId || nextUnit !== c.unitId) {
      validateContentUnit(s, input.subjectId, nextUnit);
    }
    Object.assign(c, {
      ...input,
      unitId: nextUnit,
      difficulty: input.difficulty ?? c.difficulty,
      priority: input.priority ?? c.priority,
      mastery: input.mastery ?? c.mastery,
      updatedAt: nowIso(),
    });
    save(s);
    return c;
  },
  async saveContentNotes(
    id: string,
    notes: {
      notesMd?: string | null;
      summaryMd?: string | null;
      formulasMd?: string | null;
      examplesMd?: string | null;
    },
  ) {
    const s = load();
    const c = s.contents.find((x) => x.id === id);
    // ATL-050: nunca confirmar uma gravação que não aconteceu (conteúdo removido ou na Lixeira).
    if (!c || c.deletedAt) {
      throw new Error("As anotações não foram salvas: o conteúdo não existe mais ou está na Lixeira.");
    }
    if (notes.notesMd !== undefined) c.notesMd = notes.notesMd;
    if (notes.summaryMd !== undefined) c.summaryMd = notes.summaryMd;
    if (notes.formulasMd !== undefined) c.formulasMd = notes.formulasMd;
    if (notes.examplesMd !== undefined) c.examplesMd = notes.examplesMd;
    c.updatedAt = nowIso();
    save(s);
    return c;
  },
  async updateContentPriority(id: string, priority: number) {
    const s = load();
    const c = s.contents.find((x) => x.id === id && !x.deletedAt);
    if (!c) throw new Error("Conteúdo não encontrado");
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
      throw new Error("A prioridade precisa estar entre 1 e 5.");
    }
    c.priority = priority;
    c.updatedAt = nowIso();
    save(s);
    return c;
  },
  async updateContentMastery(id: string, mastery: string, confidence?: number) {
    const s = load();
    const c = s.contents.find((x) => x.id === id);
    if (!c) throw new Error("Conteúdo não encontrado");
    c.mastery = mastery;
    if (confidence != null) c.confidence = confidence;
    c.lastReviewedAt = nowIso();
    c.updatedAt = nowIso();
    log(s, "review", `Domínio atualizado: ${mastery}`, "content", id);
    save(s);
    return c;
  },
  async deleteContent(id: string) {
    const s = load();
    const c = s.contents.find((x) => x.id === id);
    if (c) {
      c.deletedAt = nowIso();
      c.updatedAt = nowIso();
      log(s, "delete", `Conteúdo na lixeira: ${c.title}`, "content", id);
      save(s);
    }
  },
  async listAssessments(subjectId?: string, upcomingOnly = false) {
    const today = new Date().toISOString().slice(0, 10);
    return load()
      .assessments.filter((a) => {
        if (subjectId && a.subjectId !== subjectId) return false;
        if (upcomingOnly) return !!a.dueDate && a.dueDate.slice(0, 10) >= today;
        return true;
      })
      .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  },
  async createAssessment(input: {
    subjectId: string;
    title: string;
    kind: string;
    dueDate?: string;
    weight?: number;
    maxScore?: number;
    score?: number;
    notes?: string;
  }) {
    const s = load();
    const a: Assessment = {
      id: uid(),
      subjectId: input.subjectId,
      title: input.title,
      kind: input.kind,
      dueDate: input.dueDate,
      weight: input.weight ?? 1,
      maxScore: input.maxScore ?? 10,
      score: input.score,
      notes: input.notes,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.assessments.push(a);
    log(s, "create", `Avaliação criada: ${a.title}`, "assessment", a.id);
    save(s);
    return a;
  },
  async updateAssessment(
    id: string,
    input: {
      subjectId: string;
      title: string;
      kind: string;
      dueDate?: string;
      weight?: number;
      maxScore?: number;
      score?: number;
      notes?: string;
    },
  ) {
    const s = load();
    const a = s.assessments.find((x) => x.id === id);
    if (!a) throw new Error("Avaliação não encontrada");
    Object.assign(a, {
      ...input,
      weight: input.weight ?? a.weight,
      maxScore: input.maxScore ?? a.maxScore,
      updatedAt: nowIso(),
    });
    save(s);
    return a;
  },
  async deleteAssessment(id: string) {
    const s = load();
    s.assessments = s.assessments.filter((a) => a.id !== id);
    save(s);
  },
  async listExercises(subjectId?: string, contentId?: string, difficulty?: number) {
    return load().exercises.filter((e) => {
      if (!isActive(e)) return false;
      if (subjectId && e.subjectId !== subjectId) return false;
      if (contentId && e.contentId !== contentId) return false;
      if (difficulty != null && e.difficulty !== difficulty) return false;
      return true;
    });
  },
  async getExercise(id: string) {
    const e = load().exercises.find((x) => x.id === id);
    return e && isActive(e) ? e : null;
  },
  async createExercise(input: {
    subjectId?: string;
    contentId?: string;
    title: string;
    stemMd: string;
    kind: string;
    optionsJson?: string;
    answerMd?: string;
    solutionMd?: string;
    difficulty?: number;
    tags?: string;
  }) {
    const s = load();
    const e: Exercise = {
      id: uid(),
      subjectId: input.subjectId,
      contentId: input.contentId,
      title: input.title,
      stemMd: input.stemMd,
      kind: input.kind,
      optionsJson: input.optionsJson,
      answerMd: input.answerMd,
      solutionMd: input.solutionMd,
      difficulty: input.difficulty ?? 3,
      tags: input.tags,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.exercises.push(e);
    log(s, "create", `Exercício criado: ${e.title}`, "exercise", e.id);
    save(s);
    return e;
  },
  async updateExercise(
    id: string,
    input: {
      subjectId?: string;
      contentId?: string;
      title: string;
      stemMd: string;
      kind: string;
      optionsJson?: string;
      answerMd?: string;
      solutionMd?: string;
      difficulty?: number;
      tags?: string;
    },
  ) {
    const s = load();
    const e = s.exercises.find((x) => x.id === id);
    if (!e) throw new Error("Exercício não encontrado");
    Object.assign(e, { ...input, difficulty: input.difficulty ?? e.difficulty, updatedAt: nowIso() });
    save(s);
    return e;
  },
  async deleteExercise(id: string) {
    const s = load();
    const e = s.exercises.find((x) => x.id === id);
    if (e) {
      e.deletedAt = nowIso();
      e.updatedAt = nowIso();
      log(s, "delete", `Exercício na lixeira: ${e.title}`, "exercise", id);
      save(s);
    }
  },
  async deleteExercisesBulk(ids: string[]) {
    const s = load();
    const set = new Set(ids);
    let count = 0;
    const stamp = nowIso();
    for (const e of s.exercises) {
      if (set.has(e.id) && isActive(e)) {
        e.deletedAt = stamp;
        e.updatedAt = stamp;
        count++;
      }
    }
    if (count) {
      log(s, "delete", `${count} exercícios enviados à lixeira`, "exercise");
      save(s);
    }
    return count;
  },
  async listIncorrectAttempts(limit = 100) {
    const s = load();
    const exMap = Object.fromEntries(s.exercises.map((e) => [e.id, e]));
    return s.attempts
      .filter((a) => a.isCorrect === false)
      .slice(0, limit)
      .map((a) => ({
        id: a.id,
        exerciseId: a.exerciseId,
        exerciseTitle: exMap[a.exerciseId]?.title ?? "Exercício",
        subjectId: exMap[a.exerciseId]?.subjectId ?? null,
        answerGiven: a.answerGiven ?? null,
        createdAt: a.createdAt,
      }));
  },
  async recordAttempt(input: {
    exerciseId: string;
    answerGiven?: string;
    isCorrect?: boolean;
    timeSpentSec?: number;
  }) {
    const s = load();
    const attempt: ExerciseAttempt = {
      id: uid(),
      exerciseId: input.exerciseId,
      answerGiven: input.answerGiven,
      isCorrect: input.isCorrect,
      timeSpentSec: input.timeSpentSec,
      createdAt: nowIso(),
    };
    s.attempts.unshift(attempt);
    log(s, "attempt", "Tentativa de exercício registrada", "exercise", input.exerciseId);
    save(s);
    return attempt;
  },
  async createExerciseSession(
    subjectId?: string,
    contentId?: string,
    difficulty?: number,
    limit = 10,
  ) {
    const list = await this.listExercises(subjectId, contentId, difficulty);
    return [...list].sort(() => Math.random() - 0.5).slice(0, limit);
  },
  async listTasks(status?: string) {
    return load().tasks.filter((t) => (status ? t.status === status : true));
  },
  async createTask(input: {
    title: string;
    description?: string;
    dueDate?: string;
    priority?: number;
    status?: string;
    subjectId?: string;
    contentId?: string;
  }) {
    const s = load();
    const task: Task = {
      id: uid(),
      title: input.title,
      description: input.description,
      dueDate: input.dueDate,
      priority: input.priority ?? 3,
      status: input.status ?? "todo",
      subjectId: input.subjectId,
      contentId: input.contentId,
      position: 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.tasks.push(task);
    log(s, "create", `Tarefa criada: ${task.title}`, "task", task.id);
    save(s);
    return task;
  },
  async updateTask(
    id: string,
    input: {
      title: string;
      description?: string;
      dueDate?: string;
      priority?: number;
      status?: string;
      subjectId?: string;
      contentId?: string;
    },
  ) {
    const s = load();
    const t = s.tasks.find((x) => x.id === id);
    if (!t) throw new Error("Tarefa não encontrada");
    Object.assign(t, {
      ...input,
      priority: input.priority ?? t.priority,
      status: input.status ?? t.status,
      updatedAt: nowIso(),
    });
    save(s);
    return t;
  },
  async deleteTask(id: string) {
    const s = load();
    s.tasks = s.tasks.filter((t) => t.id !== id);
    save(s);
  },
  async listGoals() {
    return load().goals;
  },
  async createGoal(input: {
    title: string;
    description?: string;
    targetDate?: string;
    status?: string;
    progress?: number;
  }) {
    const s = load();
    const g: Goal = {
      id: uid(),
      title: input.title,
      description: input.description,
      targetDate: input.targetDate,
      status: input.status ?? "active",
      progress: input.progress ?? 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.goals.push(g);
    save(s);
    return g;
  },
  async updateGoal(
    id: string,
    input: {
      title: string;
      description?: string;
      targetDate?: string;
      status?: string;
      progress?: number;
    },
  ) {
    const s = load();
    const g = s.goals.find((x) => x.id === id);
    if (!g) throw new Error("Meta não encontrada");
    Object.assign(g, {
      ...input,
      status: input.status ?? g.status,
      progress: input.progress ?? g.progress,
      updatedAt: nowIso(),
    });
    save(s);
    return g;
  },
  async deleteGoal(id: string) {
    const s = load();
    s.goals = s.goals.filter((g) => g.id !== id);
    save(s);
  },
  async listStudyPlans() {
    return load().studyPlans.filter((p) => isActive(p) && !p.archived);
  },
  async createStudyPlan(input: {
    title: string;
    targetDate?: string;
    notes?: string;
    contentIds?: string[];
  }) {
    const s = load();
    const plan: StudyPlan = {
      id: uid(),
      title: input.title,
      targetDate: input.targetDate,
      notes: input.notes,
      archived: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.studyPlans.unshift(plan);
    const distributed = distributeContents(input.contentIds ?? [], input.targetDate);
    distributed.forEach((d, i) => {
      s.studyPlanItems.push({
        id: uid(),
        planId: plan.id,
        contentId: d.contentId,
        scheduledDate: d.scheduledDate,
        status: "pending",
        position: i,
      });
    });
    log(s, "create", `Plano de estudos criado: ${plan.title}`, "study_plan", plan.id);
    save(s);
    return plan;
  },
  async archiveStudyPlan(id: string, archived = true) {
    const s = load();
    const plan = s.studyPlans.find((p) => p.id === id);
    if (plan) {
      plan.archived = archived;
      plan.updatedAt = nowIso();
      save(s);
    }
  },
  async deleteStudyPlan(id: string) {
    const s = load();
    const plan = s.studyPlans.find((p) => p.id === id);
    if (plan) {
      plan.deletedAt = nowIso();
      plan.updatedAt = nowIso();
      log(s, "delete", "Plano de estudos na lixeira", "study_plan", id);
      save(s);
    }
  },
  async listStudyPlanItems(planId: string) {
    return load().studyPlanItems.filter((i) => i.planId === planId);
  },
  async updateStudyPlanItemStatus(id: string, status: string) {
    const s = load();
    const item = s.studyPlanItems.find((i) => i.id === id);
    if (item) item.status = status;
    save(s);
  },
  async redistributeStudyPlan(planId: string) {
    const s = load();
    const plan = s.studyPlans.find((p) => p.id === planId);
    const pending = s.studyPlanItems.filter((i) => i.planId === planId && i.status === "pending");
    const distributed = distributeContents(
      pending.map((p) => p.contentId),
      plan?.targetDate,
    );
    pending.forEach((item, i) => {
      item.scheduledDate = distributed[i]?.scheduledDate;
      item.position = i;
    });
    save(s);
    return s.studyPlanItems.filter((i) => i.planId === planId);
  },
  async getDashboard(): Promise<DashboardData> {
    const s = load();
    const today = new Date().toISOString().slice(0, 10);
    const subjectMap = Object.fromEntries(s.subjects.map((sub) => [sub.id, sub.name]));
    return {
      upcomingAssessments: s.assessments
        .filter((a) => a.dueDate && a.dueDate.slice(0, 10) >= today)
        .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
        .slice(0, 8)
        .map((a) => ({ ...a, subjectName: subjectMap[a.subjectId] })),
      activeSubjects: s.subjects.filter((sub) => sub.status === "active").slice(0, 12),
      pendingContents: s.contents
        .filter((c) => isActive(c) && (c.mastery === "not_started" || c.mastery === "studying"))
        .sort((a, b) => b.priority - a.priority)
        .slice(0, 8),
      recommendedReviews: s.contents
        .filter(
          (c) => isActive(c) && (c.mastery === "needs_review" || c.mastery === "understood"),
        )
        .slice(0, 8),
      recentAttempts: s.attempts.slice(0, 10).map((a) => ({
        id: a.id,
        exerciseTitle: s.exercises.find((e) => e.id === a.exerciseId)?.title ?? "Exercício",
        isCorrect: a.isCorrect,
        createdAt: a.createdAt,
      })),
      goals: s.goals.filter((g) => g.status === "active").slice(0, 6),
      subjectProgress: s.subjects
        .filter((sub) => sub.status === "active")
        .map((sub) => {
          const cs = s.contents.filter((c) => c.subjectId === sub.id && isActive(c));
          return {
            subjectId: sub.id,
            subjectName: sub.name,
            total: cs.length,
            mastered: cs.filter((c) => c.mastery === "mastered").length,
            understood: cs.filter((c) => c.mastery === "understood").length,
            studying: cs.filter((c) => c.mastery === "studying").length,
            needsReview: cs.filter((c) => c.mastery === "needs_review").length,
            notStarted: cs.filter((c) => c.mastery === "not_started").length,
          };
        }),
      continueStudy:
        s.contents
          .filter((c) => isActive(c) && c.mastery === "studying")
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null,
      recentActivity: s.activity.slice(0, 12).map((a) => ({
        id: a.id,
        kind: a.kind,
        title: a.title,
        entityType: a.entityType,
        entityId: a.entityId,
        createdAt: a.createdAt,
      })),
      widgets: s.widgets,
    };
  },
  async updateDashboardWidgets(widgets: { widgetKey: string; enabled: boolean; position: number }[]) {
    const s = load();
    for (const w of widgets) {
      const existing = s.widgets.find((x) => x.widgetKey === w.widgetKey);
      if (existing) {
        existing.enabled = w.enabled;
        existing.position = w.position;
      }
    }
    save(s);
  },
  async searchGlobal(query: string) {
    const q = query.toLowerCase();
    const s = load();
    return {
      subjects: s.subjects
        .filter((sub) => sub.name.toLowerCase().includes(q) || (sub.code ?? "").toLowerCase().includes(q))
        .slice(0, 10)
        .map((sub) => ({ id: sub.id, name: sub.name, type: "subject" })),
      contents: s.contents
        .filter(
          (c) =>
            isActive(c) &&
            (c.title.toLowerCase().includes(q) ||
              (c.description ?? "").toLowerCase().includes(q) ||
              (c.notesMd ?? "").toLowerCase().includes(q)),
        )
        .slice(0, 15)
        .map((c) => ({ id: c.id, name: c.title, type: "content" })),
      exercises: s.exercises
        .filter(
          (e) =>
            isActive(e) &&
            (e.title.toLowerCase().includes(q) || e.stemMd.toLowerCase().includes(q)),
        )
        .slice(0, 10)
        .map((e) => ({ id: e.id, name: e.title, type: "exercise" })),
    };
  },
  async exportJson() {
    const s = load();
    return JSON.stringify({ format: "atlas-export", version: 1, exportedAt: nowIso(), ...s }, null, 2);
  },
  async exportCsv(table: string) {
    const s = load() as unknown as Record<string, Record<string, unknown>[]>;
    const rows = s[table];
    if (!Array.isArray(rows) || !rows.length) return "";
    const keys = Object.keys(rows[0]);
    const lines = [keys.join(",")];
    for (const row of rows) {
      lines.push(keys.map((k) => `"${String(row[k] ?? "").replace(/"/g, '""')}"`).join(","));
    }
    return lines.join("\n");
  },
  async exportMarkdownNotes() {
    const s = load();
    let out = "# Atlas — Anotações exportadas\n\n";
    for (const c of s.contents.filter(isActive)) {
      const sub = s.subjects.find((x) => x.id === c.subjectId)?.name ?? "—";
      out += `## ${c.title}\n\n**Disciplina:** ${sub}\n\n`;
      if (c.summaryMd) out += `### Resumo\n\n${c.summaryMd}\n\n`;
      if (c.notesMd) out += `### Anotações\n\n${c.notesMd}\n\n`;
      if (c.formulasMd) out += `### Fórmulas\n\n${c.formulasMd}\n\n`;
      if (c.examplesMd) out += `### Exemplos\n\n${c.examplesMd}\n\n`;
      out += "---\n\n";
    }
    return out;
  },
  async createBackup() {
    const json = await this.exportJson();
    localStorage.setItem(`atlas.backup.${Date.now()}`, json);
    return "Backup salvo no armazenamento local do navegador";
  },
  async getDataPath() {
    return "localStorage://atlas.browser.db.v1";
  },
  async importAtlasPayload(input: {
    source: string;
    promptTemplate?: string;
    payload: unknown;
    apply: boolean;
    destination?: {
      courseId?: string;
      courseName?: string;
      subjectId?: string;
      subjectName?: string;
      unitId?: string;
      unitName?: string;
      contentId?: string;
      contentTitle?: string;
      placement?: string;
    };
    mergeMode?: "append" | "skip_existing" | "replace";
  }) {
    const parsed = parseAtlasPayload(input.payload);
    if (!parsed.ok) throw new Error(parsed.error);
    const data = parsed.data;
    if (data.mindMaps?.length || data.relations?.length ||
        [...(data.exercises ?? []), ...(data.flashcards ?? [])].some((material) => contentRefsOf(material).length)) {
      throw new Error("Para importar mapas mentais e relações entre materiais, use o aplicativo desktop.");
    }
    const dest = {
      ...data.destination,
      ...input.destination,
    };
    const mergeMode = input.mergeMode ?? "append";
    const summary = summarizeAtlasPayload(data);
    if (!input.apply) {
      return {
        importId: uid(),
        status: "preview",
        summary,
        payload: data,
        destination: dest,
      };
    }

    const created = {
      courses: 0,
      subjects: 0,
      units: 0,
      contents: 0,
      exercises: 0,
      flashcards: 0,
      tasks: 0,
      studyPlans: 0,
      materialsMerged: 0,
    };

    const contentIdByTitle = new Map<string, string>();
    const subjectIdByName = new Map<string, string>();
    const courseScope = dest.courseId;

    const mergeText = (existing?: string | null, incoming?: string | null) => {
      if (!incoming?.trim()) return existing ?? undefined;
      if (!existing?.trim()) return incoming;
      if (mergeMode === "replace") return incoming;
      if (mergeMode === "skip_existing") return existing;
      return `${existing.trim()}\n\n---\n\n${incoming.trim()}`;
    };

    const ensureDefaultCourse = async () => {
      const s = load();
      let course = s.courses.find((c) => c.name === "Estudos pessoais");
      if (!course) {
        course = await this.createCourse({
          name: "Estudos pessoais",
          description: "Curso padrão",
          kind: "independent",
        });
      }
      return course;
    };

    const resolveTargetCourseId = async (): Promise<string> => {
      if (dest.courseId) {
        const found = load().courses.find((c) => c.id === dest.courseId);
        if (found) return found.id;
      }
      if (dest.placement === "independent_subject") {
        return (await ensureDefaultCourse()).id;
      }
      if (dest.courseName) {
        const byName = load().courses.find(
          (c) => c.name.toLowerCase() === dest.courseName!.toLowerCase() && !c.archived,
        );
        if (byName) return byName.id;
      }
      return (await ensureDefaultCourse()).id;
    };

    const reuseOrCreateCourse = async (name: string, description?: string, kind?: string) => {
      if (dest.courseId && dest.placement !== "new_course") {
        const pinned = load().courses.find((c) => c.id === dest.courseId);
        if (pinned) return pinned;
      }
      const existing = load().courses.find(
        (c) => c.name.toLowerCase() === name.toLowerCase() && !c.archived,
      );
      if (existing) return existing;
      created.courses++;
      return this.createCourse({ name, description, kind: kind ?? "formal" });
    };

    const reuseOrCreateSubject = async (
      courseId: string,
      sub: NonNullable<AtlasAiPayload["subjects"]>[number],
    ) => {
      if (sub.subjectId) {
        const byId = load().subjects.find((x) => x.id === sub.subjectId);
        if (byId) {
          subjectIdByName.set(sub.name.toLowerCase(), byId.id);
          return byId;
        }
      }
      if (dest.subjectId && dest.placement !== "existing_course" && dest.placement !== "new_course") {
        const pinned = load().subjects.find((x) => x.id === dest.subjectId);
        if (pinned) {
          subjectIdByName.set(sub.name.toLowerCase(), pinned.id);
          return pinned;
        }
      }
      const existing = load().subjects.find(
        (x) =>
          x.courseId === courseId &&
          x.name.toLowerCase() === sub.name.toLowerCase() &&
          x.status !== "archived",
      );
      if (existing) {
        subjectIdByName.set(sub.name.toLowerCase(), existing.id);
        return existing;
      }
      const subject = await this.createSubject({
        courseId,
        name: sub.name,
        code: sub.code,
        professor: sub.professor,
        syllabus: sub.syllabus,
        color: sub.color,
      });
      created.subjects++;
      subjectIdByName.set(sub.name.toLowerCase(), subject.id);
      return subject;
    };

    const reuseOrCreateUnit = async (
      subjectId: string,
      unit: {
        name: string;
        unitId?: string;
        description?: string;
        objectivesMd?: string;
      },
    ) => {
      if (unit.unitId) {
        const byId = load().units.find((u) => u.id === unit.unitId && isActive(u));
        if (byId) return byId;
      }
      if (dest.unitId) {
        const pinned = load().units.find((u) => u.id === dest.unitId && isActive(u));
        if (pinned && pinned.subjectId === subjectId) return pinned;
      }
      const existing = load().units.find(
        (u) =>
          u.subjectId === subjectId &&
          isActive(u) &&
          u.name.toLowerCase() === unit.name.toLowerCase(),
      );
      if (existing) return existing;
      const createdUnit = await this.createUnit({
        subjectId,
        name: unit.name,
        description: unit.description,
        objectivesMd: unit.objectivesMd,
      });
      created.units++;
      return createdUnit;
    };

    const findSubjectInScope = (name: string) => {
      const lower = name.toLowerCase();
      const mapped = subjectIdByName.get(lower);
      if (mapped) return mapped;
      const subjects = load().subjects.filter((x) => x.status !== "archived");
      const scoped = courseScope
        ? subjects.filter((x) => x.courseId === courseScope)
        : subjects;
      return scoped.find((x) => x.name.toLowerCase() === lower)?.id;
    };

    const findContentInScope = (title: string, subjectId?: string) => {
      const lower = title.toLowerCase();
      const mapped = contentIdByTitle.get(lower);
      if (mapped) return mapped;
      const contents = load().contents.filter(isActive);
      let pool = contents;
      if (subjectId) pool = pool.filter((c) => c.subjectId === subjectId);
      else if (dest.subjectId) pool = pool.filter((c) => c.subjectId === dest.subjectId);
      else if (courseScope) {
        const subjectIds = new Set(
          load()
            .subjects.filter((s) => s.courseId === courseScope)
            .map((s) => s.id),
        );
        pool = pool.filter((c) => subjectIds.has(c.subjectId));
      }
      return pool.find((c) => c.title.toLowerCase() === lower)?.id;
    };

    const mergeIntoExistingContent = async (
      contentId: string,
      c: NonNullable<AtlasAiPayload["contents"]>[number],
    ) => {
      const existing = load().contents.find((x) => x.id === contentId);
      if (!existing) throw new Error(`Conteúdo destino ${contentId} não encontrado`);
      const notesMd = mergeText(existing.notesMd, c.notesMd);
      const summaryMd = mergeText(existing.summaryMd, c.summaryMd);
      const formulasMd = mergeText(existing.formulasMd, c.formulasMd);
      const examplesMd = mergeText(existing.examplesMd, c.examplesMd);
      await this.updateContent(contentId, {
        subjectId: existing.subjectId,
        title: existing.title,
        notesMd,
        summaryMd,
        formulasMd,
        examplesMd,
        notesAiMd: mergeText(existing.notesAiMd, c.notesMd),
        summaryAiMd: mergeText(existing.summaryAiMd, c.summaryMd),
        formulasAiMd: mergeText(existing.formulasAiMd, c.formulasMd),
        examplesAiMd: mergeText(existing.examplesAiMd, c.examplesMd),
      });
      contentIdByTitle.set(existing.title.toLowerCase(), contentId);
      if (c.title) contentIdByTitle.set(c.title.toLowerCase(), contentId);
      created.materialsMerged++;
      return existing;
    };

    const importContent = async (
      subjectId: string,
      c: NonNullable<AtlasAiPayload["contents"]>[number],
      unitId?: string | null,
    ) => {
      const targetContentId = c.contentId || dest.contentId;
      if (targetContentId && load().contents.some((x) => x.id === targetContentId)) {
        return mergeIntoExistingContent(targetContentId, c);
      }
      const resolvedUnitId =
        unitId ??
        dest.unitId ??
        (c.unitId && load().units.some((u) => u.id === c.unitId) ? c.unitId : undefined) ??
        (c.unitName
          ? (await reuseOrCreateUnit(subjectId, { name: c.unitName })).id
          : undefined);
      const content = await this.createContent({
        subjectId,
        unitId: resolvedUnitId,
        title: c.title,
        description: c.description,
        difficulty: c.difficulty,
        priority: c.priority,
        mastery: c.mastery,
        notesMd: c.notesMd,
        summaryMd: c.summaryMd,
        formulasMd: c.formulasMd,
        examplesMd: c.examplesMd,
        notesAiMd: c.notesMd,
        summaryAiMd: c.summaryMd,
        formulasAiMd: c.formulasMd,
        examplesAiMd: c.examplesMd,
      });
      contentIdByTitle.set(c.title.toLowerCase(), content.id);
      created.contents++;
      return content;
    };

    const importSubjectTree = async (
      courseId: string,
      sub: NonNullable<AtlasAiPayload["subjects"]>[number],
    ) => {
      const subject = await reuseOrCreateSubject(courseId, sub);
      for (const u of sub.units ?? []) {
        const unit =
          dest.unitId && dest.placement === "existing_unit"
            ? (load().units.find((x) => x.id === dest.unitId) ??
              (await reuseOrCreateUnit(subject.id, u)))
            : await reuseOrCreateUnit(subject.id, u);
        for (const c of u.contents ?? []) {
          await importContent(subject.id, c, unit.id);
        }
      }
      for (const c of sub.contents ?? []) {
        await importContent(subject.id, c, dest.unitId);
      }
    };

    // Cursos no payload: só cria se destino permitir new_course / full course
    if (data.courses?.length) {
      if (dest.courseId && dest.placement !== "new_course") {
        // Força destino: importa subjects do payload no curso selecionado
        for (const courseIn of data.courses) {
          for (const sub of courseIn.subjects ?? []) {
            await importSubjectTree(dest.courseId, sub);
          }
        }
      } else {
        for (const courseIn of data.courses ?? []) {
          const course = await reuseOrCreateCourse(
            courseIn.name,
            courseIn.description,
            courseIn.kind,
          );
          for (const sub of courseIn.subjects ?? []) {
            await importSubjectTree(course.id, sub);
          }
        }
      }
    }

    const targetCourseId = await resolveTargetCourseId();

    // Disciplinas top-level → curso de destino (nunca inventa curso paralelo)
    if (data.subjects?.length) {
      for (const sub of data.subjects) {
        if (dest.subjectId && dest.placement === "existing_subject") {
          // Unidade/conteúdo dentro de disciplina existente
          const subject = load().subjects.find((x) => x.id === dest.subjectId);
          if (!subject) throw new Error("Disciplina de destino não encontrada");
          subjectIdByName.set(subject.name.toLowerCase(), subject.id);
          for (const u of sub.units ?? []) {
            const unit = await reuseOrCreateUnit(subject.id, {
              ...u,
              unitId: dest.unitId,
            });
            for (const c of u.contents ?? []) {
              await importContent(subject.id, c, unit.id);
            }
          }
          for (const c of sub.contents ?? []) {
            await importContent(subject.id, c, dest.unitId);
          }
          // Se o JSON trouxe só o nome da disciplina (sem units/contents), cria a disciplina
          // apenas quando placement pede nova disciplina no curso
        } else if (dest.subjectId && !sub.units?.length && !sub.contents?.length) {
          subjectIdByName.set(sub.name.toLowerCase(), dest.subjectId);
        } else {
          await importSubjectTree(targetCourseId, {
            ...sub,
            subjectId: dest.subjectId && dest.placement !== "existing_course" ? dest.subjectId : sub.subjectId,
          });
        }
      }
    }

    let importSubject = load().subjects.find(
      (x) => x.name === "Importação IA" && x.courseId === targetCourseId,
    );
    const needsFallbackSubject =
      (data.contents?.length ?? 0) > 0 ||
      (data.exercises?.length ?? 0) > 0 ||
      (data.flashcards?.length ?? 0) > 0;
    if (!importSubject && needsFallbackSubject && !dest.subjectId) {
      importSubject = await this.createSubject({
        courseId: targetCourseId,
        name: "Importação IA",
      });
      created.subjects++;
    }

    const defaultSubjectId = dest.subjectId ?? importSubject?.id;

    for (const c of data.contents ?? []) {
      if (dest.contentId) {
        await mergeIntoExistingContent(dest.contentId, c);
        continue;
      }
      let subjectId = dest.subjectId ?? c.subjectId;
      if (!subjectId && c.subjectName) {
        subjectId = findSubjectInScope(c.subjectName);
      }
      await importContent(subjectId ?? defaultSubjectId!, c, dest.unitId ?? c.unitId);
    }

    for (const e of data.exercises ?? []) {
      let subjectId = dest.subjectId ?? e.subjectId;
      if (!subjectId && e.subjectName) {
        subjectId = findSubjectInScope(e.subjectName);
      }
      let contentId = dest.contentId ?? e.contentId;
      if (!contentId && e.contentTitle) {
        contentId = findContentInScope(e.contentTitle, subjectId);
      }
      await this.createExercise({
        subjectId: subjectId ?? defaultSubjectId,
        contentId,
        title: e.title,
        stemMd: e.stemMd,
        kind: e.kind,
        optionsJson: e.options ? JSON.stringify(e.options) : undefined,
        answerMd: e.answerMd,
        solutionMd: e.solutionMd,
        difficulty: e.difficulty,
        tags: e.tags,
      });
      created.exercises++;
    }

    for (const t of data.tasks ?? []) {
      await this.createTask({
        ...t,
        subjectId: dest.subjectId ?? t.subjectId,
        contentId: dest.contentId ?? t.contentId,
      });
      created.tasks++;
    }

    if (data.studyPlan) {
      const contentIds = (data.studyPlan.contentTitles ?? [])
        .map((title) => findContentInScope(title, dest.subjectId))
        .filter((id): id is string => Boolean(id));
      await this.createStudyPlan({
        title: data.studyPlan.title,
        targetDate: data.studyPlan.targetDate,
        notes: data.studyPlan.notes,
        contentIds,
      });
      created.studyPlans++;
    }

    const flashcards = data.flashcards ?? [];
    if (flashcards.length) {
      const deck = await browserV2.createFlashcardDeck({
        name: data.deckName || "Importação IA",
        description: "Importado pela Central de IA",
      });
      for (const fc of flashcards) {
        let subjectId = dest.subjectId ?? fc.subjectId;
        if (!subjectId && fc.subjectName) {
          subjectId = findSubjectInScope(fc.subjectName);
        }
        let contentId = dest.contentId ?? fc.contentId;
        if (!contentId && fc.contentTitle) {
          contentId = findContentInScope(fc.contentTitle, subjectId);
        }
        await browserV2.createFlashcard({
          deckId: deck.id,
          frontMd: fc.frontMd,
          backMd: fc.backMd,
          tags: fc.tags,
          subjectId,
          contentId,
        });
        created.flashcards++;
      }
    }
    return { importId: uid(), status: "applied", created, summary, destination: dest };
  },

  async listTrash(): Promise<TrashItem[]> {
    const s = load();
    const items: TrashItem[] = [];
    for (const c of s.contents) {
      if (c.deletedAt) {
        items.push({
          entityType: "content",
          entityId: c.id,
          title: c.title,
          deletedAt: c.deletedAt,
        });
      }
    }
    for (const e of s.exercises) {
      if (e.deletedAt) {
        items.push({
          entityType: "exercise",
          entityId: e.id,
          title: e.title,
          deletedAt: e.deletedAt,
        });
      }
    }
    for (const u of s.units) {
      if (u.deletedAt) {
        items.push({
          entityType: "unit",
          entityId: u.id,
          title: u.name,
          deletedAt: u.deletedAt,
        });
      }
    }
    for (const p of s.studyPlans) {
      if (p.deletedAt) {
        items.push({
          entityType: "study_plan",
          entityId: p.id,
          title: p.title,
          deletedAt: p.deletedAt,
        });
      }
    }
    return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  },

  async restoreTrashItem(entityType: TrashEntityType, entityId: string) {
    const s = load();
    if (entityType === "content") {
      const c = s.contents.find((x) => x.id === entityId);
      if (c) {
        c.deletedAt = null;
        c.updatedAt = nowIso();
        log(s, "restore", `Conteúdo restaurado: ${c.title}`, "content", entityId);
      }
    } else if (entityType === "exercise") {
      const e = s.exercises.find((x) => x.id === entityId);
      if (e) {
        e.deletedAt = null;
        e.updatedAt = nowIso();
        log(s, "restore", `Exercício restaurado: ${e.title}`, "exercise", entityId);
      }
    } else if (entityType === "unit") {
      const u = s.units.find((x) => x.id === entityId);
      if (u) {
        u.deletedAt = null;
        u.updatedAt = nowIso();
        log(s, "restore", `Unidade restaurada: ${u.name}`, "unit", entityId);
      }
    } else if (entityType === "study_plan") {
      const p = s.studyPlans.find((x) => x.id === entityId);
      if (p) {
        p.deletedAt = null;
        p.updatedAt = nowIso();
        log(s, "restore", `Plano restaurado: ${p.title}`, "study_plan", entityId);
      }
    }
    save(s);
  },

  async purgeTrashItem(entityType: TrashEntityType, entityId: string) {
    const s = load();
    if (entityType === "content") {
      s.contents = s.contents.filter((c) => c.id !== entityId);
    } else if (entityType === "exercise") {
      s.exercises = s.exercises.filter((e) => e.id !== entityId);
      s.attempts = s.attempts.filter((a) => a.exerciseId !== entityId);
    } else if (entityType === "unit") {
      s.units = s.units.filter((u) => u.id !== entityId);
      for (const c of s.contents) {
        if (c.unitId === entityId) c.unitId = null;
      }
    } else if (entityType === "study_plan") {
      s.studyPlans = s.studyPlans.filter((p) => p.id !== entityId);
      s.studyPlanItems = s.studyPlanItems.filter((i) => i.planId !== entityId);
    }
    log(s, "purge", `Exclusão permanente (${entityType})`, entityType, entityId);
    save(s);
  },
  async getSetting(key: string) {
    return load().settings[key] ?? null;
  },
  async setSetting(key: string, value: string) {
    const s = load();
    s.settings[key] = value;
    save(s);
  },
  async listSettings() {
    return load().settings;
  },

  // --- v0.2 (delegado a browserV2) ---
  listDashboardItems: () => browserV2.listDashboardItems(),
  saveDashboardLayout: (items: Parameters<typeof browserV2.saveDashboardLayout>[0]) =>
    browserV2.saveDashboardLayout(items),
  addDashboardItem: (
    widgetType: string,
    customWidgetId?: string,
    size?: string,
  ) => browserV2.addDashboardItem(widgetType, customWidgetId, size),
  removeDashboardItem: (id: string) => browserV2.removeDashboardItem(id),
  resetDashboardLayout: () => browserV2.resetDashboardLayout(),
  listCustomWidgets: () => browserV2.listCustomWidgets(),
  createCustomWidget: (input: Parameters<typeof browserV2.createCustomWidget>[0]) =>
    browserV2.createCustomWidget(input),
  updateCustomWidget: (id: string, input: Parameters<typeof browserV2.updateCustomWidget>[1]) =>
    browserV2.updateCustomWidget(id, input),
  deleteCustomWidget: (id: string) => browserV2.deleteCustomWidget(id),
  listFlashcardDecks: () => browserV2.listFlashcardDecks(),
  createFlashcardDeck: (input: Parameters<typeof browserV2.createFlashcardDeck>[0]) =>
    browserV2.createFlashcardDeck(input),
  deleteFlashcardDeck: (id: string) => browserV2.deleteFlashcardDeck(id),
  listFlashcards: (deckId?: string) => browserV2.listFlashcards(deckId),
  createFlashcard: (input: Parameters<typeof browserV2.createFlashcard>[0]) =>
    browserV2.createFlashcard(input),
  updateFlashcard: (id: string, input: Parameters<typeof browserV2.updateFlashcard>[1]) =>
    browserV2.updateFlashcard(id, input),
  deleteFlashcard: (id: string) => browserV2.deleteFlashcard(id),
  duplicateFlashcard: (id: string) => browserV2.duplicateFlashcard(id),
  getDueFlashcards: (deckId?: string, limit?: number) =>
    browserV2.getDueFlashcards(deckId, limit),
  reviewFlashcard: (id: string, rating: string) => browserV2.reviewFlashcard(id, rating),
  importFlashcardsBulk: (deckId: string, cards: Parameters<typeof browserV2.importFlashcardsBulk>[1]) =>
    browserV2.importFlashcardsBulk(deckId, cards),
  getStats: (subjectId?: string, days?: number) => browserV2.getStats(subjectId, days),
  logUpdateCheck: (input: Parameters<typeof browserV2.logUpdateCheck>[0]) =>
    browserV2.logUpdateCheck(input),
  listUpdateHistory: () => browserV2.listUpdateHistory(),

  resetDemo() {
    localStorage.removeItem(KEY);
    localStorage.removeItem("atlas.browser.v2");
  },
};
