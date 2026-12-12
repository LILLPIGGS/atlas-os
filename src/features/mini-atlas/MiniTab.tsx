/**
 * Uma aba do Mini Atlas: roteador próprio (navegação independente do Atlas principal) com as
 * MESMAS páginas do app — mesmos componentes, mesmo `api`, mesmas filas de gravação.
 */
import { memo, useEffect, useRef, useState } from "react";
import { MemoryRouter, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { ArrowLeft, ArrowRight, ExternalLink, Home } from "lucide-react";
import { ContentPage } from "@/features/study/ContentPage";
import { ExercisesPage } from "@/features/exercises/ExercisesPage";
import { ExerciseDetailPage } from "@/features/exercises/ExerciseDetailPage";
import { DoubtsPage } from "@/features/doubts/DoubtsPage";
import { AiHubPage } from "@/features/ai-hub/AiHubPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { ScientificCalculatorPage } from "@/features/tools/ScientificCalculatorPage";
import { CalculationsPage } from "@/features/tools/CalculationsPage";
import { GraphBuilderPage } from "@/features/tools/GraphBuilderPage";
import { UnitConverterPage } from "@/features/tools/UnitConverterPage";
import { EngineeringExtrasPage } from "@/features/tools/EngineeringExtrasPage";
import { SubjectDetailPage } from "@/features/academic/SubjectDetailPage";
import { UnitDetailPage } from "@/features/academic/UnitDetailPage";
import { cn } from "@/lib/utils";
import { MiniHome } from "./MiniHome";
import { MiniFormulas } from "./MiniFormulas";
import { MiniSearch } from "./MiniSearch";
import { MiniSendToNote } from "./MiniSendToNote";
import { TAB_DEFAULTS, type MiniTab as MiniTabT } from "./miniAtlasState";
import type { NavRequest } from "./MiniAtlasContext";

/** Ferramentas no Mini Atlas. Mapas mentais ficam no Atlas principal: o editor deles escuta
 *  Delete/Ctrl+Z na janela inteira e, oculto numa aba, reagiria a teclas digitadas no principal. */
const MINI_TOOLS = [
  { to: "/tools/calculator", label: "Calculadora" },
  { to: "/tools/calculos", label: "Cálculos" },
  { to: "/tools/graphs", label: "Gráficos" },
  { to: "/tools/converter", label: "Conversor" },
  { to: "/tools/extras", label: "Constantes" },
];

function MiniToolsLayout() {
  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap gap-1 border-b border-[var(--color-border-subtle)] pb-2" aria-label="Ferramentas">
        {MINI_TOOLS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              cn(
                "rounded-md px-2 py-1 text-xs transition-colors",
                isActive
                  ? "bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                  : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)]",
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

function Unsupported() {
  const loc = useLocation();
  return (
    <div className="space-y-2 p-2 text-sm">
      <p>Esta tela não está disponível no Mini Atlas.</p>
      <button
        type="button"
        className="inline-flex items-center gap-1 text-[var(--color-accent)] hover:underline"
        onClick={() => {
          window.location.hash = `#${loc.pathname}${loc.search}`;
        }}
      >
        <ExternalLink size={12} /> Abrir no Atlas principal
      </button>
    </div>
  );
}

/** Rotas do Mini Atlas: páginas reais do app + telas compactas próprias (navegador, fórmulas, busca). */
export function MiniRoutes() {
  return (
    <Routes>
      <Route path="/" element={<MiniHome />} />
      <Route path="/formulas" element={<MiniFormulas />} />
      <Route path="/search" element={<MiniSearch />} />
      <Route path="/enviar" element={<MiniSendToNote />} />
      <Route path="/study" element={<Navigate to="/" replace />} />
      <Route path="/study/notes" element={<Navigate to="/" replace />} />
      <Route path="/study/exercises" element={<ExercisesPage />} />
      <Route path="/study/exercises/:id" element={<ExerciseDetailPage />} />
      <Route path="/study/doubts" element={<DoubtsPage />} />
      <Route path="/study/:id" element={<ContentPage />} />
      <Route path="/exercises" element={<Navigate to="/study/exercises" replace />} />
      <Route path="/doubts" element={<Navigate to="/study/doubts" replace />} />
      <Route path="/academic" element={<Navigate to="/" replace />} />
      <Route path="/academic/subjects/:id" element={<SubjectDetailPage />} />
      <Route path="/units/:id" element={<UnitDetailPage />} />
      <Route path="/ai" element={<AiHubPage />} />
      <Route path="/library" element={<LibraryPage />} />
      <Route path="/tools" element={<MiniToolsLayout />}>
        <Route index element={<Navigate to="/tools/calculator" replace />} />
        <Route path="calculator" element={<ScientificCalculatorPage />} />
        <Route path="calculos" element={<CalculationsPage />} />
        <Route path="graphs" element={<GraphBuilderPage />} />
        <Route path="converter" element={<UnitConverterPage />} />
        <Route path="extras" element={<EngineeringExtrasPage />} />
        <Route path="*" element={<Unsupported />} />
      </Route>
      <Route path="*" element={<Unsupported />} />
    </Routes>
  );
}

/** Barra da aba: voltar/avançar (histórico próprio), início da aba e "abrir no principal". */
function TabBar({ home, onPath, request }: { home: string; onPath: (p: string) => void; request?: NavRequest }) {
  const location = useLocation();
  const navType = useNavigationType();
  const navigate = useNavigate();
  const stack = useRef<{ keys: string[]; index: number }>({ keys: [], index: -1 });
  const [, force] = useState(0);
  const handled = useRef<number | null>(null);

  useEffect(() => {
    const s = stack.current;
    const key = location.key;
    if (navType === "POP") {
      const at = s.keys.indexOf(key);
      if (at >= 0) s.index = at;
      else {
        s.keys = [key];
        s.index = 0;
      }
    } else if (navType === "REPLACE") {
      if (s.index >= 0) s.keys[s.index] = key;
      else {
        s.keys = [key];
        s.index = 0;
      }
    } else {
      s.keys = [...s.keys.slice(0, s.index + 1), key];
      s.index = s.keys.length - 1;
    }
    force((n) => n + 1);
    onPath(`${location.pathname}${location.search}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // Pedido vindo do Atlas principal (menu de seleção, "abrir no Mini Atlas").
  useEffect(() => {
    if (!request || handled.current === request.nonce) return;
    handled.current = request.nonce;
    navigate(request.path, { state: request.state });
  }, [request, navigate]);

  const s = stack.current;
  const btn =
    "inline-flex h-6 w-6 items-center justify-center rounded text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] disabled:opacity-40";
  return (
    <div className="flex items-center gap-1 border-b border-[var(--color-border-subtle)] px-2 py-1">
      <button type="button" className={btn} onClick={() => navigate(-1)} disabled={s.index <= 0} aria-label="Voltar" title="Voltar">
        <ArrowLeft size={14} />
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => navigate(1)}
        disabled={s.index >= s.keys.length - 1}
        aria-label="Avançar"
        title="Avançar"
      >
        <ArrowRight size={14} />
      </button>
      <button type="button" className={btn} onClick={() => navigate(home)} aria-label="Início da aba" title="Início da aba">
        <Home size={13} />
      </button>
      <span className="min-w-0 flex-1 truncate px-1 text-[11px] text-[var(--color-text-faint)]" data-testid="mini-path">
        {location.pathname}
      </span>
      {location.pathname !== "/" && !["/formulas", "/search", "/enviar"].includes(location.pathname) && (
        <button
          type="button"
          className={btn}
          onClick={() => {
            window.location.hash = `#${location.pathname}${location.search}`;
          }}
          aria-label="Abrir no Atlas principal"
          title="Abrir no Atlas principal"
        >
          <ExternalLink size={13} />
        </button>
      )}
    </div>
  );
}

type Props = {
  tab: MiniTabT;
  active: boolean;
  request?: NavRequest;
  onPath: (id: string, path: string) => void;
};

/** Montada uma vez por aba; trocar de aba só a esconde (texto, rolagem e estado ficam). */
export const MiniTabView = memo(function MiniTabView({ tab, active, request, onPath }: Props) {
  // O caminho inicial é lido só na montagem: depois o roteador da aba é a fonte da navegação.
  const [initial] = useState(() => tab.path);
  return (
    <div className="flex min-h-0 flex-1 flex-col" hidden={!active} data-mini-tab={tab.kind} role="tabpanel">
      <MemoryRouter initialEntries={[initial]}>
        <TabBar home={TAB_DEFAULTS[tab.kind].path} onPath={(p) => onPath(tab.id, p)} request={request} />
        <div className="mini-atlas-body min-h-0 flex-1 overflow-auto p-3">
          <MiniRoutes />
        </div>
      </MemoryRouter>
    </div>
  );
});
