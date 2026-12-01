/** Persistência browser dos módulos Atlas 0.4.0 */
import type { StudyDoubt } from "@/domain/studyDoubts";
import { nowIso, uid } from "@/lib/utils";

const KEY = "atlas.browser.db.v40";

export interface LibraryItem {
  id: string;
  title: string;
  kind: string;
  path?: string | null;
  url?: string | null;
  courseId?: string | null;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
  category?: string | null;
  notes?: string | null;
  lastPage?: number | null;
  lastOpenedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MindMap {
  id: string;
  title: string;
  subjectId?: string | null;
  contentId?: string | null;
  graphJson: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedGraph {
  id: string;
  title: string;
  kind: string;
  payloadJson: string;
  subjectId?: string | null;
  unitId?: string | null;
  contentId?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ErrorEntry {
  id: string;
  exerciseId?: string | null;
  attemptId?: string | null;
  subjectId?: string | null;
  contentId?: string | null;
  questionMd?: string | null;
  myAnswerMd?: string | null;
  correctAnswerMd?: string | null;
  solutionMd?: string | null;
  reason?: string | null;
  customReason?: string | null;
  status: string;
  recurrence: number;
  notes?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SimuladoRun {
  id: string;
  title: string;
  configJson?: string | null;
  resultJson?: string | null;
  score?: number | null;
  total?: number | null;
  correct?: number | null;
  durationSec?: number | null;
  finishedAt?: string | null;
  createdAt: string;
}

export interface GradeEntry {
  id: string;
  subjectId: string;
  semesterId?: string | null;
  title: string;
  kind: string;
  weight: number;
  maxScore: number;
  score?: number | null;
  notes?: string | null;
  date?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface V40Store {
  doubts: StudyDoubt[];
  library: LibraryItem[];
  mindMaps: MindMap[];
  savedGraphs: SavedGraph[];
  errorEntries: ErrorEntry[];
  simuladoRuns: SimuladoRun[];
  grades: GradeEntry[];
  contentStartedAt: Record<string, string>;
}

function empty(): V40Store {
  return {
    doubts: [],
    library: [],
    mindMaps: [],
    savedGraphs: [],
    errorEntries: [],
    simuladoRuns: [],
    grades: [],
    contentStartedAt: {},
  };
}

function load(): V40Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch {
    return empty();
  }
}

function save(s: V40Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const browserV40 = {
  listDoubts(filters?: { status?: string; subjectId?: string; contentId?: string }) {
    let rows = load().doubts.filter((d) => !d.deletedAt);
    if (filters?.status) rows = rows.filter((d) => d.status === filters.status);
    if (filters?.subjectId) rows = rows.filter((d) => d.subjectId === filters.subjectId);
    if (filters?.contentId) rows = rows.filter((d) => d.contentId === filters.contentId);
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  createDoubt(input: Omit<StudyDoubt, "id" | "createdAt" | "updatedAt" | "status"> & { status?: string }) {
    const s = load();
    const row: StudyDoubt = {
      ...input,
      id: uid(),
      status: input.status ?? "pending",
      priority: input.priority ?? 3,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.doubts.unshift(row);
    save(s);
    return row;
  },

  updateDoubt(id: string, patch: Partial<StudyDoubt>) {
    const s = load();
    const d = s.doubts.find((x) => x.id === id);
    if (!d) throw new Error("Dúvida não encontrada");
    Object.assign(d, patch, { updatedAt: nowIso() });
    save(s);
    return d;
  },

  deleteDoubt(id: string) {
    const s = load();
    const d = s.doubts.find((x) => x.id === id);
    if (d) {
      d.deletedAt = nowIso();
      d.updatedAt = nowIso();
      save(s);
    }
  },

  markContentStarted(contentId: string) {
    const s = load();
    if (!s.contentStartedAt[contentId]) {
      s.contentStartedAt[contentId] = nowIso();
      save(s);
    }
    return s.contentStartedAt[contentId];
  },

  getContentStartedAt(contentId: string) {
    return load().contentStartedAt[contentId] ?? null;
  },

  listLibrary() {
    return load().library.filter((x) => !x.deletedAt);
  },

  createLibraryItem(input: Partial<LibraryItem> & { title: string }) {
    const s = load();
    const row: LibraryItem = {
      id: uid(),
      title: input.title,
      kind: input.kind ?? "pdf",
      path: input.path,
      url: input.url,
      courseId: input.courseId,
      subjectId: input.subjectId,
      unitId: input.unitId,
      contentId: input.contentId,
      category: input.category,
      notes: input.notes,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.library.unshift(row);
    save(s);
    return row;
  },

  updateLibraryItem(id: string, patch: Partial<LibraryItem>) {
    const s = load();
    const row = s.library.find((x) => x.id === id);
    if (!row) throw new Error("Material não encontrado");
    Object.assign(row, patch, { updatedAt: nowIso() });
    save(s);
    return row;
  },

  deleteLibraryItem(id: string) {
    const s = load();
    const row = s.library.find((x) => x.id === id);
    if (row) {
      row.deletedAt = nowIso();
      save(s);
    }
  },

  listMindMaps() {
    return load().mindMaps.filter((m) => !m.deletedAt);
  },

  createMindMap(input: { title: string; subjectId?: string; contentId?: string; graphJson?: string }) {
    const s = load();
    const row: MindMap = {
      id: uid(),
      title: input.title,
      subjectId: input.subjectId,
      contentId: input.contentId,
      graphJson: input.graphJson ?? '{"nodes":[],"edges":[]}',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.mindMaps.unshift(row);
    save(s);
    return row;
  },

  updateMindMap(id: string, patch: Partial<MindMap>) {
    const s = load();
    const row = s.mindMaps.find((x) => x.id === id);
    if (!row) throw new Error("Mapa não encontrado");
    Object.assign(row, patch, { updatedAt: nowIso() });
    save(s);
    return row;
  },

  deleteMindMap(id: string) {
    const s = load();
    const row = s.mindMaps.find((x) => x.id === id);
    if (row) {
      row.deletedAt = nowIso();
      save(s);
    }
  },

  listSavedGraphs() {
    return (load().savedGraphs ?? []).filter((g) => !g.deletedAt);
  },

  createSavedGraph(input: {
    title: string;
    kind?: string;
    payloadJson?: string;
    subjectId?: string;
    unitId?: string;
    contentId?: string;
  }) {
    const s = load();
    if (!s.savedGraphs) s.savedGraphs = [];
    const row: SavedGraph = {
      id: uid(),
      title: input.title,
      kind: input.kind ?? "functions",
      payloadJson: input.payloadJson ?? "{}",
      subjectId: input.subjectId,
      unitId: input.unitId,
      contentId: input.contentId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.savedGraphs.unshift(row);
    save(s);
    return row;
  },

  updateSavedGraph(id: string, patch: Partial<SavedGraph>) {
    const s = load();
    const row = (s.savedGraphs ?? []).find((x) => x.id === id);
    if (!row) throw new Error("Gráfico não encontrado");
    Object.assign(row, patch, { updatedAt: nowIso() });
    save(s);
    return row;
  },

  deleteSavedGraph(id: string) {
    const s = load();
    const row = (s.savedGraphs ?? []).find((x) => x.id === id);
    if (row) {
      row.deletedAt = nowIso();
      save(s);
    }
  },

  listErrorEntries() {
    return load().errorEntries.filter((e) => !e.deletedAt);
  },

  createErrorEntry(input: Partial<ErrorEntry>) {
    const s = load();
    const row: ErrorEntry = {
      id: uid(),
      exerciseId: input.exerciseId,
      attemptId: input.attemptId,
      subjectId: input.subjectId,
      contentId: input.contentId,
      questionMd: input.questionMd,
      myAnswerMd: input.myAnswerMd,
      correctAnswerMd: input.correctAnswerMd,
      solutionMd: input.solutionMd,
      reason: input.reason,
      customReason: input.customReason,
      status: input.status ?? "pending",
      recurrence: input.recurrence ?? 1,
      notes: input.notes,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.errorEntries.unshift(row);
    save(s);
    return row;
  },

  updateErrorEntry(id: string, patch: Partial<ErrorEntry>) {
    const s = load();
    const row = s.errorEntries.find((x) => x.id === id);
    if (!row) throw new Error("Registro não encontrado");
    Object.assign(row, patch, { updatedAt: nowIso() });
    save(s);
    return row;
  },

  listSimuladoRuns() {
    return load().simuladoRuns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  saveSimuladoRun(input: Omit<SimuladoRun, "id" | "createdAt"> & { id?: string }) {
    const s = load();
    const row: SimuladoRun = {
      id: input.id ?? uid(),
      title: input.title,
      configJson: input.configJson,
      resultJson: input.resultJson,
      score: input.score,
      total: input.total,
      correct: input.correct,
      durationSec: input.durationSec,
      finishedAt: input.finishedAt,
      createdAt: nowIso(),
    };
    s.simuladoRuns.unshift(row);
    save(s);
    return row;
  },

  listGrades(subjectId?: string) {
    const rows = load().grades;
    return subjectId ? rows.filter((g) => g.subjectId === subjectId) : rows;
  },

  createGrade(input: Omit<GradeEntry, "id" | "createdAt" | "updatedAt">) {
    const s = load();
    const row: GradeEntry = {
      ...input,
      id: uid(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.grades.unshift(row);
    save(s);
    return row;
  },

  updateGrade(id: string, patch: Partial<GradeEntry>) {
    const s = load();
    const row = s.grades.find((x) => x.id === id);
    if (!row) throw new Error("Nota não encontrada");
    Object.assign(row, patch, { updatedAt: nowIso() });
    save(s);
    return row;
  },

  deleteGrade(id: string) {
    const s = load();
    s.grades = s.grades.filter((g) => g.id !== id);
    save(s);
  },
};
