import { lazy, Suspense } from "react";
import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/app/ThemeProvider";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { AcademicPage } from "@/features/academic/AcademicPage";
import { SubjectDetailPage } from "@/features/academic/SubjectDetailPage";
import { UnitDetailPage } from "@/features/academic/UnitDetailPage";
import { StudyCenterLayout } from "@/features/study/StudyCenterLayout";
import { StudySessionRoute } from "@/features/study/StudySessionPage";
import { StudyHubPage } from "@/features/study/StudyHubPage";
import { ContentPage } from "@/features/study/ContentPage";
import { ExercisesPage } from "@/features/exercises/ExercisesPage";
import { ExerciseDetailPage } from "@/features/exercises/ExerciseDetailPage";
import { PlanningPage } from "@/features/planning/PlanningPage";
import { AiHubPage } from "@/features/ai-hub/AiHubPage";
import { BackupPage } from "@/features/backup/BackupPage";
import { SettingsLayout } from "@/features/settings/SettingsLayout";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { DiagnosticsPanel } from "@/features/settings/DiagnosticsPanel";
import { FlashcardsPage } from "@/features/flashcards/FlashcardsPage";
import { StatsPage } from "@/features/stats/StatsPage";
import { HelpPage } from "@/features/help/HelpPage";
import { WhatsNewPage } from "@/features/whats-new/WhatsNewPage";
import { ErrorNotebookPage } from "@/features/errors/ErrorNotebookPage";
import { SimuladosPage } from "@/features/simulados/SimuladosPage";
import { TrashPage } from "@/features/trash/TrashPage";
import { DoubtsPage } from "@/features/doubts/DoubtsPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { ToolsLayout } from "@/features/tools/ToolsLayout";
import { EngineeringExtrasPage } from "@/features/tools/EngineeringExtrasPage";
import { ScientificCalculatorPage } from "@/features/tools/ScientificCalculatorPage";
import { UnitConverterPage } from "@/features/tools/UnitConverterPage";
import { GraphBuilderPage } from "@/features/tools/GraphBuilderPage";
import { CalculationsPage } from "@/features/tools/CalculationsPage";
import { MindMapsPage } from "@/features/mindmaps/MindMapsPage";
import { SemestersPage } from "@/features/academic/SemestersPage";
import { AccountProvider } from "@/features/account/AccountProvider";
import { AuthLayout } from "@/features/account/AuthLayout";
import {
  ConfirmEmailPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
  WelcomePage,
} from "@/features/account/AuthPages";
import { AccountSettingsPage } from "@/features/account/AccountSettingsPage";
import { WelcomeGate } from "@/features/account/WelcomeGate";
import { AccountsOnly } from "@/features/account/AccountsOnly";
import { MiniAtlasProvider } from "@/features/mini-atlas/MiniAtlasContext";
import { MiniAtlasHost } from "@/features/mini-atlas/MiniAtlasHost";

