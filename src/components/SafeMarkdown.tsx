import { Component, type ErrorInfo, type ReactNode, memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { KatexOptions } from "katex";
import { normalizeMessageMarkdown } from "@/lib/richText";
import { prepareMarkdownMath } from "@/lib/mathMarkdown";
import { cn } from "@/lib/utils";

/**
 * Renderizador único de Markdown + LaTeX do Atlas (0.5.3).
 *
 * Todo texto acadêmico (anotações, exercícios, alternativas, gabaritos, flashcards, dúvidas,
 * respostas do IATLAS/ChatGPT/Claude, prévias de importação) passa por aqui — `Markdown` e
 * `MathText` são só atalhos. Segurança: sem `rehype-raw` (nenhum HTML do conteúdo é executado),
 * KaTeX com `trust: false` (sem `\href`, `\includegraphics`…), limites de tamanho/expansão de
 * macros e `throwOnError: false` (fórmula inválida aparece em vermelho, nunca derruba a tela).
 */
export const KATEX_OPTIONS: KatexOptions = {
  throwOnError: false,
  strict: "ignore",
  // MathML junto: leitores de tela leem a fórmula e o LaTeX original fica na anotação.
  output: "htmlAndMathml",
  trust: false,
  maxSize: 40,
  maxExpand: 500,
};

const REMARK_PLUGINS = [remarkGfm, remarkMath];
const REHYPE_PLUGINS: [typeof rehypeKatex, KatexOptions][] = [[rehypeKatex, KATEX_OPTIONS]];

/** Fórmula com mais que isso é trocada por um aviso (protege a WebView). */
const MAX_FORMULA_CHARS = 4000;

/** Prepara o texto: HTML legado → Markdown, fórmulas/cifrões normalizados, código intacto. */
export function sanitizeChatMarkdown(raw: string, opts?: { streaming?: boolean }): string {
  let text = (raw || "").replace(/\u0000/g, "");
  // ATL-035: HTML estrutural (anotações do editor, PDFs, respostas antigas) vira Markdown.
  try {
    text = normalizeMessageMarkdown(text);
  } catch {
    /* mantém o texto original */
  }
  text = text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  if (opts?.streaming) {
    const dollars = (text.match(/\$/g) || []).length;
    if (dollars % 2 === 1) text += "…";
    const fences = (text.match(/```/g) || []).length;
    if (fences % 2 === 1) text += "\n```";
    return text;
  }

  // Fecha fences abertas (o resto viraria código).
  const fences = (text.match(/^ {0,3}```/gm) || []).length;
  if (fences % 2 === 1) text += "\n```";

  // Fórmulas: `\(…\)`/`\[…\]`, cifrões de dinheiro, `$` sem par, LaTeX corrompido (0.5.3).
  text = prepareMarkdownMath(text);

  // Fórmulas gigantes viram aviso (antes do KaTeX).
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (m, body: string) =>
    body.length > MAX_FORMULA_CHARS ? "$$\\text{(fórmula omitida — muito longa)}$$" : m,
  );
  return text;
}

class MarkdownErrorBoundary extends Component<
  { resetKey: string; fallback: ReactNode; children: ReactNode },
  { error: boolean }
> {
  state = { error: false };

  static getDerivedStateFromError() {
    return { error: true };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: false });
    }
  }

  componentDidCatch(_e: Error, _info: ErrorInfo) {
    /* isolado — não propaga */
  }

  render() {
    if (this.state.error) return this.props.fallback;
    return this.props.children;
  }
}

/** No modo em linha, parágrafos viram `span` (o texto cabe dentro de botões, títulos e listas). */
const INLINE_COMPONENTS: Components = {
  p: ({ children }) => <span className="atlas-md-p">{children}</span>,
};

type Props = {
  content: string;
  streaming?: boolean;
  className?: string;
  /** Texto curto dentro de outra linha (alternativas, títulos, prévias). */
  inline?: boolean;
  /** Texto exibido quando o conteúdo está vazio. */
  emptyText?: string;
};

function SafeMarkdownImpl({ content, streaming, className, inline, emptyText = "…" }: Props) {
  const safe = useMemo(() => sanitizeChatMarkdown(content || "", { streaming }), [content, streaming]);

  if (!safe.trim()) {
    return inline ? (
      <span className="text-[var(--color-text-faint)]">{emptyText}</span>
    ) : (
      <p className="text-sm text-[var(--color-text-faint)]">{emptyText}</p>
    );
  }

  if (streaming) {
    return (
      <div className={className || "atlas-md"}>
        <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{safe}</pre>
      </div>
    );
  }

  const Wrapper = inline ? "span" : "div";
  const fallback = inline ? (
    <span className="whitespace-pre-wrap break-words">{content}</span>
  ) : (
    <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--color-text)]">{content}</pre>
  );

  return (
    <MarkdownErrorBoundary resetKey={safe.slice(0, 64) + String(safe.length)} fallback={fallback}>
      <Wrapper className={cn(inline ? "atlas-md-inline" : "atlas-md", className)}>
        <ReactMarkdown
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={REHYPE_PLUGINS}
          components={inline ? INLINE_COMPONENTS : undefined}
        >
          {safe}
        </ReactMarkdown>
      </Wrapper>
    </MarkdownErrorBoundary>
  );
}

/** Memoizado: documentos com centenas de fórmulas não são reprocessados a cada render do pai. */
export const SafeMarkdown = memo(SafeMarkdownImpl);

/**
 * Texto curto com fórmulas (alternativa de exercício, título, frente de flashcard na lista,
 * rótulo de mapa mental). Texto sem nada de Markdown/LaTeX é exibido direto, sem custo.
 */
export const MathText = memo(function MathText({
  text,
  className,
}: {
  text: string | null | undefined;
  className?: string;
}) {
  const value = text ?? "";
  if (!/[$\\*_`~[\]<#|]/.test(value)) return <span className={className}>{value}</span>;
  return <SafeMarkdown content={value} inline className={className} emptyText="" />;
});
