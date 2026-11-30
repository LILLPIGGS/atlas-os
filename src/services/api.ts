import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/utils";
import { browserApi } from "@/services/db/browserStore";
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
  Unit,
} from "@/types/models";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Comando Tauri indisponível no navegador: ${cmd}`);
  }
  return invoke<T>(cmd, args);
}

export const api = {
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
  createUnit: (input: { subjectId: string; name: string; position?: number }) =>
    isTauri() ? call<Unit>("create_unit", { input }) : browserApi.createUnit(input),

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
  deleteContent: (id: string) =>
    isTauri() ? call<void>("delete_content", { id }) : browserApi.deleteContent(id),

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
  recordAttempt: (input: {
    exerciseId: string;
    answerGiven?: string;
    isCorrect?: boolean;
    timeSpentSec?: number;
  }) =>
    isTauri()
      ? call<ExerciseAttempt>("record_attempt", { input })
      : browserApi.recordAttempt(input),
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
  listStudyPlanItems: (planId: string) =>
    isTauri()
      ? call<StudyPlanItem[]>("list_study_plan_items", { planId })
      : browserApi.listStudyPlanItems(planId),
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
  importAtlasPayload: (input: {
    source: string;
    promptTemplate?: string;
    payload: unknown;
    apply: boolean;
  }) =>
    isTauri()
      ? call<unknown>("import_atlas_payload", { input })
      : browserApi.importAtlasPayload(input),
  saveTextFile: (path: string, contents: string) =>
    isTauri()
      ? call<void>("save_text_file", { path, contents })
      : Promise.resolve(undefined),

  getSetting: (key: string) =>
    isTauri() ? call<string | null>("get_setting", { key }) : browserApi.getSetting(key),
  setSetting: (key: string, value: string) =>
    isTauri() ? call<void>("set_setting", { key, value }) : browserApi.setSetting(key, value),
  listSettings: () =>
    isTauri()
      ? call<Record<string, string>>("list_settings")
      : browserApi.listSettings(),
};
