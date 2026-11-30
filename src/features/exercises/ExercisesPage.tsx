import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ClipboardList, Play, Plus } from "lucide-react";
import { api } from "@/services/api";
import type { Exercise, Subject } from "@/types/models";
import { KIND_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export function ExercisesPage() {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filterSubject, setFilterSubject] = useState("");
  const [modal, setModal] = useState(false);
  const [sessionModal, setSessionModal] = useState(false);
  const [sessionLimit, setSessionLimit] = useState(5);
  const [form, setForm] = useState({
    title: "",
    stemMd: "",
    kind: "multiple_choice",
    subjectId: "",
    difficulty: 3,
    answerMd: "",
    solutionMd: "",
    optionsText: "A) \nB) \nC) \nD) ",
    correctOption: "A",
  });
  const toast = useToast();
  const navigate = useNavigate();

  const load = async () => {
    setSubjects(await api.listSubjects());
    setExercises(await api.listExercises(filterSubject || undefined));
  };

  useEffect(() => {
    void load();
  }, [filterSubject]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Banco de exercícios</h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Questões, sessões de prática e registro de tentativas.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setSessionModal(true)}>
            <Play size={14} /> Sessão
          </Button>
          <Button variant="primary" onClick={() => setModal(true)}>
            <Plus size={14} /> Exercício
          </Button>
        </div>
      </div>

      <Select
        className="max-w-xs"
        value={filterSubject}
        onChange={(e) => setFilterSubject(e.target.value)}
      >
        <option value="">Todas as disciplinas</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>

      {!exercises.length ? (
        <EmptyState
          icon={<ClipboardList size={20} />}
          title="Nenhum exercício cadastrado"
          description="Crie questões manualmente ou importe um pacote JSON da Central de IA."
          actionLabel="Criar exercício"
          onAction={() => setModal(true)}
        />
      ) : (
        <div className="space-y-2">
          {exercises.map((e) => (
            <Link
              key={e.id}
              to={`/exercises/${e.id}`}
              className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 hover:border-[var(--color-border)]"
            >
              <div>
                <div className="font-medium">{e.title}</div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  {KIND_LABELS[e.kind] ?? e.kind} · dificuldade {e.difficulty}
                </div>
              </div>
              <Badge>Abrir</Badge>
            </Link>
          ))}
        </div>
      )}

      <Modal open={modal} title="Novo exercício" onClose={() => setModal(false)} wide>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                <option value="multiple_choice">Objetiva</option>
                <option value="discursive">Discursiva</option>
                <option value="calculation">Cálculo</option>
                <option value="true_false">Verdadeiro/Falso</option>
              </Select>
            </Field>
            <Field label="Disciplina">
              <Select
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
              >
                <option value="">Sem disciplina</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Enunciado (Markdown/LaTeX)">
            <Textarea
              value={form.stemMd}
              onChange={(e) => setForm({ ...form, stemMd: e.target.value })}
            />
          </Field>
          {form.kind === "multiple_choice" && (
            <>
              <Field label="Alternativas (uma por linha)">
                <Textarea
                  value={form.optionsText}
                  onChange={(e) => setForm({ ...form, optionsText: e.target.value })}
                />
              </Field>
              <Field label="Alternativa correta (letra inicial)">
                <Input
                  value={form.correctOption}
                  onChange={(e) => setForm({ ...form, correctOption: e.target.value })}
                />
              </Field>
            </>
          )}
          <Field label="Resposta">
            <Textarea
              value={form.answerMd}
              onChange={(e) => setForm({ ...form, answerMd: e.target.value })}
            />
          </Field>
          <Field label="Resolução comentada">
            <Textarea
              value={form.solutionMd}
              onChange={(e) => setForm({ ...form, solutionMd: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!form.title.trim() || !form.stemMd.trim()) return;
                const options =
                  form.kind === "multiple_choice"
                    ? form.optionsText
                        .split("\n")
                        .map((l) => l.trim())
                        .filter(Boolean)
                        .map((text, i) => ({
                          id: String.fromCharCode(65 + i),
                          text,
                          correct:
                            text.trim().toUpperCase().startsWith(form.correctOption.toUpperCase()) ||
                            String.fromCharCode(65 + i) === form.correctOption.toUpperCase(),
                        }))
                    : undefined;
                const created = await api.createExercise({
                  title: form.title,
                  stemMd: form.stemMd,
                  kind: form.kind,
                  subjectId: form.subjectId || undefined,
                  difficulty: form.difficulty,
                  answerMd: form.answerMd || undefined,
                  solutionMd: form.solutionMd || undefined,
                  optionsJson: options ? JSON.stringify(options) : undefined,
                });
                toast.push("Exercício criado");
                setModal(false);
                navigate(`/exercises/${created.id}`);
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={sessionModal} title="Iniciar sessão de exercícios" onClose={() => setSessionModal(false)}>
        <div className="space-y-3">
          <Field label="Disciplina">
            <Select value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)}>
              <option value="">Todas</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantidade">
            <Input
              type="number"
              min={1}
              max={50}
              value={sessionLimit}
              onChange={(e) => setSessionLimit(Number(e.target.value))}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setSessionModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                const session = await api.createExerciseSession(
                  filterSubject || undefined,
                  undefined,
                  undefined,
                  sessionLimit,
                );
                if (!session.length) {
                  toast.push("Nenhum exercício encontrado para a sessão", "error");
                  return;
                }
                sessionStorage.setItem("atlas.session", JSON.stringify(session.map((e) => e.id)));
                setSessionModal(false);
                navigate(`/exercises/${session[0].id}?session=1`);
              }}
            >
              Começar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
