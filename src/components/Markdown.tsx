import { SafeMarkdown } from "@/components/SafeMarkdown";

/** Bloco de texto acadêmico (enunciado, gabarito, resolução, flashcard) com Markdown + LaTeX. */
export function Markdown({ content, className }: { content: string; className?: string }) {
  if (!content?.trim()) {
    return <p className="text-sm text-[var(--color-text-faint)]">Sem conteúdo.</p>;
  }
  return <SafeMarkdown content={content} className={className ? `atlas-md-full ${className}` : "atlas-md-full"} />;
}
