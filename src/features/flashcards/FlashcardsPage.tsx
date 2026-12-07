import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookCopy,
  Brain,
  Copy,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/services/api";
import type { CardInput, Flashcard, FlashcardDeck } from "@/types/v2";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Markdown } from "@/components/Markdown";
import { useToast } from "@/components/ui/Toast";
import { HelpTip } from "@/features/help/HelpTip";
import { MathText } from "@/components/SafeMarkdown";

type View = "decks" | "cards";

export function FlashcardsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [deckId, setDeckId] = useState<string | null>(null);
  const [view, setView] = useState<View>("decks");
  const [query, setQuery] = useState("");
  const [deckModal, setDeckModal] = useState(false);
  const [cardModal, setCardModal] = useState(false);
  const [importModal, setImportModal] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [deckForm, setDeckForm] = useState({ name: "", description: "" });
  const [cardForm, setCardForm] = useState<CardInput>({
    deckId: "",
    frontMd: "",
    backMd: "",
    extraMd: "",
    tags: "",
  });
  const [importText, setImportText] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDecks = async () => {
    setLoading(true);
    try {
      setDecks(await api.listFlashcardDecks());
    } finally {
      setLoading(false);
    }
  };

  const loadCards = async (id: string) => {
    setCards(await api.listFlashcards(id));
  };

  useEffect(() => {
    void loadDecks();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.frontMd.toLowerCase().includes(q) ||
        c.backMd.toLowerCase().includes(q) ||
        (c.tags ?? "").toLowerCase().includes(q),
    );
  }, [cards, query]);

  const openDeck = async (id: string) => {
    setDeckId(id);
    await loadCards(id);
    setView("cards");
  };

  /**
   * Revisão de vencidos: usa a sessão de estudo (0.5.2.6) — anterior/próximo, pular, mostrar
   * resposta, avaliação só depois de revelar, encerrar a qualquer momento.
   */
  const startReview = async (id?: string) => {
    const target = id ?? deckId ?? undefined;
    const list = await api.getDueFlashcards(target ?? undefined, 80);
    if (!list.length) {
      toast.push("Nenhum cartão vencido para revisar", "info");
      return;
    }
    navigate(target ? `/study/session?kind=flashcards&deck=${target}` : "/study/session?kind=flashcards&due=all");
  };

  const saveCard = async () => {
    if (!cardForm.frontMd.trim() || !cardForm.backMd.trim()) {
      toast.push("Preencha frente e verso", "error");
      return;
    }
    const payload = { ...cardForm, deckId: cardForm.deckId || deckId! };
    if (editing) {
      await api.updateFlashcard(editing.id, payload);
      toast.push("Cartão atualizado");
    } else {
      await api.createFlashcard(payload);
      toast.push("Cartão criado");
    }
    setCardModal(false);
    setEditing(null);
    if (deckId) await loadCards(deckId);
    await loadDecks();
  };

  const doImport = async () => {
    if (!deckId) return;
    try {
      let raw: unknown = JSON.parse(importText);
      if (!Array.isArray(raw) && typeof raw === "object" && raw && "flashcards" in raw) {
        raw = (raw as { flashcards: unknown }).flashcards;
      }
      if (!Array.isArray(raw)) throw new Error("Esperado um array de cartões");
      const cardsIn = raw.map((c: { frontMd?: string; backMd?: string; tags?: string }) => ({
        deckId,
        frontMd: c.frontMd ?? "",
        backMd: c.backMd ?? "",
        tags: c.tags,
      }));
      const n = await api.importFlashcardsBulk(deckId, cardsIn);
      toast.push(`${n} cartões importados`);
      setImportModal(false);
      setImportText("");
      await loadCards(deckId);
      await loadDecks();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Falha na importação", "error");
    }
  };

  const exportCards = async () => {
    const blob = new Blob([JSON.stringify(cards, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-flashcards-${deckId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && view === "decks") {
    return <div className="text-sm text-[var(--color-text-muted)]">Carregando flashcards…</div>;
  }

  if (view === "cards" && deckId) {
    const deck = decks.find((d) => d.id === deckId);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <button
              className="mb-1 text-xs text-[var(--color-accent)]"
              onClick={() => {
                setView("decks");
                setDeckId(null);
              }}
            >
              ← Baralhos
            </button>
            <h1 className="font-serif text-2xl font-semibold">{deck?.name ?? "Baralho"}</h1>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">
              {cards.length} cartões · {deck?.dueCount ?? 0} para revisar
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void startReview(deckId)}>
              Revisar
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setCardForm({
                  deckId,
                  frontMd: "",
                  backMd: "",
                  extraMd: "",
                  tags: "",
                });
                setCardModal(true);
              }}
            >
              <Plus size={14} /> Novo cartão
            </Button>
            <Button onClick={() => setImportModal(true)}>
              <Upload size={14} /> Importar
            </Button>
            <Button variant="ghost" onClick={() => void exportCards()}>
              Exportar
            </Button>
          </div>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-faint)]"
          />
          <Input
            className="pl-8"
            placeholder="Pesquisar cartões…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {!filtered.length ? (
          <EmptyState
            icon={<Brain size={20} />}
            title="Nenhum cartão neste baralho"
            description="Crie cartões manualmente, importe um arquivo ou use a Central de IA."
            actionLabel="Criar cartão"
            onAction={() => {
              setCardForm({ deckId, frontMd: "", backMd: "", extraMd: "", tags: "" });
              setCardModal(true);
            }}
          />
        ) : (
          <ul className="space-y-2">
            {filtered.map((c) => (
              <li
                key={c.id}
                className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-sm font-medium"><MathText text={c.frontMd} /></div>
                    <div className="mt-1 line-clamp-1 text-xs text-[var(--color-text-muted)]">
                      <MathText text={c.backMd} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {c.tags && <Badge>{c.tags}</Badge>}
                      <Badge tone="neutral">rep {c.repetitions}</Badge>
                      <Badge tone="neutral">EF {c.easeFactor.toFixed(2)}</Badge>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(c);
                        setCardForm({
                          deckId: c.deckId,
                          frontMd: c.frontMd,
                          backMd: c.backMd,
                          extraMd: c.extraMd ?? "",
                          tags: c.tags ?? "",
                        });
                        setCardModal(true);
                      }}
                    >
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await api.duplicateFlashcard(c.id);
                        toast.push("Duplicado");
                        await loadCards(deckId);
                      }}
                    >
                      <Copy size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        if (!confirm("Excluir este cartão?")) return;
                        await api.deleteFlashcard(c.id);
                        await loadCards(deckId);
                      }}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Modal open={cardModal} onClose={() => setCardModal(false)} title={editing ? "Editar cartão" : "Novo cartão"}>
          <div className="space-y-3">
            <Field label="Frente">
              <Textarea
                className="min-h-[100px]"
                value={cardForm.frontMd}
                onChange={(e) => setCardForm({ ...cardForm, frontMd: e.target.value })}
              />
            </Field>
            <Field label="Verso">
              <Textarea
                className="min-h-[100px]"
                value={cardForm.backMd}
                onChange={(e) => setCardForm({ ...cardForm, backMd: e.target.value })}
              />
            </Field>
            <Field label="Explicação complementar (opcional)">
              <Textarea
                value={cardForm.extraMd ?? ""}
                onChange={(e) => setCardForm({ ...cardForm, extraMd: e.target.value })}
              />
            </Field>
            <Field label="Tags">
              <Input
                value={cardForm.tags ?? ""}
                onChange={(e) => setCardForm({ ...cardForm, tags: e.target.value })}
                placeholder="cálculo, derivadas"
              />
            </Field>
            <Button variant="primary" onClick={() => void saveCard()}>
              Salvar
            </Button>
          </div>
        </Modal>

        <Modal open={importModal} onClose={() => setImportModal(false)} title="Importar cartões">
          <div className="space-y-3">
            <p className="text-xs text-[var(--color-text-muted)]">
              Cole a lista de cartões exportada ou o pacote gerado pela Central de IA
              com flashcards.
            </p>
            <Textarea
              className="min-h-[180px] font-mono text-xs"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <Button variant="primary" onClick={() => void doImport()}>
              Importar
            </Button>
          </div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
            Flashcards <HelpTip tutorialId="flashcards" />
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Aprendizado ativo com repetição espaçada, integrado às suas disciplinas.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => void startReview()}>
            Revisar vencidos
          </Button>
          <Button
            onClick={() => {
              setDeckForm({ name: "", description: "" });
              setDeckModal(true);
            }}
          >
            <Plus size={14} /> Novo baralho
          </Button>
        </div>
      </div>

      {!decks.length ? (
        <EmptyState
          icon={<BookCopy size={20} />}
          title="Crie seu primeiro baralho"
          description="Organize cartões por disciplina ou conteúdo e revise com intervalos inteligentes."
          actionLabel="Criar baralho"
          onAction={() => setDeckModal(true)}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {decks.map((d) => (
            <button
              key={d.id}
              onClick={() => void openDeck(d.id)}
              className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 text-left transition hover:border-[var(--color-accent)] animate-fade-up"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{d.name}</div>
                {(d.dueCount ?? 0) > 0 && <Badge tone="accent">{d.dueCount} devido(s)</Badge>}
              </div>
              {d.description && (
                <p className="mt-1 line-clamp-2 text-xs text-[var(--color-text-muted)]">
                  {d.description}
                </p>
              )}
              <div className="mt-3 text-xs text-[var(--color-text-faint)]">
                {d.cardCount ?? 0} cartões
              </div>
              <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" onClick={() => void startReview(d.id)}>
                  Revisar
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    if (!confirm("Excluir baralho e todos os cartões?")) return;
                    await api.deleteFlashcardDeck(d.id);
                    await loadDecks();
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal open={deckModal} onClose={() => setDeckModal(false)} title="Novo baralho">
        <div className="space-y-3">
          <Field label="Nome">
            <Input
              value={deckForm.name}
              onChange={(e) => setDeckForm({ ...deckForm, name: e.target.value })}
            />
          </Field>
          <Field label="Descrição">
            <Textarea
              value={deckForm.description}
              onChange={(e) => setDeckForm({ ...deckForm, description: e.target.value })}
            />
          </Field>
          <Field label="Associar disciplina (opcional)">
            <Select
              value=""
              onChange={() => {}}
              disabled
            >
              <option value="">Sem associação (edite depois via conteúdo)</option>
            </Select>
          </Field>
          <Button
            variant="primary"
            onClick={async () => {
              if (!deckForm.name.trim()) {
                toast.push("Informe um nome", "error");
                return;
              }
              const deck = await api.createFlashcardDeck(deckForm);
              setDeckModal(false);
              toast.push("Baralho criado");
              await loadDecks();
              await openDeck(deck.id);
            }}
          >
            Criar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
