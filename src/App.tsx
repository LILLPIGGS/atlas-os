import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/app/ThemeProvider";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { AcademicPage } from "@/features/academic/AcademicPage";
import { SubjectDetailPage } from "@/features/academic/SubjectDetailPage";
import { UnitDetailPage } from "@/features/academic/UnitDetailPage";
import { StudyHubPage } from "@/features/study/StudyHubPage";
import { ContentPage } from "@/features/study/ContentPage";
import { ExercisesPage } from "@/features/exercises/ExercisesPage";
import { ExerciseDetailPage } from "@/features/exercises/ExerciseDetailPage";
import { PlanningPage } from "@/features/planning/PlanningPage";
import { AiHubPage } from "@/features/ai-hub/AiHubPage";
import { BackupPage } from "@/features/backup/BackupPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { FlashcardsPage } from "@/features/flashcards/FlashcardsPage";
import { StatsPage } from "@/features/stats/StatsPage";
import { HelpPage } from "@/features/help/HelpPage";
import { WhatsNewPage } from "@/features/whats-new/WhatsNewPage";
import { ErrorNotebookPage } from "@/features/errors/ErrorNotebookPage";
import { SimuladosPage } from "@/features/simulados/SimuladosPage";
import { TrashPage } from "@/features/trash/TrashPage";
import { DoubtsPage } from "@/features/doubts/DoubtsPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { EngineeringToolsPage } from "@/features/tools/EngineeringToolsPage";
import { MindMapsPage } from "@/features/mindmaps/MindMapsPage";
import { SemestersPage } from "@/features/academic/SemestersPage";

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <HashRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="academic" element={<AcademicPage />} />
              <Route path="academic/subjects/:id" element={<SubjectDetailPage />} />
              <Route path="academic/semesters" element={<SemestersPage />} />
              <Route path="units/:id" element={<UnitDetailPage />} />
              <Route path="study" element={<StudyHubPage />} />
              <Route path="study/:id" element={<ContentPage />} />
              <Route path="doubts" element={<DoubtsPage />} />
              <Route path="exercises" element={<ExercisesPage />} />
              <Route path="exercises/:id" element={<ExerciseDetailPage />} />
              <Route path="errors" element={<ErrorNotebookPage />} />
              <Route path="simulados" element={<SimuladosPage />} />
              <Route path="flashcards" element={<FlashcardsPage />} />
              <Route path="library" element={<LibraryPage />} />
              <Route path="mindmaps" element={<MindMapsPage />} />
              <Route path="tools" element={<EngineeringToolsPage />} />
              <Route path="planning" element={<PlanningPage />} />
              <Route path="stats" element={<StatsPage />} />
              <Route path="ai" element={<AiHubPage />} />
              <Route path="trash" element={<TrashPage />} />
              <Route path="help" element={<HelpPage />} />
              <Route path="help/:tutorialId" element={<HelpPage />} />
              <Route path="whats-new" element={<WhatsNewPage />} />
              <Route path="backup" element={<BackupPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </HashRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
