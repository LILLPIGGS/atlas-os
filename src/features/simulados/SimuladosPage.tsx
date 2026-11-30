import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock3, Play } from "lucide-react";
import { api } from "@/services/api";
import type { Subject } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";

export function SimuladosPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState(30);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    api.listSubjects().then(setSubjects);
  }, []);

  const estimate = useMemo(() => Math.max(1, Math.round(minutes)), [minutes]);

  const start = async () => {
    setLoading(true);
    try {
      const session = await api.createExerciseSession(
        subjectId || undefined,
        undefined,
        undefined,
        count,
      );
      if (!session.length) {
        toast.push("Não há exercícios suficientes para montar o simulado", "error");
        return;
      }
      sessionStorage.setItem(
        "atlas.simulado",
        JSON.stringify({
          exerciseIds: session.map((e) => e.id),
          endsAt: Date.now() + estimate * 60_000,
          startedAt: Date.now(),
        }),
      );
      sessionStorage.setItem("atlas.session", JSON.stringify(session.map((e) => e.id)));
      toast.push(`Simulado iniciado · ${session.length} questões · ${estimate} min`);
      navigate(`/exercises/${session[0].id}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Simulados</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Monte uma sessão cronometrada com exercícios do seu banco.
        </p>
      </div>

      {!subjects.length ? (
        <EmptyState
          title="Cadastre disciplinas e exercícios primeiro"
          description="O simulado usa o banco de exercícios já existente."
          actionLabel="Ir para exercícios"
          onAction={() => navigate("/exercises")}
        />
      ) : (
        <section className="space-y-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-5">
          <Field label="Disciplina (opcional)">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Todas</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quantidade de questões">
              <Input
                type="number"
                min={3}
                max={50}
                value={count}
                onChange={(e) => setCount(Number(e.target.value) || 10)}
              />
            </Field>
            <Field label="Tempo (minutos)">
              <Input
                type="number"
                min={5}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value) || 30)}
              />
            </Field>
          </div>
          <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
            <Clock3 size={14} />
            Ao iniciar, o cronômetro fica ativo na sessão de exercícios.
          </p>
          <Button variant="primary" disabled={loading} onClick={() => void start()}>
            <Play size={14} /> {loading ? "Preparando…" : "Iniciar simulado"}
          </Button>
        </section>
      )}
    </div>
  );
}
