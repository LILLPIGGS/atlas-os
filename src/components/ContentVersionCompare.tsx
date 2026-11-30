import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { htmlToMd, mdToEditorHtml } from "@/lib/mdBridge";

export type MergeMode = "keep" | "append" | "replace";

/** Compara material da IA com a edição atual e aplica o modo escolhido. */
export function ContentVersionCompare({
  open,
  title,
  aiRaw,
  currentRaw,
  onClose,
  onApply,
}: {
  open: boolean;
  title: string;
  aiRaw: string;
  currentRaw: string;
  onClose: () => void;
  onApply: (mode: MergeMode, nextHtml: string) => void;
}) {
  const aiText = aiRaw.trim();
  const currentText = currentRaw.trim();
  const aiDisplay = htmlToMd(aiText) || aiText || "_Vazio_";
  const currentDisplay = htmlToMd(currentText) || currentText || "_Vazio_";

  const apply = (mode: MergeMode) => {
    if (mode === "keep") {
      onClose();
      return;
    }
    const aiHtml = mdToEditorHtml(aiText);
    if (mode === "replace") {
      onApply(mode, aiHtml || aiText);
      return;
    }
    // append
    const cur = currentText.startsWith("<") ? currentText : mdToEditorHtml(currentText);
    const addition = aiHtml || `<p>${escapeHtml(aiText)}</p>`;
    const sep = '<hr /><p><em>Complemento da IA</em></p>';
    onApply(mode, `${cur || ""}${cur ? sep : ""}${addition}`);
  };

  return (
    <Modal open={open} title={title} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-[var(--color-text-muted)]">
          Compare o original importado com o que você edita. Nada é sobrescrito sem confirmação.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-faint)]">
              Original da IA
            </div>
            <div className="prose-atlas max-h-64 overflow-auto text-sm">
              <Markdown content={aiDisplay} />
            </div>
          </div>
          <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-faint)]">
              Sua edição atual
            </div>
            <div className="prose-atlas max-h-64 overflow-auto text-sm">
              <Markdown content={currentDisplay} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => apply("keep")}>Manter minha edição</Button>
          <Button onClick={() => apply("append")}>Acrescentar original</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (
                !confirm(
                  "Substituir sua edição pelo original da IA? Suas alterações nesta área serão perdidas.",
                )
              ) {
                return;
              }
              apply("replace");
            }}
          >
            Substituir pela IA
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
