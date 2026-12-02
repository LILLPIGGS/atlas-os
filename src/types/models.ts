export type CourseKind = "formal" | "independent" | "vestibular" | "free";
export type Mastery =
  | "not_started"
  | "studying"
  | "needs_review"
  | "understood"
  | "mastered";
export type ExerciseKind =
  | "multiple_choice"
  | "discursive"
  | "calculation"
  | "true_false";
export type TaskStatus = "todo" | "doing" | "done" | "cancelled";
export type AssessmentKind = "exam" | "assignment" | "quiz" | "simulation";

export interface Course {
  id: string;
  name: string;
  description?: string | null;
  kind: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Semester {
  id: string;
  courseId: string;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  courseId: string;
  semesterId?: string | null;
  name: string;
  code?: string | null;
  professor?: string | null;
  syllabus?: string | null;
  color?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface Unit {
  id: string;
  subjectId: string;
  name: string;
  description?: string | null;
  objectivesMd?: string | null;
  position: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Content {
  id: string;
  subjectId: string;
  unitId?: string | null;
  title: string;
  description?: string | null;
  difficulty: number;
  priority: number;
  /** Ordem dentro da disciplina/unidade (persistida). */
  position?: number;
  mastery: Mastery | string;
  confidence?: number | null;
  notesMd?: string | null;
  summaryMd?: string | null;
  formulasMd?: string | null;
  examplesMd?: string | null;
  /** Material original importado da IA (comentário da IA). */
  notesAiMd?: string | null;
  summaryAiMd?: string | null;
  formulasAiMd?: string | null;
  examplesAiMd?: string | null;
  lastReviewedAt?: string | null;
  /** Primeira abertura efetiva da aula (Não iniciado → Em estudo). */
  startedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Assessment {
  id: string;
  subjectId: string;
  title: string;
  kind: string;
  dueDate?: string | null;
  weight: number;
  maxScore: number;
  score?: number | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  subjectName?: string;
}

export interface ExerciseOption {
  id: string;
  text: string;
  correct?: boolean;
}

export interface Exercise {
  id: string;
  subjectId?: string | null;
  contentId?: string | null;
  title: string;
  stemMd: string;
  kind: string;
  optionsJson?: string | null;
  answerMd?: string | null;
  solutionMd?: string | null;
  difficulty: number;
  tags?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExerciseAttempt {
  id: string;
  exerciseId: string;
  answerGiven?: string | null;
  isCorrect?: boolean | null;
  timeSpentSec?: number | null;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: number;
  status: string;
  subjectId?: string | null;
  contentId?: string | null;
  assessmentId?: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  id: string;
  title: string;
  description?: string | null;
  targetDate?: string | null;
  status: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlan {
  id: string;
  title: string;
  targetDate?: string | null;
  notes?: string | null;
  archived?: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TrashEntityType = "content" | "exercise" | "unit" | "study_plan" | "library";

export interface TrashItem {
  entityType: TrashEntityType;
  entityId: string;
  title: string;
  deletedAt: string;
}

export interface StudyPlanItem {
  id: string;
  planId: string;
  contentId: string;
  scheduledDate?: string | null;
  status: string;
  position: number;
}

export interface ActivityItem {
  id: string;
  kind: string;
  title: string;
  entityType?: string | null;
  entityId?: string | null;
  metaJson?: string | null;
  createdAt: string;
}

export interface DashboardWidget {
  id: string;
  widgetKey: string;
  enabled: boolean;
  position: number;
}

export interface SubjectProgress {
  subjectId: string;
  subjectName: string;
  total: number;
  mastered: number;
  understood: number;
  studying: number;
  needsReview: number;
  notStarted: number;
}

export interface AttemptSummary {
  id: string;
  exerciseTitle: string;
  isCorrect?: boolean | null;
  createdAt: string;
}

export interface DashboardData {
  upcomingAssessments: Assessment[];
  activeSubjects: Subject[];
  pendingContents: Content[];
  recommendedReviews: Content[];
  recentAttempts: AttemptSummary[];
  goals: Goal[];
  subjectProgress: SubjectProgress[];
  continueStudy?: Content | null;
  recentActivity: ActivityItem[];
  widgets: DashboardWidget[];
}

export const MASTERY_LABELS: Record<string, string> = {
  not_started: "Não iniciado",
  studying: "Em estudo",
  needs_review: "Precisa de revisão",
  understood: "Compreendido",
  mastered: "Dominado",
};

export const KIND_LABELS: Record<string, string> = {
  exam: "Prova",
  assignment: "Trabalho",
  quiz: "Quiz",
  simulation: "Simulado",
  multiple_choice: "Objetiva",
  discursive: "Discursiva",
  calculation: "Cálculo",
  true_false: "V/F",
};
