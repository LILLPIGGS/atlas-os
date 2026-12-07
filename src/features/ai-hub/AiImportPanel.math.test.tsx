/**
 * 0.5.3 — fluxo atlas-ai-v1 com fórmulas: JSON → validação → (o que vai para o host) → prévia.
 * As barras invertidas chegam intactas ao armazenamento; JSON com barra única é reparado.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/components/ui/Toast";
import { AiImportPanel } from "./AiImportPanel";
import { parseAtlasPayload } from "@/domain/atlasFormat";
import { ALGEBRA_LINEAR, CALCULO_I, CIRCUITOS, PRE_CALCULO } from "@/test/mathFixtures";

const api = vi.hoisted(() => ({
  listCourses: vi.fn(),
  importAtlasPayload: vi.fn(),
}));
vi.mock("@/services/api", () => ({ api }));

beforeEach(() => {
  api.listCourses.mockResolvedValue([]);
  api.importAtlasPayload.mockReset();
  api.importAtlasPayload.mockResolvedValue({});
});

const BS = "\\";

function openImport() {
  render(
    <MemoryRouter>
      <ToastProvider>
        <AiImportPanel />
      </ToastProvider>
    </MemoryRouter>,
  );
  return screen.getByPlaceholderText(/Cole aqui o pacote/);
}

const payload = {
  format: "atlas-ai-v1",
  version: 1,
  contents: [
    { title: "Função quadrática", notesMd: PRE_CALCULO, formulasMd: CALCULO_I },
    { title: "Matrizes", summaryMd: ALGEBRA_LINEAR, examplesMd: CIRCUITOS },
  ],
  exercises: [
    {
      title: String.raw`Raiz de $x^2 - 4 = 0$`,
      stemMd: String.raw`Resolva $\lim_{x \to 2} \frac{x^2 - 4}{x - 2}$.`,
      kind: "multiple_choice",
      options: [
        { text: "$4$", correct: true },
        { text: String.raw`$\frac{1}{2}$` },
        { text: "R$ 10,00" },
      ],
      solutionMd: String.raw`Fatorando: $\frac{(x-2)(x+2)}{x-2} = x + 2 \to 4$.`,
    },
  ],
  flashcards: [{ frontMd: String.raw`$\det\begin{pmatrix}a&b\\c&d\end{pmatrix}$`, backMd: "$ad - bc$" }],
};

async function preview(text: string) {
  const input = openImport();
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /Validar e pré-visualizar/ }));
  await screen.findByRole("button", { name: "Confirmar importação" });
  const sent = api.importAtlasPayload.mock.calls[0][0] as { payload: typeof payload };
  return sent.payload;
}

describe("atlas-ai-v1 com fórmulas", () => {
  it("barras invertidas chegam intactas ao host (sem duplicar nem remover)", async () => {
    const sent = await preview(JSON.stringify(payload));
    expect(sent.contents?.[0].notesMd).toBe(PRE_CALCULO);
    expect(sent.contents?.[0].formulasMd).toBe(CALCULO_I);
    expect(sent.contents?.[1].summaryMd).toBe(ALGEBRA_LINEAR);
    expect(sent.contents?.[1].examplesMd).toBe(CIRCUITOS);
    expect(sent.exercises?.[0].stemMd).toBe(String.raw`Resolva $\lim_{x \to 2} \frac{x^2 - 4}{x - 2}$.`);
    expect(sent.flashcards?.[0].frontMd).toBe(String.raw`$\det\begin{pmatrix}a&b\\c&d\end{pmatrix}$`);
  });

  it("JSON com LaTeX de barra única é aceito e reparado (\\lim, \\frac, \\theta, \\sqrt)", async () => {
    const text =
      '{"format":"atlas-ai-v1","version":1,"contents":[{"title":"Limites","notesMd":"Seja $' +
      BS + 'lim_{x ' + BS + 'to 0} ' + BS + 'frac{' + BS + 'sin x}{x} = 1$ e $' + BS + 'theta = ' + BS + 'sqrt{2}$"}]}';
    expect(() => JSON.parse(text)).toThrow();
    const sent = await preview(text);
    expect(sent.contents?.[0].notesMd).toBe(String.raw`Seja $\lim_{x \to 0} \frac{\sin x}{x} = 1$ e $\theta = \sqrt{2}$`);
    expect(await screen.findByText(/fórmulas com barra invertida simples foram corrigidas/)).toBeInTheDocument();
  });

  it("a prévia mostra uma amostra com as fórmulas renderizadas", async () => {
    await preview(JSON.stringify(payload));
    fireEvent.click(screen.getByText(/Amostra do material/));
    const box = screen.getByText(/Amostra do material/).closest("details")!;
    expect(box.querySelectorAll(".katex").length).toBeGreaterThan(5);
    expect(box.textContent).toContain("R$ 10,00");
  });
});

describe("parseAtlasPayload", () => {
  it("repara só texto corrompido e não altera o resto", () => {
    const corrupted = JSON.parse(
      '{"format":"atlas-ai-v1","version":1,"contents":[{"title":"T","notesMd":"$' + BS + 'frac{1}{2}$ custa R$ 5"}]}',
    );
    const parsed = parseAtlasPayload(corrupted);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.contents?.[0].notesMd).toBe(String.raw`$\frac{1}{2}$ custa R$ 5`);
    const clean = parseAtlasPayload(payload);
    expect(clean.ok && clean.data.contents?.[0].notesMd).toBe(PRE_CALCULO);
  });
});
