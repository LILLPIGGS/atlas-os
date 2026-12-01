import { useCallback, useEffect, useState } from "react";
import { create, all, type MathJsStatic } from "mathjs";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

const math = create(all, { number: "number" }) as MathJsStatic;

type AngleMode = "deg" | "rad";

function wrapTrig(mode: AngleMode) {
  const toRad = (x: number) => (mode === "deg" ? (x * Math.PI) / 180 : x);
  const toDeg = (x: number) => (mode === "deg" ? (x * 180) / Math.PI : x);
  return {
    sin: (x: number) => Math.sin(toRad(x)),
    cos: (x: number) => Math.cos(toRad(x)),
    tan: (x: number) => Math.tan(toRad(x)),
    asin: (x: number) => toDeg(Math.asin(x)),
    acos: (x: number) => toDeg(Math.acos(x)),
    atan: (x: number) => toDeg(Math.atan(x)),
  };
}

export function ScientificCalculatorPage() {
  const toast = useToast();
  const [expr, setExpr] = useState("");
  const [display, setDisplay] = useState("0");
  const [ans, setAns] = useState(0);
  const [memory, setMemory] = useState(0);
  const [mode, setMode] = useState<AngleMode>("deg");
  const [exact, setExact] = useState(false);
  const [history, setHistory] = useState<{ expr: string; result: string }[]>([]);
  const [error, setError] = useState("");

  const evaluate = useCallback(
    (raw: string) => {
      setError("");
      try {
        let input = raw.trim().replace(/×/g, "*").replace(/÷/g, "/").replace(/π/g, "pi");
        if (!input) throw new Error("Expressão vazia");
        input = input.replace(/Ans/g, String(ans));
        const scope = {
          ...wrapTrig(mode),
          pi: Math.PI,
          e: Math.E,
          log: Math.log10,
          ln: Math.log,
          logb: (b: number, x: number) => Math.log(x) / Math.log(b),
          abs: Math.abs,
          sqrt: Math.sqrt,
          cbrt: Math.cbrt,
          fact: (n: number) => math.factorial(n),
          exp: Math.exp,
        };
        const result = math.evaluate(input, scope);
        let out: string;
        if (exact && typeof result === "number" && Number.isFinite(result)) {
          try {
            out = math.format(math.fraction(result), { fraction: "ratio" });
          } catch {
            out = String(result);
          }
        } else if (typeof result === "number") {
          out = Number.isFinite(result) ? String(result) : "Erro";
        } else {
          out = math.format(result);
        }
        if (out === "Erro" || out.includes("Infinity")) throw new Error("Resultado inválido");
        setDisplay(out);
        setAns(typeof result === "number" ? result : Number(out) || ans);
        setHistory((h) => [{ expr: raw, result: out }, ...h].slice(0, 30));
        return out;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Erro matemático";
        setError(msg);
        setDisplay("Erro");
        return null;
      }
    },
    [ans, exact, mode],
  );

  const press = (token: string) => {
    setError("");
    if (token === "=") {
      evaluate(expr || display);
      return;
    }
    if (token === "AC") {
      setExpr("");
      setDisplay("0");
      setError("");
      return;
    }
    if (token === "⌫") {
      setExpr((s) => s.slice(0, -1));
      return;
    }
    if (token === "Ans") {
      setExpr((s) => s + "Ans");
      return;
    }
    setExpr((s) => s + token);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key;
      if (/^[0-9.+\-*/()%]$/.test(k)) {
        e.preventDefault();
        press(k === "*" ? "×" : k === "/" ? "÷" : k);
      } else if (k === "Enter" || k === "=") {
        e.preventDefault();
        press("=");
      } else if (k === "Backspace") {
        e.preventDefault();
        press("⌫");
      } else if (k === "Escape") {
        press("AC");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expr, display, ans, mode, exact]);

  const keys: { label: string; token?: string; span?: string; variant?: "primary" | "secondary" | "danger" | "ghost" }[][] = [
    [
      { label: "DEG", token: "__deg" },
      { label: "RAD", token: "__rad" },
      { label: exact ? "≈" : "a/b", token: "__exact" },
      { label: "Ans", token: "Ans" },
    ],
    [
      { label: "sin", token: "sin(" },
      { label: "cos", token: "cos(" },
      { label: "tan", token: "tan(" },
      { label: "π", token: "π" },
    ],
    [
      { label: "sin⁻¹", token: "asin(" },
      { label: "cos⁻¹", token: "acos(" },
      { label: "tan⁻¹", token: "atan(" },
      { label: "e", token: "e" },
    ],
    [
      { label: "log", token: "log(" },
      { label: "ln", token: "ln(" },
      { label: "logᵦ", token: "logb(" },
      { label: "exp", token: "exp(" },
    ],
    [
      { label: "x²", token: "^2" },
      { label: "xʸ", token: "^" },
      { label: "√", token: "sqrt(" },
      { label: "∛", token: "cbrt(" },
    ],
    [
      { label: "(", token: "(" },
      { label: ")", token: ")" },
      { label: "n!", token: "fact(" },
      { label: "|x|", token: "abs(" },
    ],
    [
      { label: "7", token: "7" },
      { label: "8", token: "8" },
      { label: "9", token: "9" },
      { label: "÷", token: "÷", variant: "secondary" },
    ],
    [
      { label: "4", token: "4" },
      { label: "5", token: "5" },
      { label: "6", token: "6" },
      { label: "×", token: "×", variant: "secondary" },
    ],
    [
      { label: "1", token: "1" },
      { label: "2", token: "2" },
      { label: "3", token: "3" },
      { label: "−", token: "-", variant: "secondary" },
    ],
    [
      { label: "0", token: "0" },
      { label: ".", token: "." },
      { label: "%", token: "/100" },
      { label: "+", token: "+", variant: "secondary" },
    ],
    [
      { label: "AC", token: "AC", variant: "danger" },
      { label: "⌫", token: "⌫", variant: "ghost" },
      { label: "MR", token: "__mr" },
      { label: "=", token: "=", variant: "primary" },
    ],
  ];

  const handle = (token: string) => {
    if (token === "__deg") {
      setMode("deg");
      return;
    }
    if (token === "__rad") {
      setMode("rad");
      return;
    }
    if (token === "__exact") {
      setExact((v) => !v);
      return;
    }
    if (token === "__mr") {
      setExpr((s) => s + String(memory));
      return;
    }
    press(token);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(280px,380px)_1fr]">
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
          <span>{mode === "deg" ? "Graus" : "Radianos"}</span>
          <span>M={memory}</span>
        </div>
        <div className="mb-1 min-h-[1.25rem] truncate text-right text-xs text-[var(--color-text-muted)]">
          {expr || " "}
        </div>
        <div className="mb-3 rounded-lg bg-[var(--color-bg-soft)] px-3 py-3 text-right font-mono text-2xl tracking-tight">
          {display}
        </div>
        {error && <div className="mb-2 text-xs text-[var(--color-danger)]">{error}</div>}
        <div className="grid gap-1.5">
          {keys.map((row, i) => (
            <div key={i} className="grid grid-cols-4 gap-1.5">
              {row.map((k) => (
                <Button
                  key={k.label + k.token}
                  size="sm"
                  variant={k.variant ?? "secondary"}
                  className="h-10 font-mono"
                  onClick={() => handle(k.token!)}
                >
                  {k.label}
                </Button>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-1">
          <Button size="sm" onClick={() => setMemory(ans)}>
            MS
          </Button>
          <Button size="sm" onClick={() => setMemory(0)}>
            MC
          </Button>
          <Button size="sm" onClick={() => setMemory((m) => m + ans)}>
            M+
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(display);
              toast.push("Resultado copiado");
            }}
          >
            Copiar
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
        <div className="mb-2 text-sm font-semibold">Histórico</div>
        <ul className="max-h-[480px] space-y-1 overflow-auto text-sm">
          {history.map((h, i) => (
            <li key={i}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-left hover:bg-[var(--color-bg-soft)]"
                onClick={() => {
                  setExpr(h.expr);
                  setDisplay(h.result);
                }}
              >
                <div className="truncate text-xs text-[var(--color-text-muted)]">{h.expr}</div>
                <div className="font-mono">= {h.result}</div>
              </button>
            </li>
          ))}
          {!history.length && (
            <li className="text-xs text-[var(--color-text-muted)]">Os cálculos aparecem aqui.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
