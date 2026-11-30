import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";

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
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (latex: string) => void;
  initial?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathfieldEl | null>(null);
  const [ready, setReady] = useState(false);
  const [advanced, setAdvanced] = useState(initial);
  const [error, setError] = useState<string | null>(null);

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
  }, [open, initial]);

  const currentLatex = () => {
    const fromField = fieldRef.current?.getValue("latex")?.trim();
    return fromField || advanced.trim();
  };

  return (
    <Modal open={open} title="Inserir fórmula" onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-sm text-[var(--color-text-muted)]">
          Monte a fórmula visualmente. Toque nos botões para inserir estruturas comuns — não é
          necessário conhecer códigos avançados.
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
        <details className="text-sm">
          <summary className="cursor-pointer text-[var(--color-text-muted)]">
            Opção avançada (código da fórmula)
          </summary>
          <div className="mt-2">
            <Field label="Código">
              <Input
                value={advanced}
                onChange={(e) => {
                  setAdvanced(e.target.value);
                  fieldRef.current?.setValue(e.target.value);
                }}
                spellCheck={false}
              />
            </Field>
          </div>
        </details>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            onClick={() => {
              const latex = currentLatex();
              if (!latex) return;
              onInsert(latex);
              onClose();
            }}
          >
            Inserir no texto
          </Button>
        </div>
      </div>
    </Modal>
  );
}
