import { lazy, Suspense, useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { GuidedTourOverlay } from "@/features/help/GuidedTourOverlay";

/** HUD de desempenho do Atlas Test (flag dev.perf-hud); inexistente na build Stable. */
const PerfHud =
  __ATLAS_CHANNEL__ === "test"
    ? lazy(() => import("@/features/devcenter/TestChrome").then((m) => ({ default: m.PerfHud })))
    : null;

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
      <GuidedTourOverlay />
      {PerfHud && (
        <Suspense fallback={null}>
          <PerfHud />
        </Suspense>
      )}
    </div>
  );
}
