import { useEffect, useMemo, useState } from "react";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { Content, Exercise, Subject, Unit } from "@/types/models";
import { KIND_LABELS, MASTERY_LABELS } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { MasteryBadge } from "@/components/MasteryBadge";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackButton } from "@/components/BackButton";
import { useToast } from "@/components/ui/Toast";
import { Markdown } from "@/components/Markdown";
import { errorMessage } from "@/lib/errors";

export function UnitDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [unit, setUnit] = useState<Unit | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [contents, setContents] = useState<Content[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [flashcardCount, setFlashcardCount] = useState(0);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [contentModal, setContentModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [contentForm, setContentForm] = useState({ title: "", description: "" });
  const [editForm, setEditForm] = useState({ name: "", description: "", objectivesMd: "" });
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    // ATL-038: uma falha aqui deixava a tela vazia (ou em "Carregando…") sem explicar nada.
    let u: Unit | null;
    let unitContents: Content[];
    try {
      setLoadError(null);
      u = await api.getUnit(id);
      if (!u) {
        navigate("/academic");
        return;
      }
      setUnit(u);
      const sub = await api.getSubject(u.subjectId);
      setSubject(sub);
      const allContents = await api.listContents(u.subjectId);
      unitContents = allContents
        .filter((c) => c.unitId === u!.id)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title));
      setContents(unitContents);
    } catch (e) {
      setLoadError(errorMessage(e));
      return;
    }

    try {
      const ex = await api.listExercises(u.subjectId);
      const contentIds = new Set(unitContents.map((c) => c.id));
      setExercises(ex.filter((e) => e.contentId && contentIds.has(e.contentId)));
    } catch {
      setExercises([]);
    }

    try {
      const cards = await api.listFlashcards();
      const contentIds = new Set(unitContents.map((c) => c.id));
      setFlashcardCount(
        cards.filter(
          (c) =>
            (c.contentId && contentIds.has(c.contentId)) ||
            (c.subjectId === u.subjectId && !c.contentId),
        ).length,
      );
    } catch {
      setFlashcardCount(0);
    }
  };

  // 0.6.0 (Mini Atlas): mudança feita na outra interface (ou em outra tela) atualiza esta.
  useDataChanged(DATA.academic, () => {
    void load();
  });

  useEffect(() => {
    void load();
  }, [id]);

  const progress = useMemo(() => {
    if (!contents.length) return 0;
    const done = contents.filter(
      (c) => c.mastery === "understood" || c.mastery === "mastered",
    ).length;
    return Math.round((done / contents.length) * 100);
  }, [contents]);

  if (loadError) {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p className="text-[var(--color-danger)]">Não foi possível carregar a unidade: {loadError}</p>
        <Button onClick={() => void load()}>Tentar novamente</Button>
      </div>
    );
  }

  if (!unit) {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando…</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <BackButton
            fallbackTo={subject ? `/academic/subjects/${subject.id}` : "/academic"}
          />
          <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs text-[var(--color-text-muted)]">
            <Link to="/academic" className="hover:text-[var(--color-accent)]">
              Acadêmico
            </Link>
            <span>/</span>
            {subject ? (
              <Link
                to={`/academic/subjects/${subject.id}`}
                className="hover:text-[var(--color-accent)]"
              >
                {subject.name}
              </Link>
            ) : (
              <span>Disciplina</span>
            )}
            <span>/</span>
            <span className="text-[var(--color-text)]">{unit.name}</span>
          </nav>
          <h1 className="font-serif text-2xl font-semibold">{unit.name}</h1>
          {unit.description && (
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{unit.description}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setEditForm({
                name: unit.name,
                description: unit.description ?? "",
                objectivesMd: unit.objectivesMd ?? "",
              });
              setEditModal(true);
            }}
          >
            Editar unidade
          </Button>
          <Button variant="primary" onClick={() => setContentModal(true)}>
            <Plus size={14} /> Conteúdo
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Mover esta unidade para a lixeira?")) return;
              await api.deleteUnit(unit.id);
              toast.push("Unidade enviada para a lixeira");
              navigate(subject ? `/academic/subjects/${subject.id}` : "/academic");
            }}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </div>

      {unit.objectivesMd && (
        <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
            Objetivos
          </div>
          <Markdown content={unit.objectivesMd} />
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Conteúdos</div>
          <div className="mt-1 text-2xl font-semibold">{contents.length}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Progresso</div>
          <div className="mt-1 text-2xl font-semibold">{progress}%</div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-bg-soft)]">
            <div
              className="h-full rounded-full bg-[var(--color-accent)]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="text-xs text-[var(--color-text-faint)]">Disciplina</div>
          <div className="mt-1 text-sm font-medium">
            {subject ? (
              <Link
                to={`/academic/subjects/${subject.id}`}
                className="text-[var(--color-accent)] hover:underline"
              >
                {subject.name}
              </Link>
            ) : (
              "—"
            )}
          </div>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Conteúdos da unidade</h2>
        {!contents.length ? (
          <EmptyState
            title="Nenhum conteúdo nesta unidade"
            description="Crie tópicos de estudo vinculados a esta unidade."
            actionLabel="Criar conteúdo"
            onAction={() => setContentModal(true)}
          />
        ) : (
          <div className="space-y-2">
            {contents.map((c, index) => (
              <div
                key={c.id}
                className="flex items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2 hover:border-[var(--color-border)]"
              >
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    className="rounded p-1 text-[var(--color-text-faint)] hover:bg-[var(--color-bg-soft)] disabled:opacity-30"
                    disabled={index === 0}
                    title="Mover para cima"
                    aria-label={`Mover ${c.title} para cima`}
                    onClick={async () => {
                      const next = [...contents];
                      const tmp = next[index - 1];
                      next[index - 1] = next[index];
                      next[index] = tmp;
                      setContents(next);
                      await api.reorderContents(next.map((x) => x.id));
                      toast.push("Ordem salva");
                    }}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-[var(--color-text-faint)] hover:bg-[var(--color-bg-soft)] disabled:opacity-30"
                    disabled={index === contents.length - 1}
                    title="Mover para baixo"
                    aria-label={`Mover ${c.title} para baixo`}
                    onClick={async () => {
                      const next = [...contents];
                      const tmp = next[index + 1];
                      next[index + 1] = next[index];
                      next[index] = tmp;
                      setContents(next);
                      await api.reorderContents(next.map((x) => x.id));
                      toast.push("Ordem salva");
                    }}
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
                <Link to={`/study/${c.id}`} className="flex min-w-0 flex-1 items-center justify-between py-1">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{c.title}</div>
                    <div className="text-xs text-[var(--color-text-muted)]">
                      {MASTERY_LABELS[c.mastery] ?? c.mastery} · prioridade {c.priority}
                    </div>
                  </div>
                  <MasteryBadge mastery={c.mastery} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
        <button
          type="button"
          className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold"
          onClick={() => setRelatedOpen((o) => !o)}
        >
          {relatedOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          Materiais relacionados
          <Badge className="ml-auto">
            {exercises.length} ex. · {flashcardCount} cards
          </Badge>
        </button>
        {relatedOpen && (
          <div className="space-y-3 border-t border-[var(--color-border-subtle)] p-4">
            {!exercises.length ? (
              <p className="text-sm text-[var(--color-text-muted)]">
                Nenhum exercício ligado aos conteúdos desta unidade.
              </p>
            ) : (
              <div className="space-y-2">
                {exercises.map((e) => (
                  <Link
                    key={e.id}
                    to={`/exercises/${e.id}`}
                    className="flex items-center justify-between rounded-lg border border-[var(--color-border-subtle)] px-3 py-2 text-sm hover:border-[var(--color-border)]"
                  >
                    <span>{e.title}</span>
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {KIND_LABELS[e.kind] ?? e.kind}
                    </span>
                  </Link>
                ))}
              </div>
            )}
            {flashcardCount > 0 && (
              <p className="text-xs text-[var(--color-text-muted)]">
                {flashcardCount} flashcard(s) relacionados — veja em{" "}
                <Link to="/flashcards" className="text-[var(--color-accent)]">
                  Flashcards
                </Link>
                .
              </p>
            )}
          </div>
        )}
      </section>

      <Modal open={contentModal} title="Novo conteúdo na unidade" onClose={() => setContentModal(false)}>
        <div className="space-y-3">
          <Field label="Título">
            <Input
              value={contentForm.title}
              onChange={(e) => setContentForm({ ...contentForm, title: e.target.value })}
            />
          </Field>
          <Field label="Descrição">
            <Textarea
              value={contentForm.description}
              onChange={(e) => setContentForm({ ...contentForm, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setContentModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!contentForm.title.trim()) return;
                const created = await api.createContent({
                  subjectId: unit.subjectId,
                  unitId: unit.id,
                  title: contentForm.title,
                  description: contentForm.description || undefined,
                });
                toast.push("Conteúdo criado");
                setContentModal(false);
                setContentForm({ title: "", description: "" });
                navigate(`/study/${created.id}`);
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={editModal} title="Editar unidade" onClose={() => setEditModal(false)}>
        <div className="space-y-3">
          <Field label="Nome">
            <Input
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            />
          </Field>
          <Field label="Descrição">
            <Textarea
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </Field>
          <Field label="Objetivos">
            <Textarea
              value={editForm.objectivesMd}
              onChange={(e) => setEditForm({ ...editForm, objectivesMd: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setEditModal(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!editForm.name.trim()) return;
                const updated = await api.updateUnit(unit.id, {
                  name: editForm.name,
                  description: editForm.description || null,
                  objectivesMd: editForm.objectivesMd || null,
                  position: unit.position,
                });
                setUnit(updated);
                setEditModal(false);
                toast.push("Unidade atualizada");
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
