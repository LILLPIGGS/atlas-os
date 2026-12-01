import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";

const PALETTE = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
];

export function QuickEditTitle({
  name,
  color,
  onSave,
  entityLabel = "item",
}: {
  name: string;
  color?: string | null;
  onSave: (next: { name: string; color?: string }) => Promise<void> | void;
  entityLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [draftColor, setDraftColor] = useState(color ?? "#3b82f6");
  const [saving, setSaving] = useState(false);

  return (
    <>
      <button
        type="button"
        className="inline-flex rounded p-1 text-[var(--color-text-faint)] hover:bg-[var(--color-bg-soft)] hover:text-[var(--color-text)]"
        title={`Editar ${entityLabel}`}
        aria-label={`Editar ${entityLabel}`}
        onClick={() => {
          setDraftName(name);
          setDraftColor(color ?? "#3b82f6");
          setOpen(true);
        }}
      >
        <Pencil size={14} />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 shadow-xl">
            <h3 className="font-semibold">Editar {entityLabel}</h3>
            <Field label="Nome">
              <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} />
            </Field>
            <Field label="Cor">
              <div className="flex flex-wrap gap-2">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="h-7 w-7 rounded-full border-2"
                    style={{
                      background: c,
                      borderColor: draftColor === c ? "var(--color-text)" : "transparent",
                    }}
                    onClick={() => setDraftColor(c)}
                  />
                ))}
                <Input
                  type="color"
                  className="h-7 w-10 p-0"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.target.value)}
                />
              </div>
            </Field>
            <div
              className="rounded-lg px-3 py-2 text-sm font-medium text-white"
              style={{ background: draftColor }}
            >
              Prévia: {draftName || "—"}
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setOpen(false)}>Cancelar</Button>
              <Button
                variant="primary"
                disabled={saving || !draftName.trim()}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onSave({ name: draftName.trim(), color: draftColor });
                    setOpen(false);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Salvar
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
