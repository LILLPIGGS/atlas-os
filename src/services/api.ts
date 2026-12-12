import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/utils";
import { timedInvoke } from "@/lib/ipcTelemetry";
import { withDataEvents } from "@/lib/dataEvents";
import { browserApi } from "@/services/db/browserStore";
import { browserV40 } from "@/services/db/browserV40";
import { browserAi } from "@/services/db/browserAi";
import { browserDocuments } from "@/services/db/browserDocuments";
import { browserKnowledge } from "@/services/db/browserKnowledge";
import type { AssistantId } from "@/ai/types";

/** ATL-038 — resultado do diagnóstico de integridade acadêmica (`commands/integrity.rs`). */
export type AcademicIntegrityIssue = {
  kind: string;
  severity: "hidden" | "inconsistent" | "orphan";
  entityType: string;
  entityId: string;
  title: string;
  detail: string;
  suggestion: string;
  ambiguous: boolean;
};
export type AcademicIntegrityReport = {
  checkedAt: string;
  activeContents: number;
  activeUnits: number;
  issues: AcademicIntegrityIssue[];
};
import type {
  Assessment,
  Content,
  Course,
  DashboardData,
  Exercise,
  ExerciseAttempt,
  Goal,
  StudyPlan,
  StudyPlanItem,
  Subject,
  Task,
  TrashEntityType,
  TrashItem,
  Unit,
} from "@/types/models";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Comando Tauri indisponível no navegador: ${cmd}`);
  }
  return timedInvoke(cmd, () => invoke<T>(cmd, args));
}

/**
 * 0.6.0 (Mini Atlas): toda mutação confirmada é anunciada em `dataEvents`, para que o Atlas
 * principal e o Mini Atlas — que compartilham este mesmo `api` — se atualizem sozinhos.
 */
export const api = withDataEvents({
  listCourses: (includeArchived?: boolean) =>
    isTauri()
      ? call<Course[]>("list_courses", { includeArchived })
      : browserApi.listCourses(includeArchived),
  createCourse: (input: { name: string; description?: string; kind?: string }) =>
    isTauri() ? call<Course>("create_course", { input }) : browserApi.createCourse(input),
  updateCourse: (id: string, input: { name: string; description?: string; kind?: string }) =>
    isTauri() ? call<Course>("update_course", { id, input }) : browserApi.updateCourse(id, input),
  deleteCourse: (id: string) =>
    isTauri() ? call<void>("delete_course", { id }) : browserApi.deleteCourse(id),
  archiveCourse: (id: string, archived: boolean) =>
    isTauri()
      ? call<void>("archive_course", { id, archived })
      : browserApi.archiveCourse(id, archived),

  listSubjects: (courseId?: string, status?: string) =>
    isTauri()
      ? call<Subject[]>("list_subjects", { courseId, status })
      : browserApi.listSubjects(courseId, status),
  getSubject: (id: string) =>
    isTauri() ? call<Subject | null>("get_subject", { id }) : browserApi.getSubject(id),
  createSubject: (input: {
    courseId: string;
    name: string;
    code?: string;
    professor?: string;
    syllabus?: string;
    color?: string;
    semesterId?: string;
  }) => (isTauri() ? call<Subject>("create_subject", { input }) : browserApi.createSubject(input)),
  updateSubject: (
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
  ) =>
    isTauri() ? call<Subject>("update_subject", { id, input }) : browserApi.updateSubject(id, input),
  deleteSubject: (id: string) =>
    isTauri() ? call<void>("delete_subject", { id }) : browserApi.deleteSubject(id),

  listUnits: (subjectId: string) =>
    isTauri() ? call<Unit[]>("list_units", { subjectId }) : browserApi.listUnits(subjectId),
  getUnit: (id: string) =>
    isTauri() ? call<Unit | null>("get_unit", { id }) : browserApi.getUnit(id),
  createUnit: (input: {
    subjectId: string;
    name: string;
    position?: number;
    description?: string;
    objectivesMd?: string;
  }) => (isTauri() ? call<Unit>("create_unit", { input }) : browserApi.createUnit(input)),
  updateUnit: (
    id: string,
    input: {
      name: string;
      description?: string | null;
      objectivesMd?: string | null;
      position?: number;
    },
  ) => (isTauri() ? call<Unit>("update_unit", { id, input }) : browserApi.updateUnit(id, input)),
  deleteUnit: (id: string) =>
    isTauri() ? call<void>("delete_unit", { id }) : browserApi.deleteUnit(id),

  listContents: (subjectId?: string, mastery?: string) =>
    isTauri()
      ? call<Content[]>("list_contents", { subjectId, mastery })
      : browserApi.listContents(subjectId, mastery),
  getContent: (id: string) =>
    isTauri() ? call<Content | null>("get_content", { id }) : browserApi.getContent(id),
  createContent: (input: Partial<Content> & { subjectId: string; title: string }) =>
    isTauri() ? call<Content>("create_content", { input }) : browserApi.createContent(input),
  updateContent: (id: string, input: Partial<Content> & { subjectId: string; title: string }) =>
    isTauri()
      ? call<Content>("update_content", { id, input })
      : browserApi.updateContent(id, input),
  saveContentNotes: (
    id: string,
    notes: {
      notesMd?: string | null;
      summaryMd?: string | null;
      formulasMd?: string | null;
      examplesMd?: string | null;
    },
  ) =>
    isTauri()
      ? call<Content>("save_content_notes", { id, ...notes })
      : browserApi.saveContentNotes(id, notes),
  updateContentMastery: (id: string, mastery: string, confidence?: number) =>
    isTauri()
      ? call<Content>("update_content_mastery", { id, mastery, confidence })
      : browserApi.updateContentMastery(id, mastery, confidence),
  updateContentPriority: (id: string, priority: number) =>
    isTauri()
      ? call<Content>("update_content_priority", { id, priority })
      : browserApi.updateContentPriority(id, priority),
  deleteContent: (id: string) =>
    isTauri() ? call<void>("delete_content", { id }) : browserApi.deleteContent(id),
  reorderContents: (contentIds: string[]) =>
    isTauri()
      ? call<void>("reorder_contents", { contentIds })
      : browserApi.reorderContents(contentIds),

  listAssessments: (subjectId?: string, upcomingOnly?: boolean) =>
    isTauri()
      ? call<Assessment[]>("list_assessments", { subjectId, upcomingOnly })
      : browserApi.listAssessments(subjectId, upcomingOnly),
  createAssessment: (input: {
    subjectId: string;
    title: string;
    kind: string;
    dueDate?: string;
    weight?: number;
    maxScore?: number;
    score?: number;
    notes?: string;
  }) =>
    isTauri()
      ? call<Assessment>("create_assessment", { input })
      : browserApi.createAssessment(input),
  updateAssessment: (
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
  ) =>
    isTauri()
      ? call<Assessment>("update_assessment", { id, input })
      : browserApi.updateAssessment(id, input),
  deleteAssessment: (id: string) =>
    isTauri() ? call<void>("delete_assessment", { id }) : browserApi.deleteAssessment(id),

  listExercises: (subjectId?: string, contentId?: string, difficulty?: number) =>
    isTauri()
      ? call<Exercise[]>("list_exercises", { subjectId, contentId, difficulty })
      : browserApi.listExercises(subjectId, contentId, difficulty),
  getExercise: (id: string) =>
    isTauri() ? call<Exercise | null>("get_exercise", { id }) : browserApi.getExercise(id),
  createExercise: (input: {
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
  }) =>
    isTauri() ? call<Exercise>("create_exercise", { input }) : browserApi.createExercise(input),
  updateExercise: (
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
  ) =>
    isTauri()
      ? call<Exercise>("update_exercise", { id, input })
      : browserApi.updateExercise(id, input),
  deleteExercise: (id: string) =>
    isTauri() ? call<void>("delete_exercise", { id }) : browserApi.deleteExercise(id),
  deleteExercisesBulk: (ids: string[]) =>
    isTauri()
      ? call<number>("delete_exercises_bulk", { ids })
      : browserApi.deleteExercisesBulk(ids),
  recordAttempt: (input: {
    exerciseId: string;
    answerGiven?: string;
    isCorrect?: boolean;
    timeSpentSec?: number;
  }) =>
    isTauri()
      ? call<ExerciseAttempt>("record_attempt", { input })
      : browserApi.recordAttempt(input),
  listIncorrectAttempts: (limit?: number) =>
    isTauri()
      ? call<
          {
            id: string;
            exerciseId: string;
            exerciseTitle: string;
            subjectId?: string | null;
            answerGiven?: string | null;
            createdAt: string;
          }[]
        >("list_incorrect_attempts", { limit })
      : browserApi.listIncorrectAttempts(limit),
  createExerciseSession: (
    subjectId?: string,
    contentId?: string,
    difficulty?: number,
    limit?: number,
  ) =>
    isTauri()
      ? call<Exercise[]>("create_exercise_session", { subjectId, contentId, difficulty, limit })
      : browserApi.createExerciseSession(subjectId, contentId, difficulty, limit),

  listTasks: (status?: string) =>
    isTauri() ? call<Task[]>("list_tasks", { status }) : browserApi.listTasks(status),
  createTask: (input: {
    title: string;
    description?: string;
    dueDate?: string;
    priority?: number;
    status?: string;
    subjectId?: string;
    contentId?: string;
  }) => (isTauri() ? call<Task>("create_task", { input }) : browserApi.createTask(input)),
  updateTask: (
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
  ) => (isTauri() ? call<Task>("update_task", { id, input }) : browserApi.updateTask(id, input)),
  deleteTask: (id: string) =>
    isTauri() ? call<void>("delete_task", { id }) : browserApi.deleteTask(id),

  listGoals: () => (isTauri() ? call<Goal[]>("list_goals") : browserApi.listGoals()),
  createGoal: (input: {
    title: string;
    description?: string;
    targetDate?: string;
    status?: string;
    progress?: number;
  }) => (isTauri() ? call<Goal>("create_goal", { input }) : browserApi.createGoal(input)),
  updateGoal: (
    id: string,
    input: {
      title: string;
      description?: string;
      targetDate?: string;
      status?: string;
      progress?: number;
    },
  ) => (isTauri() ? call<Goal>("update_goal", { id, input }) : browserApi.updateGoal(id, input)),
  deleteGoal: (id: string) =>
    isTauri() ? call<void>("delete_goal", { id }) : browserApi.deleteGoal(id),

  listStudyPlans: () =>
    isTauri() ? call<StudyPlan[]>("list_study_plans") : browserApi.listStudyPlans(),
  createStudyPlan: (input: {
    title: string;
    targetDate?: string;
    notes?: string;
    contentIds?: string[];
  }) =>
    isTauri()
      ? call<StudyPlan>("create_study_plan", { input })
      : browserApi.createStudyPlan(input),
  deleteStudyPlan: (id: string) =>
    isTauri() ? call<void>("delete_study_plan", { id }) : browserApi.deleteStudyPlan(id),
  archiveStudyPlan: (id: string, archived = true) =>
    isTauri()
      ? call<void>("archive_study_plan", { id, archived })
      : browserApi.archiveStudyPlan(id, archived),
  listStudyPlanItems: (planId: string) =>
    isTauri()
      ? call<StudyPlanItem[]>("list_study_plan_items", { planId })
      : browserApi.listStudyPlanItems(planId),

  listTrash: () =>
    isTauri() ? call<TrashItem[]>("list_trash") : browserApi.listTrash(),
  restoreTrashItem: (entityType: TrashEntityType, entityId: string) =>
    isTauri()
      ? call<void>("restore_trash_item", { entityType, entityId })
      : browserApi.restoreTrashItem(entityType, entityId),
  purgeTrashItem: (entityType: TrashEntityType, entityId: string) =>
    isTauri()
      ? call<void>("purge_trash_item", { entityType, entityId })
      : browserApi.purgeTrashItem(entityType, entityId),
  updateStudyPlanItemStatus: (id: string, status: string) =>
    isTauri()
      ? call<void>("update_study_plan_item_status", { id, status })
      : browserApi.updateStudyPlanItemStatus(id, status),
  redistributeStudyPlan: (planId: string) =>
    isTauri()
      ? call<StudyPlanItem[]>("redistribute_study_plan", { planId })
      : browserApi.redistributeStudyPlan(planId),

  getDashboard: () =>
    isTauri() ? call<DashboardData>("get_dashboard") : browserApi.getDashboard(),
  updateDashboardWidgets: (
    widgets: { widgetKey: string; enabled: boolean; position: number }[],
  ) =>
    isTauri()
      ? call<void>("update_dashboard_widgets", { widgets })
      : browserApi.updateDashboardWidgets(widgets),

  searchGlobal: (query: string) =>
    isTauri()
      ? call<{
          subjects: { id: string; name: string; type: string }[];
          contents: { id: string; name: string; type: string }[];
          exercises: { id: string; name: string; type: string }[];
        }>("search_global", { query })
      : browserApi.searchGlobal(query),

  exportJson: () => (isTauri() ? call<string>("export_json") : browserApi.exportJson()),
  exportCsv: (table: string) =>
    isTauri() ? call<string>("export_csv", { table }) : browserApi.exportCsv(table),
  exportMarkdownNotes: () =>
    isTauri() ? call<string>("export_markdown_notes") : browserApi.exportMarkdownNotes(),
  createBackup: () =>
    isTauri() ? call<string>("create_backup") : browserApi.createBackup(),
  getDataPath: () => (isTauri() ? call<string>("get_data_path") : browserApi.getDataPath()),
  listSemesters: (courseId: string) =>
    isTauri()
      ? call<import("@/types/models").Semester[]>("list_semesters", { courseId })
      : browserApi.listSemesters(courseId),
  createSemester: (input: {
    courseId: string;
    name: string;
    startDate?: string;
    endDate?: string;
  }) =>
    isTauri()
      ? call<import("@/types/models").Semester>("create_semester", { input })
      : browserApi.createSemester(input),

  importAtlasPayload: (input: {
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
  }) =>
    isTauri()
      ? call<unknown>("import_atlas_payload", { input })
      : browserApi.importAtlasPayload(input),
  /** ATL-010: diálogo "Salvar como" e gravação no host. Devolve o caminho salvo ou `null` (cancelado). */
  saveTextFileAs: (defaultName: string, contents: string, filterName: string, extension: string) =>
    isTauri()
      ? call<string | null>("save_text_file_as", { defaultName, contents, filterName, extension })
      : Promise.resolve(null),

  getSetting: (key: string) =>
    isTauri() ? call<string | null>("get_setting", { key }) : browserApi.getSetting(key),
  setSetting: (key: string, value: string) =>
    isTauri() ? call<void>("set_setting", { key, value }) : browserApi.setSetting(key, value),
  listSettings: () =>
    isTauri()
      ? call<Record<string, string>>("list_settings")
      : browserApi.listSettings(),

  // --- v0.2 ---
  listDashboardItems: () =>
    isTauri()
      ? call<import("@/types/v2").DashboardItem[]>("list_dashboard_items")
      : browserApi.listDashboardItems(),
  saveDashboardLayout: (items: import("@/types/v2").DashboardItemUpdate[]) =>
    isTauri()
      ? call<void>("save_dashboard_layout", { items })
      : browserApi.saveDashboardLayout(items),
  addDashboardItem: (widgetType: string, customWidgetId?: string, size?: string) =>
    isTauri()
      ? call<import("@/types/v2").DashboardItem>("add_dashboard_item", {
          widgetType,
          customWidgetId,
          size,
        })
      : browserApi.addDashboardItem(widgetType, customWidgetId, size),
  removeDashboardItem: (id: string) =>
    isTauri()
      ? call<void>("remove_dashboard_item", { id })
      : browserApi.removeDashboardItem(id),
  resetDashboardLayout: () =>
    isTauri()
      ? call<import("@/types/v2").DashboardItem[]>("reset_dashboard_layout")
      : browserApi.resetDashboardLayout(),
  listCustomWidgets: () =>
    isTauri()
      ? call<import("@/types/v2").CustomWidget[]>("list_custom_widgets")
      : browserApi.listCustomWidgets(),
  createCustomWidget: (input: import("@/types/v2").CustomWidgetInput) =>
    isTauri()
      ? call<import("@/types/v2").CustomWidget>("create_custom_widget", { input })
      : browserApi.createCustomWidget(input),
  updateCustomWidget: (id: string, input: import("@/types/v2").CustomWidgetInput) =>
    isTauri()
      ? call<import("@/types/v2").CustomWidget>("update_custom_widget", { id, input })
      : browserApi.updateCustomWidget(id, input),
  deleteCustomWidget: (id: string) =>
    isTauri()
      ? call<void>("delete_custom_widget", { id })
      : browserApi.deleteCustomWidget(id),

  listFlashcardDecks: () =>
    isTauri()
      ? call<import("@/types/v2").FlashcardDeck[]>("list_flashcard_decks")
      : browserApi.listFlashcardDecks(),
  createFlashcardDeck: (input: {
    name: string;
    description?: string;
    subjectId?: string;
    contentId?: string;
  }) =>
    isTauri()
      ? call<import("@/types/v2").FlashcardDeck>("create_flashcard_deck", { input })
      : browserApi.createFlashcardDeck(input),
  deleteFlashcardDeck: (id: string) =>
    isTauri()
      ? call<void>("delete_flashcard_deck", { id })
      : browserApi.deleteFlashcardDeck(id),
  listFlashcards: (deckId?: string) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard[]>("list_flashcards", { deckId })
      : browserApi.listFlashcards(deckId),
  createFlashcard: (input: import("@/types/v2").CardInput) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard>("create_flashcard", { input })
      : browserApi.createFlashcard(input),
  updateFlashcard: (id: string, input: import("@/types/v2").CardInput) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard>("update_flashcard", { id, input })
      : browserApi.updateFlashcard(id, input),
  deleteFlashcard: (id: string) =>
    isTauri()
      ? call<void>("delete_flashcard", { id })
      : browserApi.deleteFlashcard(id),
  duplicateFlashcard: (id: string) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard>("duplicate_flashcard", { id })
      : browserApi.duplicateFlashcard(id),
  getDueFlashcards: (deckId?: string, limit?: number) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard[]>("get_due_flashcards", { deckId, limit })
      : browserApi.getDueFlashcards(deckId, limit),
  reviewFlashcard: (id: string, rating: string) =>
    isTauri()
      ? call<import("@/types/v2").Flashcard>("review_flashcard", { id, rating })
      : browserApi.reviewFlashcard(id, rating),
  importFlashcardsBulk: (deckId: string, cards: import("@/types/v2").CardInput[]) =>
    isTauri()
      ? call<number>("import_flashcards_bulk", { deckId, cards })
      : browserApi.importFlashcardsBulk(deckId, cards),

  getStats: (subjectId?: string, days?: number) =>
    isTauri()
      ? call<import("@/types/v2").StatsPayload>("get_stats", { subjectId, days })
      : browserApi.getStats(subjectId, days),
  // ---- 0.5.2.6 Study Flow: sessões, domínio, relações, navegação ----
  // Regras de domínio ficam no host (Rust). No modo navegador estas funções não existem:
  // a interface mostra que o recurso só funciona no aplicativo instalado.
  startStudySession: (kind: import("@/types/study").StudySessionKind, contentId: string | null, itemIds: string[]) =>
    call<import("@/types/study").StudySession>("start_study_session", { kind, contentId, itemIds }),
  recordSessionAnswer: (input: {
    sessionId: string;
    itemId: string;
    rating?: "again" | "hard" | "good" | "easy";
    isCorrect?: boolean;
    answerGiven?: string;
  }) => call<import("@/types/study").SessionAnswerResult>("record_session_answer", { input }),
  finishStudySession: (sessionId: string, endedEarly: boolean) =>
    call<import("@/types/study").SessionSummary>("finish_study_session", { sessionId, endedEarly }),
  getStudySessionSummary: (sessionId: string) =>
    call<import("@/types/study").SessionSummary>("get_study_session_summary", { sessionId }),
  getStudySession: (sessionId: string) =>
    call<import("@/types/study").SessionDetail>("get_study_session", { sessionId }),
  // ---- 0.6.0: exercícios com vários conteúdos ----
  /** Desempenho por conteúdo; exercícios com vários conteúdos contam uma vez em cada um. */
  getContentPerformance: (subjectId?: string, days?: number) =>
    isTauri()
      ? call<import("@/types/study").ContentPerformance[]>("get_content_performance", { subjectId, days })
      : Promise.resolve([] as import("@/types/study").ContentPerformance[]),
  /** Todos os conteúdos de um exercício (principal primeiro). */
  listExerciseContents: (exerciseId: string) =>
    isTauri() ? call<string[]>("list_exercise_contents", { exerciseId }) : Promise.resolve([] as string[]),
  listRelatedMaterials: (contentId: string) =>
    isTauri()
      ? call<import("@/types/study").RelatedMaterials>("list_related_materials", { contentId })
      : browserRelatedMaterials(contentId),
  linkMaterials: (input: import("@/types/study").LinkInput) => call<string>("link_materials", { input }),
  unlinkMaterial: (id: string) => call<void>("unlink_material", { id }),
  getContentNeighbors: (contentId: string) =>
    isTauri()
      ? call<import("@/types/study").ContentNeighbors>("get_content_neighbors", { contentId })
      : browserContentNeighbors(contentId),
  getAppVersion: () =>
    isTauri() ? call<string>("get_app_version") : Promise.resolve("0.4.0-web"),
  logUpdateCheck: (input: {
    fromVersion?: string;
    toVersion?: string;
    notes?: string;
    status: string;
  }) =>
    isTauri()
      ? call<void>("log_update_check", input)
      : browserApi.logUpdateCheck(input),
  listUpdateHistory: () =>
    isTauri()
      ? call<import("@/types/v2").UpdateHistoryItem[]>("list_update_history")
      : browserApi.listUpdateHistory(),

  // —— Atlas 0.4.0 ——
  listDoubts: (filters?: { status?: string; subjectId?: string; contentId?: string }) =>
    isTauri()
      ? call<import("@/domain/studyDoubts").StudyDoubt[]>("list_study_doubts", { filters })
      : Promise.resolve(browserV40.listDoubts(filters)),
  createDoubt: (
    input: Omit<
      import("@/domain/studyDoubts").StudyDoubt,
      "id" | "createdAt" | "updatedAt" | "status"
    > & { status?: string },
  ) =>
    isTauri()
      ? call<import("@/domain/studyDoubts").StudyDoubt>("create_study_doubt", { input })
      : Promise.resolve(browserV40.createDoubt(input)),
  updateDoubt: (id: string, patch: Partial<import("@/domain/studyDoubts").StudyDoubt>) =>
    isTauri()
      ? call<import("@/domain/studyDoubts").StudyDoubt>("update_study_doubt", { id, patch })
      : Promise.resolve(browserV40.updateDoubt(id, patch)),
  deleteDoubt: (id: string) =>
    isTauri()
      ? call<void>("delete_study_doubt", { id })
      : Promise.resolve(browserV40.deleteDoubt(id)),

  markContentStarted: async (contentId: string) => {
    if (isTauri()) {
      return call<{ startedAt: string; content: import("@/types/models").Content }>(
        "mark_content_started",
        { contentId },
      );
    }
    const startedAt = browserV40.markContentStarted(contentId);
    const content = await browserApi.getContent(contentId);
    if (content && content.mastery === "not_started") {
      const updated = await browserApi.updateContentMastery(contentId, "studying");
      return { startedAt, content: { ...updated, startedAt } };
    }
    return { startedAt, content: content ? { ...content, startedAt } : null };
  },

  listLibrary: () =>
    isTauri()
      ? call<import("@/services/db/browserV40").LibraryItem[]>("list_library_items")
      : Promise.resolve(browserV40.listLibrary()),
  createLibraryItem: (input: Partial<import("@/services/db/browserV40").LibraryItem> & { title: string }) =>
    isTauri()
      ? call("create_library_item", { input })
      : Promise.resolve(browserV40.createLibraryItem(input)),
  updateLibraryItem: (id: string, patch: Partial<import("@/services/db/browserV40").LibraryItem>) =>
    isTauri()
      ? call("update_library_item", { id, patch })
      : Promise.resolve(browserV40.updateLibraryItem(id, patch)),
  deleteLibraryItem: (id: string) =>
    isTauri()
      ? call<void>("delete_library_item", { id })
      : Promise.resolve(browserV40.deleteLibraryItem(id)),
  importLibraryPdf: (input: {
    sourcePath: string;
    title?: string;
    subjectId?: string;
    category?: string;
    notes?: string;
  }) =>
    isTauri()
      ? call<import("@/services/db/browserV40").LibraryItem>("import_library_pdf", {
          sourcePath: input.sourcePath,
          title: input.title ?? null,
          subjectId: input.subjectId ?? null,
          category: input.category ?? null,
          notes: input.notes ?? null,
        })
      : Promise.reject(new Error("Importar PDF pelo caminho só está disponível no app desktop.")),
  readLibraryFile: (path: string) =>
    isTauri()
      ? call<number[]>("read_library_file", { path }).then((arr) => Uint8Array.from(arr))
      : Promise.reject(new Error("Leitura de arquivo local só no app desktop.")),

  listMindMaps: () =>
    isTauri()
      ? call<import("@/services/db/browserV40").MindMap[]>("list_mind_maps")
      : Promise.resolve(browserV40.listMindMaps()),
  createMindMap: (input: {
    title: string;
    subjectId?: string;
    contentId?: string;
    graphJson?: string;
  }) =>
    isTauri()
      ? call("create_mind_map", { input })
      : Promise.resolve(browserV40.createMindMap(input)),
  updateMindMap: (id: string, patch: Partial<import("@/services/db/browserV40").MindMap>) =>
    isTauri()
      ? call("update_mind_map", { id, patch })
      : Promise.resolve(browserV40.updateMindMap(id, patch)),
  deleteMindMap: (id: string) =>
    isTauri()
      ? call<void>("delete_mind_map", { id })
      : Promise.resolve(browserV40.deleteMindMap(id)),

  listSavedGraphs: () =>
    isTauri()
      ? call<import("@/services/db/browserV40").SavedGraph[]>("list_saved_graphs")
      : Promise.resolve(browserV40.listSavedGraphs()),
  createSavedGraph: (input: {
    title: string;
    kind?: string;
    payloadJson?: string;
    subjectId?: string;
    unitId?: string;
    contentId?: string;
  }) =>
    isTauri()
      ? call("create_saved_graph", { input })
      : Promise.resolve(browserV40.createSavedGraph(input)),
  updateSavedGraph: (id: string, patch: Partial<import("@/services/db/browserV40").SavedGraph>) =>
    isTauri()
      ? call("update_saved_graph", { id, patch })
      : Promise.resolve(browserV40.updateSavedGraph(id, patch)),
  deleteSavedGraph: (id: string) =>
    isTauri()
      ? call<void>("delete_saved_graph", { id })
      : Promise.resolve(browserV40.deleteSavedGraph(id)),

  listErrorEntries: () =>
    isTauri()
      ? call<import("@/services/db/browserV40").ErrorEntry[]>("list_error_entries")
      : Promise.resolve(browserV40.listErrorEntries()),
  createErrorEntry: (input: Partial<import("@/services/db/browserV40").ErrorEntry>) =>
    isTauri()
      ? call("create_error_entry", { input })
      : Promise.resolve(browserV40.createErrorEntry(input)),
  updateErrorEntry: (id: string, patch: Partial<import("@/services/db/browserV40").ErrorEntry>) =>
    isTauri()
      ? call("update_error_entry", { id, patch })
      : Promise.resolve(browserV40.updateErrorEntry(id, patch)),

  listSimuladoRuns: () =>
    isTauri()
      ? call<import("@/services/db/browserV40").SimuladoRun[]>("list_simulado_runs")
      : Promise.resolve(browserV40.listSimuladoRuns()),
  saveSimuladoRun: (
    input: Omit<import("@/services/db/browserV40").SimuladoRun, "id" | "createdAt"> & {
      id?: string;
    },
  ) =>
    isTauri()
      ? call("save_simulado_run", { input })
      : Promise.resolve(browserV40.saveSimuladoRun(input)),

  listGrades: (subjectId?: string) =>
    isTauri()
      ? call<import("@/services/db/browserV40").GradeEntry[]>("list_grades", { subjectId })
      : Promise.resolve(browserV40.listGrades(subjectId)),
  createGrade: (
    input: Omit<import("@/services/db/browserV40").GradeEntry, "id" | "createdAt" | "updatedAt">,
  ) =>
    isTauri()
      ? call("create_grade", { input })
      : Promise.resolve(browserV40.createGrade(input)),
  updateGrade: (id: string, patch: Partial<import("@/services/db/browserV40").GradeEntry>) =>
    isTauri()
      ? call("update_grade", { id, patch })
      : Promise.resolve(browserV40.updateGrade(id, patch)),
  deleteGrade: (id: string) =>
    isTauri() ? call<void>("delete_grade", { id }) : Promise.resolve(browserV40.deleteGrade(id)),

  listAiConversations: (assistant?: AssistantId) =>
    isTauri()
      ? call("list_ai_conversations", { assistant: assistant ?? null })
      : Promise.resolve(browserAi.listConversations(assistant)),
  createAiConversation: (input: {
    assistant: AssistantId;
    title?: string;
    contextJson?: string;
  }) =>
    isTauri()
      ? call("create_ai_conversation", { input })
      : Promise.resolve(browserAi.createConversation(input)),
  updateAiConversation: (
    id: string,
    patch: { title?: string; contextJson?: string | null; titleLocked?: boolean },
  ) =>
    isTauri()
      ? call("update_ai_conversation", { id, patch })
      : Promise.resolve(browserAi.updateConversation(id, patch)),
  deleteAiConversation: (id: string) =>
    isTauri()
      ? call<void>("delete_ai_conversation", { id })
      : Promise.resolve(browserAi.deleteConversation(id)),
  listAiMessages: (conversationId: string) =>
    isTauri()
      ? call("list_ai_messages", { conversationId })
      : Promise.resolve(browserAi.listMessages(conversationId)),
  appendAiMessage: (input: {
    conversationId: string;
    role: "user" | "assistant" | "system";
    content: string;
    sourcesJson?: string;
    model?: string;
  }) =>
    isTauri()
      ? call("append_ai_message", { input })
      : Promise.resolve(browserAi.appendMessage(input)),
  logAiError: (source: string, message: string) =>
    isTauri()
      ? call<void>("log_ai_error", { source, message })
      : Promise.resolve(),
  listAiErrors: (limit?: number) =>
    isTauri() ? call("list_ai_errors", { limit: limit ?? 20 }) : Promise.resolve([]),
  /** ATL-038: diagnóstico de integridade acadêmica, somente leitura (só no aplicativo desktop). */
  getAcademicIntegrityReport: () =>
    isTauri()
      ? call<AcademicIntegrityReport>("get_academic_integrity_report")
      : Promise.reject(new Error("O diagnóstico de integridade está disponível no aplicativo instalado.")),
  getDiagnostics: () =>
    isTauri()
      ? call<{
          version: string;
          dbPath: string;
          dbSizeBytes: number;
          counts: Record<string, number>;
          brokenLibraryPaths: { id: string; title: string; path: string }[];
          providers: Record<string, unknown>;
        }>("get_diagnostics")
      : Promise.resolve({
          version: "0.5.2.2-browser",
          dbPath: "localStorage",
          dbSizeBytes: 0,
          counts: {},
          brokenLibraryPaths: [],
          providers: {
            openaiConfigured: Boolean(
              JSON.parse(localStorage.getItem("atlas.ai.secrets.v1") || "{}").openaiApiKey,
            ),
            anthropicConfigured: Boolean(
              JSON.parse(localStorage.getItem("atlas.ai.secrets.v1") || "{}").anthropicApiKey,
            ),
            iatlasEngine:
              JSON.parse(localStorage.getItem("atlas.ai.secrets.v1") || "{}").iatlasEngine ||
              "local",
            credentialStorage: "browser-localStorage-insecure-preview",
          },
        }),

  processLibraryPdfHost: (input: {
    libraryItemId: string;
    path: string;
    subjectId?: string | null;
    contentId?: string | null;
  }) =>
    isTauri()
      ? call<{
          status: string;
          stage?: string;
          progress: number;
          pagesTotal: number;
          pagesDone: number;
          message: string;
          segments?: number;
          engine?: string;
        }>("process_library_pdf_host", { input })
      : Promise.reject(new Error("Extração host só no desktop Tauri")),
  extractLibraryPdfText: (path: string) =>
    isTauri()
      ? call<{
          ok: boolean;
          pagesTotal: number;
          charTotal: number;
          pages: { pageNumber: number; text: string; charCount: number }[];
          engine: string;
        }>("extract_library_pdf_text", { path })
      : Promise.reject(new Error("Extração host só no desktop Tauri")),

  upsertDocumentPage: (input: {
    libraryItemId: string;
    pageNumber: number;
    textContent: string;
    extractionMethod: string;
  }) =>
    isTauri()
      ? call("upsert_document_page", { input })
      : Promise.resolve(browserDocuments.upsertPage(input)),
  replaceDocumentSegments: (input: {
    libraryItemId: string;
    subjectId?: string | null;
    unitId?: string | null;
    contentId?: string | null;
    segments: { pageNumber: number; content: string }[];
  }) =>
    isTauri()
      ? call<void>("replace_document_segments", { input })
      : Promise.resolve(
          browserDocuments.replaceSegments({
            libraryItemId: input.libraryItemId,
            subjectId: input.subjectId,
            segments: input.segments,
          }),
        ),
  upsertDocumentJob: (input: {
    libraryItemId: string;
    status: string;
    progress: number;
    message?: string;
    pagesTotal?: number;
    pagesDone?: number;
  }) =>
    isTauri()
      ? call("upsert_document_job", { input })
      : Promise.resolve(browserDocuments.upsertJob(input)),
  getDocumentJob: (libraryItemId: string) =>
    isTauri()
      ? call("get_document_job", { libraryItemId })
      : Promise.resolve(browserDocuments.getJob(libraryItemId)),
  clearDocumentIndex: (libraryItemId: string) =>
    isTauri()
      ? call<void>("clear_document_index", { libraryItemId })
      : Promise.resolve(browserDocuments.clear(libraryItemId)),
  searchDocumentSegments: (input: {
    query: string;
    subjectId?: string;
    limit?: number;
  }) =>
    isTauri()
      ? call<
          {
            id: string;
            libraryItemId: string;
            pageNumber: number;
            content: string;
            subjectId?: string | null;
            documentTitle?: string;
          }[]
        >("search_document_segments", {
          query: input.query,
          subjectId: input.subjectId ?? null,
          limit: input.limit ?? 8,
        })
      : Promise.resolve(
          browserDocuments.search(
            input.query,
            input.subjectId,
            input.limit ?? 8,
            new Set(browserV40.listLibrary().map((item) => item.id)),
          ),
        ),
  listDocumentStatus: () =>
    isTauri()
      ? call<
          {
            libraryItemId: string;
            title: string;
            status: string;
            progress: number;
            pagesIndexed: number;
          }[]
        >("list_document_status")
      : (async () => {
          const items = await browserV40.listLibrary();
          return browserDocuments.listStatus(items.map((i) => ({ id: i.id, title: i.title })));
        })(),

  replaceKnowledgeVectors: (input: {
    sourceType?: string;
    libraryItemId?: string | null;
    contentId?: string | null;
    vectors: {
      sourceType: string;
      sourceId: string;
      libraryItemId?: string | null;
      contentId?: string | null;
      subjectId?: string | null;
      pageNumber?: number | null;
      title: string;
      excerpt: string;
      embeddingJson: string;
      embeddingVersion?: string;
    }[];
  }) =>
    isTauri()
      ? call("replace_knowledge_vectors", { input })
      : Promise.resolve(browserKnowledge.replaceVectors(input)),
  searchKnowledgeVectors: (input: {
    queryEmbeddingJson: string;
    subjectId?: string;
    limit?: number;
  }) =>
    isTauri()
      ? call<
          {
            sourceType: string;
            sourceId: string;
            libraryItemId?: string | null;
            contentId?: string | null;
            subjectId?: string | null;
            pageNumber?: number | null;
            title: string;
            excerpt: string;
            embeddingJson: string;
            score?: number;
          }[]
        >("search_knowledge_vectors", { input })
      : Promise.resolve(browserKnowledge.search(input)),
  clearKnowledgeVectorsForLibrary: (libraryItemId: string) =>
    isTauri()
      ? call<void>("clear_knowledge_vectors_for_library", { libraryItemId })
      : Promise.resolve(browserKnowledge.clearLibrary(libraryItemId)),
});

/** Modo navegador: só a associação direta por conteúdo (sem tabela de relações). */
async function browserRelatedMaterials(contentId: string): Promise<import("@/types/study").RelatedMaterials> {
  const content = await browserApi.getContent(contentId);
  const exercises = content ? await browserApi.listExercises(content.subjectId, contentId) : [];
  const cards = await browserApi.listFlashcards();
  return {
    contentId,
    exerciseIds: exercises.map((e) => e.id),
    flashcardIds: cards.filter((c) => c.contentId === contentId).map((c) => c.id),
    mindMaps: [],
    doubtIds: [],
  };
}

async function browserContentNeighbors(contentId: string): Promise<import("@/types/study").ContentNeighbors> {
  const content = await browserApi.getContent(contentId);
  if (!content) throw new Error("Conteúdo não encontrado");
  const { sortByAcademicOrder } = await import("@/domain/academicOrder");
  const list = sortByAcademicOrder(
    (await browserApi.listContents(content.subjectId)).filter((c) =>
      content.unitId ? c.unitId === content.unitId : !c.unitId,
    ),
  );
  const index = Math.max(0, list.findIndex((c) => c.id === contentId));
  const pick = (c?: Content) => (c ? { id: c.id, title: c.title } : null);
  return {
    subjectId: content.subjectId,
    unitId: content.unitId ?? null,
    index,
    total: list.length,
    previous: pick(list[index - 1]),
    next: pick(list[index + 1]),
  };
}
