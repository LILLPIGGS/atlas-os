export type GuideStep = {
  target: string;
  title: string;
  body: string;
};

const GUIDES: Record<string, GuideStep[]> = {
  widgets: [
    {
      target: "[data-tour='customize-dashboard']",
      title: "Personalizar painel",
      body: "Clique aqui para entrar no modo de edição. Os controles só aparecem enquanto você edita.",
    },
    {
      target: "[data-tour='widget-library']",
      title: "Biblioteca de widgets",
      body: "Aqui você adiciona widgets prontos ou cria um personalizado, tudo em português.",
    },
    {
      target: "[data-tour='dashboard-grid']",
      title: "Arrastar e redimensionar",
      body: "No modo edição, arraste pelo cabeçalho para reordenar e use os botões de tamanho.",
    },
  ],
};

type Listener = (state: {
  active: boolean;
  guideId: string | null;
  step: number;
  steps: GuideStep[];
}) => void;

let activeGuide: string | null = null;
let step = 0;
const listeners = new Set<Listener>();

function emit() {
  const steps = activeGuide ? GUIDES[activeGuide] ?? [] : [];
  const payload = {
    active: !!activeGuide,
    guideId: activeGuide,
    step,
    steps,
  };
  listeners.forEach((l) => l(payload));
}

export function subscribeGuide(listener: Listener): () => void {
  listeners.add(listener);
  emit();
  return () => {
    listeners.delete(listener);
  };
}

export function startGuide(guideId: string) {
  if (!GUIDES[guideId]?.length) return;
  activeGuide = guideId;
  step = 0;
  emit();
}

export function nextGuideStep() {
  if (!activeGuide) return;
  const steps = GUIDES[activeGuide];
  if (step + 1 >= steps.length) {
    endGuide();
    return;
  }
  step += 1;
  emit();
}

export function prevGuideStep() {
  if (!activeGuide) return;
  step = Math.max(0, step - 1);
  emit();
}

export function endGuide() {
  activeGuide = null;
  step = 0;
  emit();
}

export function restartGuide(guideId: string) {
  startGuide(guideId);
}
