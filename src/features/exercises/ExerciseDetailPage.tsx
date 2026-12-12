import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, Trash2, X } from "lucide-react";
import { api } from "@/services/api";
import type { Exercise, ExerciseOption } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Markdown } from "@/components/Markdown";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { MathText } from "@/components/SafeMarkdown";
import { parseOptions } from "@/domain/sessionRunner";

export function ExerciseDetailPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const [simLeft, setSimLeft] = useState<number | null>(null);
  // 0.6.0: todos os conteúdos que o exercício aborda (principal primeiro).
  const [covered, setCovered] = useState<{ id: string; title: string }[]>([]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setCovered([]);
    void (async () => {
      try {
        const ids = await api.listExerciseContents(id);
        const list = await Promise.all(ids.map((cid) => api.getContent(cid).catch(() => null)));
        if (alive) setCovered(list.filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({ id: c.id, title: c.title })));
      } catch {
        if (alive) setCovered([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    api.getExercise(id).then((e) => {
      if (!e) navigate("/exercises");
      else {
        setExercise(e);
        setAnswer("");
        setSelected(null);
        setRevealed(false);
        setResult(null);
      }
    });
  }, [id]);

  useEffect(() => {
    const tick = () => {
      const raw = sessionStorage.getItem("atlas.simulado");
      if (!raw) {
        setSimLeft(null);
        return;
      }
      try {
        const data = JSON.parse(raw) as { endsAt: number };
        const left = Math.max(0, Math.floor((data.endsAt - Date.now()) / 1000));
        setSimLeft(left);
        if (left <= 0) {
          sessionStorage.removeItem("atlas.simulado");
          sessionStorage.removeItem("atlas.session");
          toast.push("Tempo do simulado esgotado", "error");
          navigate("/simulados");
        }
      } catch {
        setSimLeft(null);
      }
    };
    tick();
    const idTimer = window.setInterval(tick, 1000);
    return () => window.clearInterval(idTimer);
  }, [navigate, toast]);

  const options = useMemo<ExerciseOption[]>(() => parseOptions(exercise?.optionsJson), [exercise]);

  if (!exercise) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando…</div>;
  }

  const submit = async (isCorrect?: boolean) => {
    const given =
      exercise.kind === "multiple_choice" || exercise.kind === "true_false"
        ? selected ?? answer
        : answer;
    await api.recordAttempt({
      exerciseId: exercise.id,
      answerGiven: given || undefined,
      isCorrect,
    });
    setResult(isCorrect ?? null);
    setRevealed(true);
    toast.push("Tentativa registrada");
  };

  const nextInSession = () => {
    const raw = sessionStorage.getItem("atlas.session");
    if (!raw) {
      navigate("/exercises");
      return;
    }
    const ids: string[] = JSON.parse(raw);
    const idx = ids.indexOf(exercise.id);
    if (idx >= 0 && idx < ids.length - 1) {
      navigate(`/exercises/${ids[idx + 1]}?session=1`);
    } else {
      const wasSim = !!sessionStorage.getItem("atlas.simulado");
      sessionStorage.removeItem("atlas.session");
      sessionStorage.removeItem("atlas.simulado");
      toast.push(wasSim ? "Simulado concluído" : "Sessão concluída");
      navigate(wasSim ? "/simulados" : "/exercises");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button
        className="inline-flex items-center gap-1 text-xs text-[var(--color-text-muted)]"
        onClick={() => navigate("/exercises")}
      >
        <ArrowLeft size={14} /> Banco de exercícios
      </button>

      {simLeft != null && (
        <div className="rounded-lg border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 px-3 py-2 text-sm text-[var(--color-warning)]">
          Simulado · tempo restante{" "}
          <span className="font-mono font-semibold">
            {String(Math.floor(simLeft / 60)).padStart(2, "0")}:
            {String(simLeft % 60).padStart(2, "0")}
          </span>
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold"><MathText text={exercise.title} /></h1>
          <div className="mt-1 flex gap-2">
            <Badge>dificuldade {exercise.difficulty}</Badge>
            {(params.get("session") || simLeft != null) && (
              <Badge tone="accent">{simLeft != null ? "Simulado" : "Modo sessão"}</Badge>
            )}
          </div>
          {covered.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
              <span>{covered.length > 1 ? "Conteúdos:" : "Conteúdo:"}</span>
              {covered.map((c) => (
                <Link
                  key={c.id}
                  to={`/study/${c.id}`}
                  className="rounded-md bg-[var(--color-bg-soft)] px-2 py-0.5 hover:text-[var(--color-accent)]"
                >
                  <MathText text={c.title} />
                </Link>
              ))}
            </div>
          )}
        </div>
        <Button
          variant="danger"
          onClick={async () => {
            if (!confirm("Excluir exercício?")) return;
            await api.deleteExercise(exercise.id);
            toast.push("Exercício excluído");
            navigate("/exercises");
          }}
        >
          <Trash2 size={14} />
        </Button>
      </div>

      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-5">
        <Markdown content={exercise.stemMd} />
      </div>

      {exercise.kind === "multiple_choice" || exercise.kind === "true_false" ? (
        <div className="space-y-2">
          {(exercise.kind === "true_false"
            ? [
                { id: "V", text: "Verdadeiro", correct: exercise.answerMd?.toLowerCase().includes("verdadeiro") },
                { id: "F", text: "Falso", correct: exercise.answerMd?.toLowerCase().includes("falso") },
              ]
            : options
          ).map((opt) => (
            <button
              key={opt.id}
              className={`flex w-full rounded-lg border px-4 py-3 text-left text-sm transition ${
                selected === opt.id
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                  : "border-[var(--color-border)] hover:bg-[var(--color-bg-soft)]"
              }`}
              onClick={() => setSelected(opt.id)}
              disabled={revealed}
            >
              <MathText text={opt.text} />
            </button>
          ))}
        </div>
      ) : (
        <Textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Sua resposta…"
          disabled={revealed}
        />
      )}

      {!revealed ? (
        <div className="flex flex-wrap gap-2">
          {(exercise.kind === "multiple_choice" || exercise.kind === "true_false") && (
            <Button
              variant="primary"
              onClick={async () => {
                const opts =
                  exercise.kind === "true_false"
                    ? [
                        {
                          id: "V",
                          correct: exercise.answerMd?.toLowerCase().includes("verdadeiro"),
                        },
                        {
                          id: "F",
                          correct: exercise.answerMd?.toLowerCase().includes("falso"),
                        },
                      ]
                    : options;
                const correct = opts.find((o) => o.id === selected)?.correct;
                await submit(Boolean(correct));
              }}
              disabled={!selected}
            >
              Verificar
            </Button>
          )}
          {(exercise.kind === "discursive" || exercise.kind === "calculation") && (
            <>
              <Button variant="primary" onClick={() => void submit(true)} disabled={!answer.trim()}>
                <Check size={14} /> Marcar como acerto
              </Button>
              <Button variant="danger" onClick={() => void submit(false)} disabled={!answer.trim()}>
                <X size={14} /> Marcar como erro
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <Badge tone={result ? "success" : result === false ? "danger" : "neutral"}>
            {result ? "Correto" : result === false ? "Incorreto" : "Registrado"}
          </Badge>
          {exercise.answerMd && (
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-[var(--color-text-faint)]">
                Resposta
              </div>
              <Markdown content={exercise.answerMd} />
            </div>
          )}
          {exercise.solutionMd && (
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-[var(--color-text-faint)]">
                Resolução
              </div>
              <Markdown content={exercise.solutionMd} />
            </div>
          )}
          {params.get("session") && (
            <Button variant="primary" onClick={nextInSession}>
              Próxima questão
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
