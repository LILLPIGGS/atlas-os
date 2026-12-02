import { SafeMarkdown } from "@/components/SafeMarkdown";

export function Markdown({ content }: { content: string }) {
  if (!content?.trim()) {
    return <p className="text-sm text-[var(--color-text-faint)]">Sem conteúdo.</p>;
  }
  return <SafeMarkdown content={content} className="prose-atlas text-sm" />;
}
