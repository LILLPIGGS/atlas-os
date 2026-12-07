import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { SafeMarkdown } from "@/components/SafeMarkdown";

type MathfieldEl = HTMLElement & {
  getValue: (format?: string) => string;
  setValue: (value: string) => void;
  focus: () => void;
};

const QUICK = [
  { label: "Fração", latex: "\\frac{a}{b}" },
  { label: "Potência", latex: "x^{n}" },
  { label: "Raiz", latex: "\\sqrt{x}" },
  { label: "Índice", latex: "x_{i}" },
  { label: "Soma", latex: "\\sum_{i=1}^{n} a_i" },
  { label: "Integral", latex: "\\int_{a}^{b} f(x)\\,dx" },
  { label: "Derivada", latex: "\\frac{d}{dx}f(x)" },
  { label: "Limite", latex: "\\lim_{x\\to\\infty}" },
  { label: "Matriz", latex: "\\begin{pmatrix}a & b\\\\ c & d\\end{pmatrix}" },
  { label: "π", latex: "\\pi" },
  { label: "θ", latex: "\\theta" },
  { label: "∞", latex: "\\infty" },
  { label: "±", latex: "\\pm" },
  { label: "≠", latex: "\\neq" },
  { label: "≤", latex: "\\leq" },
  { label: "≥", latex: "\\geq" },
];

export function FormulaModal({
  open,
  onClose,
  onInsert,
  initial = "x^2",
  mode = "insert",
  readOnly = false,
  initialDisplay = false,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  /** `display`: fórmula em destaque (bloco centralizado) em vez de no meio da linha. */
  onInsert: (latex: string, display: boolean) => void;
  initial?: string;
  /** "edit": fórmula já existente — mostra o LaTeX original para copiar/editar. */
  mode?: "insert" | "edit";
  readOnly?: boolean;
  initialDisplay?: boolean;
  onRemove?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathfieldEl | null>(null);
  const [ready, setReady] = useState(false);
  const [advanced, setAdvanced] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [display, setDisplay] = useState(initialDisplay);
  const [copied, setCopied] = useState(false);
  /** Quem foi editado por último: o código LaTeX (padrão — preserva o original) ou o campo visual. */
  const lastSource = useRef<"code" | "field">("code");

  useEffect(() => {
    if (!open) return;
    setAdvanced(initial);
    setDisplay(initialDisplay);
    setCopied(false);
    lastSource.current = "code";
  }, [open, initial, initialDisplay]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        await import("mathlive");
        await import("mathlive/static.css");
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = "";
        const el = document.createElement("math-field") as MathfieldEl;
        el.setAttribute(
          "style",
          "display:block;min-height:72px;padding:12px;font-size:1.35rem;border-radius:10px;border:1px solid var(--color-border-subtle);background:var(--color-bg-soft);width:100%;",
        );
        el.setValue(initial);
        if (readOnly) el.setAttribute("read-only", "");
        el.addEventListener("input", () => {
          lastSource.current = "field";
          setAdvanced(el.getValue("latex"));
        });
        hostRef.current.appendChild(el);
        fieldRef.current = el;
        setReady(true);
        setAdvanced(initial);
        setTimeout(() => el.focus(), 50);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      fieldRef.current = null;
      setReady(false);
    };
  }, [open, initial, readOnly]);

  const currentLatex = () => {
    if (lastSource.current === "code") return advanced.trim();
    const fromField = fieldRef.current?.getValue("latex")?.trim();
    return fromField || advanced.trim();
  };

  return (
    <Modal open={open} title={mode === "edit" ? "Fórmula" : "Inserir fórmula"} onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          {mode === "edit"
            ? "Veja a fórmula, copie o código LaTeX original ou edite-a."
            : "Monte a fórmula visualmente. Toque nos botões para inserir estruturas comuns — não é necessário conhecer códigos avançados."}
        </p>
        <div ref={hostRef} className="min-h-[72px]" />
        {!ready && !error && (
          <p className="text-xs text-[var(--color-text-faint)]">Carregando editor…</p>
        )}
        {error && (
          <p className="text-sm text-[var(--color-danger)]">
            Não foi possível carregar o editor visual. Use o campo abaixo.
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {QUICK.map((q) => (
            <button
              key={q.label}
              type="button"
              className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] px-2 py-1 text-xs hover:border-[var(--color-border)]"
              onClick={() => {
                const mf = fieldRef.current;
                if (mf) {
                  const cur = mf.getValue("latex") || "";
                  mf.setValue(cur + q.latex);
                  lastSource.current = "field";
                  setAdvanced(mf.getValue("latex"));
                  mf.focus();
                } else {
                  setAdvanced((a) => a + q.latex);
                }
              }}
            >
              {q.label}
            </button>
          ))}
        </div>
        <details className="text-sm" open={mode === "edit"}>
          <summary className="cursor-pointer text-[var(--color-text-muted)]">
            {mode === "edit" ? "Código LaTeX original" : "Opção avançada (código da fórmula)"}
          </summary>
          <div className="mt-2 space-y-2">
            <Field label="Código">
              <div className="flex gap-2">
                <Input
                  value={advanced}
                  readOnly={readOnly}
                  aria-label="Código LaTeX"
                  className="font-mono"
                  onChange={(e) => {
                    lastSource.current = "code";
                    setAdvanced(e.target.value);
                    fieldRef.current?.setValue(e.target.value);
                  }}
                  spellCheck={false}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  title="Copiar o código LaTeX"
                  onClick={() => {
                    void navigator.clipboard?.writeText(currentLatex()).then(
                      () => setCopied(true),
                      () => setCopied(false),
                    );
                  }}
                >
                  {copied ? "Copiado" : "Copiar LaTeX"}
                </Button>
              </div>
            </Field>
            {advanced.trim() && (
              <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] px-3 py-2">
                <div className="mb-1 text-xs text-[var(--color-text-faint)]">Pré-visualização</div>
                <SafeMarkdown content={`$$\n${advanced.trim()}\n$$`} className="atlas-md-full" />
              </div>
            )}
          </div>
        </details>
        {mode === "insert" && !readOnly && (
          <label className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]">
            <input type="checkbox" checked={display} onChange={(e) => setDisplay(e.target.checked)} />
            Fórmula em destaque (linha própria, centralizada)
          </label>
        )}
        <div className="flex justify-end gap-2">
          {mode === "edit" && onRemove && !readOnly && (
            <Button variant="ghost" className="mr-auto text-[var(--color-danger)]" onClick={onRemove}>
              Remover fórmula
            </Button>
          )}
          <Button onClick={onClose}>{readOnly ? "Fechar" : "Cancelar"}</Button>
          {!readOnly && (
            <Button
              variant="primary"
              onClick={() => {
                const latex = currentLatex();
                if (!latex) return;
                onInsert(latex, display);
                onClose();
              }}
            >
              {mode === "edit" ? "Salvar fórmula" : "Inserir no texto"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
