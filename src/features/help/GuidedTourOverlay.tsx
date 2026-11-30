import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  endGuide,
  nextGuideStep,
  prevGuideStep,
  subscribeGuide,
  type GuideStep,
} from "./guidedTour";

export function GuidedTourOverlay() {
  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);
  const [steps, setSteps] = useState<GuideStep[]>([]);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const unsub = subscribeGuide((s) => {
      setActive(s.active);
      setStep(s.step);
      setSteps(s.steps);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!active || !steps[step]) {
      setRect(null);
      return;
    }
    const el = document.querySelector(steps[step].target);
    if (el) {
      setRect(el.getBoundingClientRect());
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      setRect(null);
    }
  }, [active, step, steps]);

  if (!active || !steps[step]) return null;
  const current = steps[step];

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" />
      {rect && (
        <div
          className="absolute rounded-lg ring-2 ring-[var(--color-accent)]"
          style={{
            top: rect.top - 4,
            left: rect.left - 4,
            width: rect.width + 8,
            height: rect.height + 8,
          }}
        />
      )}
      <div
        className="pointer-events-auto absolute w-[min(360px,calc(100vw-2rem))] rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 shadow-xl"
        style={{
          top: rect ? Math.min(window.innerHeight - 200, rect.bottom + 12) : 80,
          left: rect ? Math.min(window.innerWidth - 380, Math.max(16, rect.left)) : 16,
        }}
      >
        <div className="text-xs text-[var(--color-text-faint)]">
          Passo {step + 1} de {steps.length}
        </div>
        <h3 className="mt-1 text-sm font-semibold">{current.title}</h3>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">{current.body}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => endGuide()}>
            Encerrar
          </Button>
          <Button size="sm" disabled={step === 0} onClick={() => prevGuideStep()}>
            Voltar
          </Button>
          <Button size="sm" variant="primary" onClick={() => nextGuideStep()}>
            {step + 1 >= steps.length ? "Concluir" : "Avançar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