/** Developer Center: só existe no Atlas Test (0.5.3); na build Stable vira `null` em tempo de compilação. */
const DevCenterLayout =
  __ATLAS_CHANNEL__ === "test" ? lazy(() => import("@/features/devcenter/DevCenterLayout")) : null;

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AccountProvider>
        <MiniAtlasProvider>
        <HashRouter>
          <Routes>
            {/* 0.6.0: telas de conta, fora do AppShell. */}
            <Route path="conta" element={<AccountsOnly><AuthLayout /></AccountsOnly>}>
              <Route index element={<Navigate to="entrar" replace />} />
              <Route path="boas-vindas" element={<WelcomePage />} />
              <Route path="entrar" element={<SignInPage />} />
              <Route path="criar" element={<SignUpPage />} />
              <Route path="confirmar" element={<ConfirmEmailPage />} />
              <Route path="recuperar" element={<ForgotPasswordPage />} />
              <Route path="redefinir" element={<ResetPasswordPage />} />
            </Route>
            <Route
              element={
                <WelcomeGate>
                  <AppShell />
                </WelcomeGate>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="academic" element={<AcademicPage />} />
              <Route path="academic/subjects/:id" element={<SubjectDetailPage />} />
              <Route path="academic/semesters" element={<SemestersPage />} />
              <Route path="units/:id" element={<UnitDetailPage />} />

              <Route path="study" element={<StudyCenterLayout />}>
                <Route index element={<Navigate to="notes" replace />} />
                <Route path="notes" element={<StudyHubPage />} />
                <Route path="doubts" element={<DoubtsPage />} />
                <Route path="exercises" element={<ExercisesPage />} />
                <Route path="exercises/:id" element={<ExerciseDetailPage />} />
                <Route path="errors" element={<ErrorNotebookPage />} />
                <Route path="simulados" element={<SimuladosPage />} />
                <Route path="flashcards" element={<FlashcardsPage />} />
                <Route path="session" element={<StudySessionRoute />} />
                <Route path=":id" element={<ContentPage />} />
              </Route>

              <Route path="library" element={<LibraryPage />} />

              <Route path="tools" element={<ToolsLayout />}>
                <Route index element={<Navigate to="mindmaps" replace />} />
                <Route path="mindmaps" element={<MindMapsPage />} />
                <Route path="calculator" element={<ScientificCalculatorPage />} />
                <Route path="calculos" element={<CalculationsPage />} />
                <Route path="graphs" element={<GraphBuilderPage />} />
                <Route path="converter" element={<UnitConverterPage />} />
                <Route path="extras" element={<EngineeringExtrasPage />} />
              </Route>

              <Route path="planning" element={<PlanningPage />} />
              <Route path="stats" element={<StatsPage />} />
              <Route path="ai" element={<AiHubPage />} />

              <Route path="settings" element={<SettingsLayout />}>
                <Route index element={<SettingsPage />} />
                <Route path="account" element={<AccountsOnly fallback="/settings"><AccountSettingsPage /></AccountsOnly>} />
                <Route path="diagnostics" element={<DiagnosticsPanel />} />
                <Route path="backup" element={<BackupPage />} />
                <Route path="trash" element={<TrashPage />} />
                <Route path="help" element={<HelpPage />} />
                <Route path="help/:tutorialId" element={<HelpPage />} />
                <Route path="whats-new" element={<WhatsNewPage />} />
              </Route>

              {DevCenterLayout && (
                <Route
                  path="dev/*"
                  element={
                    <Suspense fallback={<p className="text-sm text-[var(--color-text-muted)]">Carregando o Developer Center…</p>}>
                      <DevCenterLayout />
                    </Suspense>
                  }
                />
              )}

              {/* Compatibilidade com rotas antigas */}
              <Route path="doubts" element={<Navigate to="/study/doubts" replace />} />
              <Route path="exercises" element={<Navigate to="/study/exercises" replace />} />
              <Route path="exercises/:id" element={<ExerciseDetailRedirect />} />
              <Route path="errors" element={<Navigate to="/study/errors" replace />} />
              <Route path="simulados" element={<Navigate to="/study/simulados" replace />} />
              <Route path="flashcards" element={<Navigate to="/study/flashcards" replace />} />
              <Route path="mindmaps" element={<Navigate to="/tools/mindmaps" replace />} />
              <Route path="backup" element={<Navigate to="/settings/backup" replace />} />
              <Route path="trash" element={<Navigate to="/settings/trash" replace />} />
              <Route path="help" element={<Navigate to="/settings/help" replace />} />
              <Route path="help/:tutorialId" element={<HelpRedirect />} />
              <Route path="whats-new" element={<Navigate to="/settings/whats-new" replace />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </HashRouter>
        {/* 0.6.0: Mini Atlas — fora do roteador principal (navegação própria, mesmos dados). */}
        <MiniAtlasHost />
        </MiniAtlasProvider>
        </AccountProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

function ExerciseDetailRedirect() {
  const { id } = useParams();
  return <Navigate to={`/study/exercises/${id}`} replace />;
}

function HelpRedirect() {
  const { tutorialId } = useParams();
  return <Navigate to={`/settings/help/${tutorialId}`} replace />;
}
