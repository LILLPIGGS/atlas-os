import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Copy,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Bot,
} from "lucide-react";
import { api } from "@/services/api";
import { runAssistantTurn } from "@/ai/orchestrator";
import type {
  AiContextScope,
  AiSource,
  AssistantId,
  ChatConversation,
  ChatMessage,
} from "@/ai/types";
import { Button } from "@/components/ui/Button";
import { Field, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { SafeMarkdown } from "@/components/SafeMarkdown";
import { errorMessage, isAbortError } from "@/lib/errors";
import type { Course, Subject, Unit } from "@/types/models";
import type { IatlasDraftState } from "@/domain/doubtActions";
import "katex/dist/katex.min.css";

const SOURCE_LABEL: Record<AiSource["type"], string> = {
  course: "Curso",
  subject: "Disciplina",
  unit: "Unidade",
  content: "Conteúdo",
  note: "Anotação",
  library: "PDF",
  setting: "Configuração",
  help: "Ajuda",
  system: "Atlas",
};

function parseSources(raw?: string | null): AiSource[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as AiSource[];
    return Array.isArray(parsed) ? parsed.filter((source) =>
      source != null &&
      typeof source.id === "string" &&
      typeof source.title === "string" &&
      (source.excerpt == null || typeof source.excerpt === "string") &&
      (source.href == null || typeof source.href === "string"),
    ) : [];
  } catch {
    return [];
  }
}

/** Caminho legível de uma fonte: "Química › Ligações químicas › Eletronegatividade". */
function sourcePath(s: AiSource): string {
  return [s.subjectName, s.unitName, s.title].filter(Boolean).join(" › ");
}

const ASSISTANTS: {
  id: AssistantId;
  label: string;
  blurb: string;
  badge?: string;
}[] = [
  {
    id: "iatlas",
    label: "IATLAS",
    blurb: "Conhecimento fechado — só o seu acervo acadêmico.",
    badge: "Alpha",
  },
  {
    id: "openai",
    label: "GPT",
    blurb: "OpenAI — conversas gerais (API oficial).",
  },
  {
    id: "anthropic",
    label: "Claude",
    blurb: "Anthropic — conversas gerais (API oficial).",
  },
];

const SUGGESTIONS = [
  "Olá",
  "Quais disciplinas estou estudando?",
  "O que você consegue fazer?",
  "O que mudou nesta atualização?",
  "Como testar a leitura de PDFs?",
];

