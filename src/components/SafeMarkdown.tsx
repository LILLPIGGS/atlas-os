import { Component, type ErrorInfo, type ReactNode, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMessageMarkdown } from "@/lib/richText";

/** Evita que $ incompleto / fences / math patológico derrubem o KaTeX/React. */
export function sanitizeChatMarkdown(raw: string, opts?: { streaming?: boolean }): string {
  let text = (raw || "").replace(/\u0000/g, "");
  // ATL-035: HTML estrutural (anotações do editor, PDFs, respostas antigas) vira Markdown.
  // Código entre crases é preservado; nada de HTML é executado (sem rehype-raw).
  try {
    text = normalizeMessageMarkdown(text);
  } catch {
    /* mantém o texto original */
  }
  if (opts?.streaming) {
    const dollars = (text.match(/\$/g) || []).length;
    if (dollars % 2 === 1) text += "…";
    const fences = (text.match(/```/g) || []).length;
    if (fences % 2 === 1) text += "\n```";
    return text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  }

  // Fecha fences abertas
  const fences = (text.match(/```/g) || []).length;
  if (fences % 2 === 1) text += "\n```";

  // Balanceia $$ ... $$
  const display = (text.match(/\$\$/g) || []).length;
  if (display % 2 === 1) text += "\n$$";

  // Balanceia $ inline (ignorando $$)
  const withoutDisplay = text.replace(/\$\$[\s\S]*?\$\$/g, "");
  const inlineDollars = (withoutDisplay.match(/\$/g) || []).length;
  if (inlineDollars % 2 === 1) text += "$";

  // \begin sem \end — evita KaTeX throw em ambientes
  const begins = (text.match(/\\begin\{/g) || []).length;
  const ends = (text.match(/\\end\{/g) || []).length;
  if (begins > ends) {
    text += "\n\\end{aligned}".repeat(begins - ends);
  }

  // Cap segmentos de math muito longos (protege WebView)
  text = text.replace(/\$\$([\s\S]{0,8000}?)\$\$/g, (_m, body: string) => {
    if (body.length > 4000) return "$$\\text{(fórmula omitida — muito longa)}$$";
    return `$$${body}$$`;
  });

  text = text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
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
    <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--color-text)]">
      {safe}
    </pre>
  );

  if (streaming) {
    return (
      <div className={className || "atlas-md"}>
        <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">
          {safe}
        </pre>
      </div>
    );
  }

  return (
    <MarkdownErrorBoundary resetKey={safe.slice(0, 64) + String(safe.length)} fallback={fallback}>
      <div
        className={className || "atlas-md"}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore", output: "html" }]]}
        >
          {safe}
        </ReactMarkdown>
      </div>
    </MarkdownErrorBoundary>
  );
}
