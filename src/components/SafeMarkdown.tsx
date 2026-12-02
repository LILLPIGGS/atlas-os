import { Component, type ErrorInfo, type ReactNode, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

/** Evita que $ incompleto durante streaming derrube o KaTeX/React. */
export function sanitizeChatMarkdown(raw: string, opts?: { streaming?: boolean }): string {
  let text = raw.replace(/\u0000/g, "");
  if (opts?.streaming) {
    // Durante streaming: não parsear math — escapa $ soltos
    const dollars = (text.match(/\$/g) || []).length;
    if (dollars % 2 === 1) text += "…";
    // Evita fences abertas
    const fences = (text.match(/```/g) || []).length;
    if (fences % 2 === 1) text += "\n```";
  }
  // Remove HTML cru perigoso simples
  text = text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  return text;
}

class MarkdownErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(_e: Error, _info: ErrorInfo) {
    /* isolado — não propaga */
  }
  render() {
    if (this.state.error) return this.props.fallback;
    return this.props.children;
  }
}

type Props = {
  content: string;
  streaming?: boolean;
  className?: string;
};

export function SafeMarkdown({ content, streaming, className }: Props) {
  const safe = useMemo(
    () => sanitizeChatMarkdown(content || "", { streaming }),
    [content, streaming],
  );

  if (!safe.trim()) {
    return <p className="text-sm text-[var(--color-text-faint)]">…</p>;
  }

  const fallback = (
    <pre className="whitespace-pre-wrap break-words text-sm text-[var(--color-text)]">
      {content}
    </pre>
  );

  // Em streaming: texto simples (evita KaTeX em LaTeX incompleto)
  if (streaming) {
    return (
      <div className={className || "prose prose-sm max-w-none dark:prose-invert"}>
        <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">
          {safe}
        </pre>
      </div>
    );
  }

  return (
    <MarkdownErrorBoundary fallback={fallback}>
      <div className={className || "prose prose-sm max-w-none dark:prose-invert leading-relaxed"}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
        >
          {safe}
        </ReactMarkdown>
      </div>
    </MarkdownErrorBoundary>
  );
}