export function ChatPanel({ initialDraft = null }: { initialDraft?: IatlasDraftState | null } = {}) {
  const toast = useToast();
  /**
   * "Perguntar ao IATLAS" a partir de uma dúvida (0.5.2.6): abre uma conversa nova com a mensagem
   * pronta no campo, editável, com o escopo acadêmico aplicado. Nunca envia sozinho.
   */
  const draftRef = useRef<IatlasDraftState | null>(initialDraft);
  const [draftOrigin, setDraftOrigin] = useState(initialDraft?.iatlasOrigin ?? null);
  const [assistant, setAssistant] = useState<AssistantId>("iatlas");
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(initialDraft?.iatlasDraft ?? "");
  const drafts = useRef<Partial<Record<AssistantId, string>>>({});
  const historyRequest = useRef(0);
  const assistantRevision = useRef(0);
  const [switchingAssistant, setSwitchingAssistant] = useState(false);
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  /** ATL-023: conversa recém-criada pelo envio — seu histórico (vazio) não deve sobrescrever a pergunta otimista. */
  const createdBySendRef = useRef<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [scope, setScope] = useState<AiContextScope>(initialDraft?.iatlasScope ?? { mode: "all" });

  const reloadConversations = async (revision = assistantRevision.current) => {
    const rows = (await api.listAiConversations(assistant)) as ChatConversation[];
    if (revision === assistantRevision.current) setConversations(rows);
    return rows;
  };

  useEffect(() => {
    void api.listCourses().then(setCourses);
    void api.listSubjects().then(setSubjects);
  }, []);

  useEffect(() => {
    if (!scope.subjectId) {
      setUnits([]);
      return;
    }
    void api.listUnits(scope.subjectId).then(setUnits);
  }, [scope.subjectId]);

  useEffect(() => {
    let stale = false;
    void (async () => {
      const rows = (await api.listAiConversations(assistant)) as ChatConversation[];
      if (stale) return;
      setConversations(rows);
      if (draftRef.current) {
        // Rascunho vindo de uma dúvida: começa uma conversa nova (criada só ao enviar).
        draftRef.current = null;
        setActiveId(null);
        setMessages([]);
        window.setTimeout(() => {
          const box = document.getElementById("atlas-chat-composer") as HTMLTextAreaElement | null;
          box?.focus();
          box?.setSelectionRange(box.value.length, box.value.length);
        }, 0);
      } else if (rows[0]) {
        setActiveId(rows[0].id);
      } else {
        setActiveId(null);
        setMessages([]);
      }
    })()
      .catch((error) => {
        if (!stale) toast.push(errorMessage(error, "Não foi possível carregar as conversas."), "error");
      })
      .finally(() => {
        if (!stale) setSwitchingAssistant(false);
      });
    return () => { stale = true; };
  }, [assistant, toast]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    if (createdBySendRef.current === activeId) {
      createdBySendRef.current = null;
      return;
    }
    let stale = false;
    void api
      .listAiMessages(activeId)
      .then((rows) => {
        if (!stale) setMessages(rows as ChatMessage[]);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const subjectsFiltered = useMemo(() => {
    if (!scope.courseId) return subjects;
    return subjects.filter((s) => s.courseId === scope.courseId);
  }, [subjects, scope.courseId]);

  const ensureConversation = async () => {
    if (activeId) return activeId;
    const created = (await api.createAiConversation({
      assistant,
      title: "Nova conversa",
      contextJson: JSON.stringify(scope),
    })) as ChatConversation;
    await reloadConversations();
    createdBySendRef.current = created.id;
    setActiveId(created.id);
    return created.id;
  };

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || switchingAssistant || abortRef.current) return;
    const request = ++historyRequest.current;
    setInput("");
    setBusy(true);
    setStreaming("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let assembled = "";
    let convId: string | null = activeId;
    let userSaved = false;
    // ATL-005: TODO o turno fica dentro do try — qualquer falha (criar conversa, gravar
    // mensagem, provedor, log) sempre libera o estado "busy" no finally.
    try {
      convId = await ensureConversation();
      const savedUser = (await api.appendAiMessage({
        conversationId: convId,
        role: "user",
        content,
      })) as Partial<ChatMessage> | undefined;
      userSaved = true;
      // ATL-023: a pergunta aparece na hora, não só quando a resposta termina.
      const pendingConv = convId;
      setMessages((prev) => [
        ...prev.filter((message) => message.conversationId === pendingConv),
        {
          id: savedUser?.id ?? `pendente-${Date.now()}`,
          conversationId: pendingConv,
          role: "user",
          content,
          createdAt: savedUser?.createdAt ?? new Date().toISOString(),
        },
      ]);
      const history = messages
        .filter((m) => m.conversationId === pendingConv && (m.role === "user" || m.role === "assistant"))
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

      const result = await runAssistantTurn({
        assistant,
        userMessage: content,
        history,
        scope,
        handlers: {
          signal: ctrl.signal,
          onToken: (t) => {
            assembled += t;
            setStreaming(assembled);
          },
        },
      });
      const finalText = result.content || assembled;
      await api.appendAiMessage({
        conversationId: convId,
        role: "assistant",
        content: finalText,
        sourcesJson: JSON.stringify(result.sources),
        model: result.model,
      });
      if (messages.length === 0) {
        const current = conversations.find((c) => c.id === convId);
        if (!current?.titleLocked) {
          await api.updateAiConversation(convId, {
            title: content.slice(0, 48) || "Conversa",
            contextJson: JSON.stringify(scope),
          });
          await reloadConversations();
        }
      }
      const msgs = (await api.listAiMessages(convId)) as ChatMessage[];
      setMessages(msgs);
    } catch (e) {
      const msg = errorMessage(e, "Não foi possível concluir a resposta.");
      if (isAbortError(e)) {
        toast.push("Resposta interrompida");
      } else {
        toast.push(userSaved ? msg : `Não foi possível enviar a mensagem: ${msg}`, "error");
        // ATL-003: registrar o erro nunca pode gerar outra falha.
        api.logAiError(assistant, msg).catch(() => undefined);
      }
      // A mensagem não foi gravada: devolve o texto para o usuário tentar de novo.
      if (!userSaved) setInput(content);
      // Recarrega o histórico persistido para a tela refletir o estado real da conversa.
      if (convId) {
        void api.listAiMessages(convId).then((rows) => {
          if (historyRequest.current === request) setMessages(rows as ChatMessage[]);
        }).catch(() => undefined);
      }
    } finally {
      setStreaming("");
      setBusy(false);
      abortRef.current = null;
    }
  };

  const selectAssistant = (next: AssistantId) => {
    if (assistant === next || abortRef.current) return;
    assistantRevision.current++;
    historyRequest.current++;
    drafts.current[assistant] = input;
    setInput(drafts.current[next] ?? "");
    setSwitchingAssistant(true);
    setConversations([]);
    setActiveId(null);
    setMessages([]);
    setRenamingId(null);
    setAssistant(next);
  };

  const selectConversation = (id: string | null) => {
    if (id === activeId) return;
    historyRequest.current++;
    setMessages([]);
    setActiveId(id);
  };

  const activeSources: AiSource[] = useMemo(() => {
    const last = [...messages].reverse().find((m) => m.role === "assistant" && m.sourcesJson);
    return parseSources(last?.sourcesJson);
  }, [messages]);

  return (
    <div className="grid gap-3 lg:grid-cols-[220px_1fr_220px]">
      <aside className="space-y-2">
        <div className="space-y-1">
          {ASSISTANTS.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={busy}
              onClick={() => selectAssistant(a.id)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                assistant === a.id
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                  : "border-[var(--color-border-subtle)] hover:bg-[var(--color-bg-soft)]"
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {a.id === "iatlas" ? <Sparkles size={14} /> : <Bot size={14} />}
                {a.label}
                {a.badge && (
                  <span className="rounded bg-[var(--color-bg-soft)] px-1.5 text-[10px]">
                    {a.badge}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">{a.blurb}</div>
            </button>
          ))}
        </div>
        <Button
          className="w-full"
          size="sm"
          disabled={busy || switchingAssistant}
          onClick={async () => {
            const revision = assistantRevision.current;
            try {
              const c = (await api.createAiConversation({
                assistant,
                title: "Nova conversa",
                contextJson: JSON.stringify(scope),
              })) as ChatConversation;
              if (revision !== assistantRevision.current) return;
              await reloadConversations(revision);
              if (revision === assistantRevision.current) selectConversation(c.id);
            } catch (error) {
              if (revision === assistantRevision.current) {
                toast.push(errorMessage(error, "Não foi possível criar a conversa."), "error");
              }
            }
          }}
        >
          <Plus size={14} /> Nova conversa
        </Button>
        <ul className="max-h-[360px] space-y-1 overflow-auto text-sm">
          {conversations.map((c) => (
            <li key={c.id} className="flex gap-1">
              {renamingId === c.id ? (
                <input
                  ref={renameInputRef}
                  className="min-w-0 flex-1 rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm outline-none focus:border-[var(--color-accent)]"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const title = renameDraft.trim() || "Conversa";
                      const revision = assistantRevision.current;
                      try {
                        await api.updateAiConversation(c.id, { title, titleLocked: true });
                        if (revision !== assistantRevision.current) return;
                        setRenamingId(null);
                        await reloadConversations(revision);
                      } catch (error) {
                        if (revision === assistantRevision.current) {
                          toast.push(errorMessage(error, "Não foi possível renomear a conversa."), "error");
                        }
                      }
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setRenamingId(null);
                    }
                  }}
                  autoFocus
                />
              ) : (
                <button
                  type="button"
                  className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left ${
                    activeId === c.id
                      ? "bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                      : "hover:bg-[var(--color-bg-soft)]"
                  }`}
                  disabled={busy}
                  onClick={() => selectConversation(c.id)}
                  title={c.titleLocked ? `${c.title} (personalizado)` : c.title}
                >
                  {c.title}
                </button>
              )}
              <button
                type="button"
                className="rounded p-1 text-[var(--color-text-muted)] hover:text-[var(--color-accent)]"
                title="Renomear"
                onClick={() => {
                  setRenamingId(c.id);
                  setRenameDraft(c.title);
                  setTimeout(() => renameInputRef.current?.focus(), 0);
                }}
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className="rounded p-1 text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
                disabled={busy}
                onClick={async () => {
                  const revision = assistantRevision.current;
                  try {
                    await api.deleteAiConversation(c.id);
                    if (revision !== assistantRevision.current) return;
                    const rows = await reloadConversations(revision);
                    if (revision === assistantRevision.current) selectConversation(rows[0]?.id ?? null);
                  } catch (error) {
                    if (revision === assistantRevision.current) {
                      toast.push(errorMessage(error, "Não foi possível remover a conversa."), "error");
                    }
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-[520px] flex-col rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]">
        <div className="border-b border-[var(--color-border-subtle)] px-4 py-2 text-sm">
          <span className="font-medium">
            {ASSISTANTS.find((a) => a.id === assistant)?.label}
          </span>
          <span className="text-[var(--color-text-muted)]">
            {" "}
            ·{" "}
            {assistant === "iatlas"
              ? "conhecimento fechado"
              : "provedor externo (sem acervo automático)"}
          </span>
        </div>

        {assistant === "iatlas" && messages.length === 0 && !streaming && (
          <div className="space-y-3 p-4">
            <p className="text-sm text-[var(--color-text-muted)]">
              IATLAS Alpha consulta apenas o que está no Atlas. Experimente:
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} size="sm" onClick={() => void send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 space-y-3 overflow-auto p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-3 py-2 text-sm ${
                m.role === "user"
                  ? "ml-8 bg-[var(--color-accent-soft)]"
                  : "mr-4 bg-[var(--color-bg-soft)]"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wide text-[var(--color-text-faint)]">
                <span>{m.role === "user" ? "Você" : assistant.toUpperCase()}</span>
                {m.role === "assistant" && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 normal-case"
                    onClick={() => {
                      void navigator.clipboard.writeText(m.content);
                      toast.push("Copiado");
                    }}
                  >
                    <Copy size={12} /> Copiar
                  </button>
                )}
              </div>
              <SafeMarkdown content={m.content} />
              {m.role === "assistant" &&
                (() => {
                  const msgSources = parseSources(m.sourcesJson).filter(
                    (s) => s.type === "content" || s.type === "library" || s.type === "note",
                  );
                  if (!msgSources.length) return null;
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--color-border-subtle)] pt-1.5 text-[11px] text-[var(--color-text-faint)]">
                      <span>Fontes:</span>
                      {msgSources.slice(0, 4).map((s) =>
                        s.href ? (
                          <Link
                            key={`${s.type}-${s.id}`}
                            to={s.href.replace(/^#\/?/, "/")}
                            className="hover:text-[var(--color-accent)] hover:underline"
                          >
                            {sourcePath(s)}
                          </Link>
                        ) : (
                          <span key={`${s.type}-${s.id}`}>{sourcePath(s)}</span>
                        ),
                      )}
                      {msgSources.length > 4 && <span>+{msgSources.length - 4}</span>}
                    </div>
                  );
                })()}
              {m.model && (
                <div className="mt-1 text-[10px] text-[var(--color-text-faint)]">
                  modelo: {m.model}
                </div>
              )}
            </div>
          ))}
          {busy && !streaming && (
            <div
              className="mr-4 flex items-center gap-2 rounded-lg bg-[var(--color-bg-soft)] px-3 py-2 text-xs text-[var(--color-text-muted)]"
              role="status"
            >
              <Loader2 className="animate-spin" size={14} />
              {assistant === "iatlas" ? "Consultando seus materiais…" : "Aguardando resposta…"}
            </div>
          )}
          {streaming && (
            <div className="mr-4 rounded-lg bg-[var(--color-bg-soft)] px-3 py-2 text-sm">
              <Loader2 className="mb-1 inline animate-spin" size={14} />{" "}
              <SafeMarkdown content={streaming} streaming />
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-[var(--color-border-subtle)] p-3">
          {draftOrigin && assistant === "iatlas" && (
            <div
              role="status"
              className="mb-2 flex items-center justify-between gap-2 rounded-md bg-[var(--color-bg-soft)] px-2 py-1 text-xs text-[var(--color-text-muted)]"
            >
              <span>
                Dúvida de “{draftOrigin.contentTitle ?? "anotação"}”. Revise a mensagem e envie quando
                quiser.
              </span>
              <button
                type="button"
                className="shrink-0 underline"
                onClick={() => setDraftOrigin(null)}
              >
                Ocultar
              </button>
            </div>
          )}
          <Textarea
            id="atlas-chat-composer"
            rows={3}
            value={input}
            disabled={busy}
            placeholder={
              assistant === "iatlas"
                ? "Pergunte sobre seus materiais…"
                : "Mensagem para o assistente externo…"
            }
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <div className="mt-2 flex gap-2">
            <Button variant="primary" disabled={busy || switchingAssistant || !input.trim()} onClick={() => void send()}>
              Enviar
            </Button>
            {busy && (
              <Button
                variant="danger"
                onClick={() => {
                  abortRef.current?.abort();
                }}
              >
                <Square size={14} /> Interromper
              </Button>
            )}
            {messages.length > 0 && !busy && (
              <Button
                size="sm"
                onClick={() => {
                  const lastUser = [...messages].reverse().find((m) => m.role === "user");
                  if (lastUser) void send(lastUser.content);
                }}
              >
                Regenerar
              </Button>
            )}
          </div>
        </div>
      </section>

      <aside className="space-y-3 text-sm">
        {assistant === "iatlas" && (
          <div className="space-y-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
            <div className="font-semibold">Contexto IATLAS</div>
            <Field label="Curso">
              <Select
                value={scope.courseId ?? ""}
                onChange={(e) =>
                  setScope({
                    mode: e.target.value ? "course" : "all",
                    courseId: e.target.value || null,
                    subjectId: null,
                    unitId: null,
                    contentId: null,
                  })
                }
              >
                <option value="">Todo o acervo autorizado</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Disciplina">
              <Select
                value={scope.subjectId ?? ""}
                onChange={(e) =>
                  setScope({
                    ...scope,
                    mode: e.target.value ? "subject" : scope.courseId ? "course" : "all",
                    subjectId: e.target.value || null,
                    unitId: null,
                    contentId: null,
                  })
                }
              >
                <option value="">—</option>
                {subjectsFiltered.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Unidade">
              <Select
                value={scope.unitId ?? ""}
                disabled={!scope.subjectId}
                onChange={(e) =>
                  setScope({
                    ...scope,
                    mode: e.target.value ? "unit" : "subject",
                    unitId: e.target.value || null,
                    contentId: null,
                  })
                }
              >
                <option value="">—</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3">
          <div className="mb-2 font-semibold">Fontes consultadas</div>
          {!activeSources.length ? (
            <p className="text-xs text-[var(--color-text-muted)]">
              {assistant === "iatlas"
                ? "As referências verificáveis aparecem aqui."
                : "GPT/Claude não usam o acervo automaticamente."}
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {activeSources.map((s) => (
                <li key={`${s.type}-${s.id}`}>
                  <div className="font-medium">
                    <span className="text-[var(--color-text-faint)]">{SOURCE_LABEL[s.type] ?? "Fonte"} · </span>
                    {sourcePath(s)}
                  </div>
                  {s.excerpt && (
                    <div className="text-[var(--color-text-muted)]">{s.excerpt.slice(0, 120)}…</div>
                  )}
                  {s.href && (
                    <Link
                      className="text-[var(--color-accent)]"
                      to={s.href.replace(/^#\/?/, "/")}
                    >
                      Abrir material
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-[11px] text-[var(--color-text-faint)]">
          Configure chaves de API em Configurações → Preferências / diagnóstico. Sem chave, IATLAS
          local continua consultando o acervo; GPT/Claude pedem configuração.
        </p>
      </aside>
    </div>
  );
}
