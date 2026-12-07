/**
 * Atlas Developer Center — exclusivo do Atlas Test (0.5.3). Carregado sob demanda e só
 * registrado nas rotas quando `IS_TEST_CHANNEL` é verdadeiro; não existe na build oficial.
 */
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import {
  Activity,
  Bug,
  Database,
  Download,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  ListChecks,
  Rocket,
  Terminal,
  ToggleLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BUILD_INFO, buildLabel, TEST_EDITION_LABEL } from "@/lib/channel";
import { DevDashboardPage } from "./pages/DevDashboardPage";
import { DebugConsolePage } from "./pages/DebugConsolePage";
import { BugTrackerPage } from "./pages/BugTrackerPage";
import { FeatureFlagsPage } from "./pages/FeatureFlagsPage";
import { DatabaseInspectorPage } from "./pages/DatabaseInspectorPage";
import { TestDataPage } from "./pages/TestDataPage";
import { PerformancePage } from "./pages/PerformancePage";
import { TestRunnerPage } from "./pages/TestRunnerPage";
import { ReleaseReadinessPage } from "./pages/ReleaseReadinessPage";
import { LocalUpdatesPanel } from "./LocalUpdatesPanel";

export const DEV_TABS = [
  { to: "/dev", label: "Painel", icon: LayoutDashboard, end: true },
  { to: "/dev/console", label: "Debug Console", icon: Terminal },
  { to: "/dev/bugs", label: "Bugs", icon: Bug },
  { to: "/dev/flags", label: "Feature Flags", icon: ToggleLeft },
  { to: "/dev/database", label: "Banco de dados", icon: Database },
  { to: "/dev/testdata", label: "Dados fictícios", icon: FlaskConical },
  { to: "/dev/performance", label: "Desempenho", icon: Gauge },
  { to: "/dev/tests", label: "Testes", icon: ListChecks },
  { to: "/dev/release", label: "Release Readiness", icon: Rocket },
  { to: "/dev/updates", label: "Atualização local", icon: Download },
] as const;

export default function DevCenterLayout() {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity size={18} className="text-[var(--color-accent)]" />
            <h1 className="text-xl font-semibold tracking-tight">Developer Center</h1>
          </div>
          <p className="mt-0.5 text-sm text-[var(--color-text-muted)]">
            Atlas Test {TEST_EDITION_LABEL} · {buildLabel(BUILD_INFO)} · dados experimentais, separados do Atlas
            Stable.
          </p>
        </div>
      </header>
      <nav className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2" aria-label="Seções do Developer Center">
        {DEV_TABS.map((t) => {
          const Icon = t.icon;
          return (
            <NavLink
              key={t.to}
              to={t.to}
              end={"end" in t ? t.end : false}
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                  isActive
                    ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                    : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]",
                )
              }
            >
              <Icon size={14} />
              {t.label}
            </NavLink>
          );
        })}
      </nav>
      <Routes>
        <Route index element={<DevDashboardPage />} />
        <Route path="console" element={<DebugConsolePage />} />
        <Route path="bugs" element={<BugTrackerPage />} />
        <Route path="flags" element={<FeatureFlagsPage />} />
        <Route path="database" element={<DatabaseInspectorPage />} />
        <Route path="testdata" element={<TestDataPage />} />
        <Route path="performance" element={<PerformancePage />} />
        <Route path="tests" element={<TestRunnerPage />} />
        <Route path="release" element={<ReleaseReadinessPage />} />
        <Route path="updates" element={<LocalUpdatesPanel />} />
        <Route path="*" element={<Navigate to="/dev" replace />} />
      </Routes>
    </div>
  );
}
