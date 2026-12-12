/**
 * Mini Atlas — ações sobre um trecho selecionado no Atlas principal: anotar, explicar com a IA,
 * pesquisar, consultar fórmula e abrir o conteúdo, tudo DENTRO do Mini Atlas, sem sair da tela atual.
 *
 * Nada é enviado a serviços de IA daqui: "Explicar" só preenche a mensagem na Central de IA do Mini
 * Atlas (com o contexto acadêmico da tela principal), e o estudante decide se envia e para qual IA.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, ExternalLink, NotebookPen, Search, Sigma } from "lucide-react";
import { api } from "@/services/api";
import { iatlasDraftState, type DoubtContext } from "@/domain/doubtActions";
import { useOptionalMiniAtlas } from "./MiniAtlasContext";
import { MiniAtlasIcon } from "./MiniAtlasIcon";

const MAX_CHARS = 4000;

type Pos = { top: number; left: number };

/** Contexto acadêmico da tela principal (conteúdo aberto), para a origem do trecho e para a IA. */
export async function mainContext(pathname: string): Promise<{ ctx: Omit<DoubtContext, "selectedText">; origin: string | null; contentId: string | null }> {
  const m = pathname.match(/^\/study\/([0-9a-zA-Z-]{8,})$/);
  if (!m) return { ctx: {}, origin: null, contentId: null };
  try {
    const c = await api.getContent(m[1]);
    if (!c) return { ctx: {}, origin: null, contentId: null };
    const [subject, unit] = await Promise.all([
      api.getSubject(c.subjectId).catch(() => null),
      c.unitId ? api.getUnit(c.unitId).catch(() => null) : Promise.resolve(null),
    ]);
    const courses = subject ? await api.listCourses().catch(() => []) : [];
    const course = courses.find((x) => x.id === subject?.courseId);
    const origin = [course?.name, subject?.name, unit?.name, c.title].filter(Boolean).join(" › ");
    return {
      ctx: {
        courseId: subject?.courseId ?? null,
        subjectId: c.subjectId,
        unitId: c.unitId ?? null,
        contentId: c.id,
        subjectName: subject?.name ?? null,
        unitName: unit?.name ?? null,
        contentTitle: c.title,
      },
      origin,
      contentId: c.id,
    };
  } catch {
    return { ctx: {}, origin: null, contentId: null };
  }
}

function selectionInMain(): { text: string; rect: DOMRect } | null {
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = sel.toString().trim();
  if (text.length < 2) return null;
  const node = sel.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  // Só dentro da área principal; nunca dentro do próprio Mini Atlas, de campos de senha etc.
  if (!el || !el.closest("main") || el.closest(".mini-atlas") || el.closest("input[type=password]")) return null;
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  return { text: text.slice(0, MAX_CHARS), rect };
}

export function SelectionActions() {
  const mini = useOptionalMiniAtlas();
  const location = useLocation();
  const [state, setState] = useState<{ text: string; pos: Pos } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const update = useCallback(() => {
    const s = selectionInMain();
    if (!s) {
      setState(null);
      return;
    }
    // Abaixo da seleção: acima dela fica a barra própria do editor (Copiar, Destacar, Dúvida).
    const below = s.rect.bottom + 8;
    const top = below + 36 > window.innerHeight ? Math.max(8, s.rect.top - 76) : below;
    const left = Math.min(Math.max(8, s.rect.left + s.rect.width / 2 - 110), window.innerWidth - 240);
    setState({ text: s.text, pos: { top, left } });
  }, []);

  useEffect(() => {
    if (!mini) return;
    const onUp = (e: MouseEvent | KeyboardEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      // Depois do clique terminar de mexer na seleção.
      setTimeout(update, 0);
    };
    const onScroll = () => setState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setState(null);
    };
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keyup", onUp);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keyup", onUp);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [mini, update]);

  if (!mini || !state) return null;

  const run = async (action: "note" | "ai" | "search" | "formula" | "open") => {
    const text = state.text;
    setState(null);
    if (action === "search") return mini.open("search", `/search?q=${encodeURIComponent(text.slice(0, 120))}`);
    if (action === "formula") return mini.open("formulas", `/formulas?q=${encodeURIComponent(text.slice(0, 120))}`);
    const info = await mainContext(location.pathname);
    if (action === "open") {
      if (info.contentId) mini.open("notes", `/study/${info.contentId}`);
      return;
    }
    if (action === "note") return mini.open("notes", "/enviar", { text, origin: info.origin });
    // IA: só prepara a mensagem (editável) com o contexto; nada é enviado automaticamente.
    mini.open("ai", "/ai", iatlasDraftState({ selectedText: text, ...info.ctx }));
  };

  const onContent = /^\/study\/[0-9a-zA-Z-]{8,}$/.test(location.pathname);
  const btn =
    "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]";
  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Mini Atlas: ações do trecho selecionado"
      className="fixed z-50 flex items-center gap-0.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-0.5 shadow-lg"
      style={{ top: state.pos.top, left: state.pos.left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <span className="px-1" title="Mini Atlas">
        <MiniAtlasIcon size={14} />
      </span>
      <button type="button" className={btn} onClick={() => void run("note")} title="Enviar para uma anotação no Mini Atlas">
        <NotebookPen size={12} /> Anotar
      </button>
      <button type="button" className={btn} onClick={() => void run("ai")} title="Explicar com a IA no Mini Atlas">
        <Bot size={12} /> Explicar
      </button>
      <button type="button" className={btn} onClick={() => void run("search")} title="Pesquisar no Mini Atlas" aria-label="Pesquisar no Mini Atlas">
        <Search size={12} />
      </button>
      <button type="button" className={btn} onClick={() => void run("formula")} title="Consultar fórmula no Mini Atlas" aria-label="Consultar fórmula no Mini Atlas">
        <Sigma size={12} />
      </button>
      {onContent && (
        <button type="button" className={btn} onClick={() => void run("open")} title="Abrir este conteúdo no Mini Atlas" aria-label="Abrir este conteúdo no Mini Atlas">
          <ExternalLink size={12} />
        </button>
      )}
    </div>
  );
}
