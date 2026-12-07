import { useCallback, useEffect, useState } from "react";
import { Copy, Download, FolderOpen, Link2, Paperclip, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { devApi, type Bug, type BugDetail, type BugInput, type BuildInfo, type LogEntry } from "../devApi";
import { CATEGORY_LABEL, SEVERITY_LABEL, STATUS_LABEL, bugToMarkdown } from "../bugReport";
import { DevCard, Pill, errorText, fmtBytes, fmtWhen, levelTone, saveTextWithDialog, type Tone } from "../ui";

const SEVERITY_TONE: Record<string, Tone> = { critica: "bad", alta: "warn", media: "info", baixa: "muted" };
const STATUS_TONE: Record<string, Tone> = { aberto: "bad", investigando: "warn", corrigido: "info", validado: "ok", descartado: "muted" };

function emptyInput(build: BuildInfo | null): BugInput {
  const version = build ? `${build.version} · build ${build.buildNumber ?? "?"}${build.commit ? ` · ${build.commit}` : ""}` : "";
  return {
    title: "",
    description: "",
    category: "outro",
    severity: "media",
    status: "aberto",
    affectedVersion: version,
    steps: "",
    expected: "",
    observed: "",
  };
}

export function BugTrackerPage() {
  const toast = useToast();
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [filter, setFilter] = useState("abertos");
  const [selected, setSelected] = useState<BugDetail | null>(null);
  const [form, setForm] = useState<BugInput | null>(null);
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [recentLogs, setRecentLogs] = useState<LogEntry[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    try {
      setBugs(await devApi.bugList());
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
    devApi.channelInfo().then(setBuild).catch(() => undefined);
  }, [load]);

  const open = async (id: string) => {
    try {
      setSelected(await devApi.bugGet(id));
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const save = async () => {
    if (!form) return;
    try {
      const saved = await devApi.bugSave(form);
      toast.push(form.id ? "Bug atualizado." : "Bug registrado.");
      setForm(null);
      await load();
      await open(saved.id);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const remove = async (b: Bug) => {
    if (!window.confirm(`Excluir o bug "${b.title}" e seus anexos?`)) return;
    try {
      await devApi.bugDelete(b.id);
      setSelected(null);
      await load();
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const attach = async () => {
    if (!selected) return;
    const { open: pick } = await import("@tauri-apps/plugin-dialog");
    const path = await pick({
      multiple: false,
      filters: [{ name: "Capturas, logs e documentos", extensions: ["png", "jpg", "jpeg", "gif", "webp", "txt", "log", "md", "json", "pdf"] }],
    });
    if (!path || Array.isArray(path)) return;
    try {
      await devApi.bugAttachFile(selected.bug.id, path);
      await open(selected.bug.id);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const openLinkLogs = async () => {
    try {
      const errors = await devApi.logsQuery({ level: "ERROR", limit: 40 });
      const warnings = await devApi.logsQuery({ level: "WARNING", limit: 20 });
      setRecentLogs([...errors, ...warnings].sort((a, b) => b.id - a.id));
      setPicked(new Set());
      setLinkOpen(true);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const linkLogs = async () => {
    if (!selected) return;
    try {
      const n = await devApi.bugLinkLogs(selected.bug.id, [...picked]);
      toast.push(`${n} log(s) associado(s).`);
      setLinkOpen(false);
      await open(selected.bug.id);
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const exportMd = async (mode: "file" | "copy") => {
    if (!selected) return;
    const md = bugToMarkdown(selected, build);
    try {
      if (mode === "copy") {
        await navigator.clipboard.writeText(md);
        toast.push("Relatório copiado. Cole na conversa com o Claude ou o Cursor.");
      } else {
        const slug = selected.bug.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
        const p = await saveTextWithDialog(`bug-${slug || selected.bug.id.slice(0, 8)}.md`, md, "md");
        if (p) toast.push("Relatório salvo.");
      }
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  const visible = bugs.filter((b) =>
    filter === "todos" ? true : filter === "abertos" ? b.status === "aberto" || b.status === "investigando" : b.status === filter,
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <DevCard
        title="Bugs registrados"
        actions={
          <>
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8 w-36 text-xs" aria-label="Filtro">
              <option value="abertos">Abertos</option>
              <option value="todos">Todos</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="primary" onClick={() => setForm(emptyInput(build))}>
              <Plus size={14} /> Novo bug
            </Button>
          </>
        }
      >
        {visible.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhum bug neste filtro.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border-subtle)]">
            {visible.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => void open(b.id)}
                  className="flex w-full flex-col gap-1 rounded-md px-2 py-2 text-left hover:bg-[var(--color-bg-soft)]"
                >
                  <div className="flex items-center gap-2">
                    <Pill tone={SEVERITY_TONE[b.severity]}>{SEVERITY_LABEL[b.severity]}</Pill>
                    <Pill tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Pill>
                    <span className="ml-auto text-[11px] text-[var(--color-text-faint)]">{fmtWhen(b.updatedAt)}</span>
                  </div>
                  <span className="text-sm font-medium">{b.title}</span>
                  <span className="text-xs text-[var(--color-text-muted)]">{CATEGORY_LABEL[b.category]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DevCard>

      <DevCard title={selected ? selected.bug.title : "Detalhes"}>
        {!selected ? (
          <p className="text-sm text-[var(--color-text-muted)]">Selecione um bug ou registre um novo.</p>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Pill tone={SEVERITY_TONE[selected.bug.severity]}>{SEVERITY_LABEL[selected.bug.severity]}</Pill>
              <Pill tone={STATUS_TONE[selected.bug.status]}>{STATUS_LABEL[selected.bug.status]}</Pill>
              <Pill>{CATEGORY_LABEL[selected.bug.category]}</Pill>
              <span className="text-xs text-[var(--color-text-muted)]">
                versão {selected.bug.affectedVersion || "não informada"} · identificado em {fmtWhen(selected.bug.identifiedAt)}
              </span>
            </div>
            {(
              [
                ["Descrição", selected.bug.description],
                ["Passos para reproduzir", selected.bug.steps],
                ["Esperado", selected.bug.expected],
                ["Observado", selected.bug.observed],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <div className="text-xs font-medium text-[var(--color-text-faint)]">{label}</div>
                <div className="whitespace-pre-wrap">{value || <span className="text-[var(--color-text-muted)]">—</span>}</div>
              </div>
            ))}
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[var(--color-text-faint)]">
                Anexos
                <Button size="sm" variant="ghost" onClick={() => void attach()}>
                  <Paperclip size={12} /> Anexar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const dir = await devApi.bugAttachmentsDir(selected.bug.id);
                    const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
                    await revealItemInDir(dir).catch(() => toast.push("Não foi possível abrir a pasta.", "error"));
                  }}
                >
                  <FolderOpen size={12} /> Pasta
                </Button>
              </div>
              {selected.attachments.length === 0 ? (
                <div className="text-xs text-[var(--color-text-muted)]">Nenhum anexo (capturas de tela, logs, PDF…).</div>
              ) : (
                <ul className="space-y-1">
                  {selected.attachments.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 text-xs">
                      <Paperclip size={12} /> {a.fileName} <span className="text-[var(--color-text-faint)]">{fmtBytes(a.size)}</span>
                      <button
                        type="button"
                        className="ml-auto text-[var(--color-text-faint)] hover:text-[var(--color-danger)]"
                        aria-label="Remover anexo"
                        onClick={async () => {
                          await devApi.bugAttachmentRemove(a.id);
                          await open(selected.bug.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[var(--color-text-faint)]">
                Logs associados
                <Button size="sm" variant="ghost" onClick={() => void openLinkLogs()}>
                  <Link2 size={12} /> Associar logs
                </Button>
              </div>
              {selected.logs.length === 0 ? (
                <div className="text-xs text-[var(--color-text-muted)]">Nenhum log associado.</div>
              ) : (
                <ul className="space-y-1 font-mono text-[11px]">
                  {selected.logs.map((l) => (
                    <li key={l.logId} className="flex gap-2 rounded bg-[var(--color-bg)] p-1.5">
                      <span className="flex-1 break-all">{l.snapshot}</span>
                      <button
                        type="button"
                        aria-label="Desassociar log"
                        className="text-[var(--color-text-faint)] hover:text-[var(--color-danger)]"
                        onClick={async () => {
                          await devApi.bugUnlinkLog(selected.bug.id, l.logId);
                          await open(selected.bug.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] pt-3">
              <Button size="sm" onClick={() => setForm({ ...selected.bug })}>
                <Pencil size={14} /> Editar
              </Button>
              <Button size="sm" onClick={() => void exportMd("copy")}>
                <Copy size={14} /> Copiar relatório
              </Button>
              <Button size="sm" onClick={() => void exportMd("file")}>
                <Download size={14} /> Exportar Markdown
              </Button>
              <Button size="sm" variant="danger" className="ml-auto" onClick={() => void remove(selected.bug)}>
                <Trash2 size={14} /> Excluir
              </Button>
            </div>
          </div>
        )}
      </DevCard>

      <Modal open={form !== null} title={form?.id ? "Editar bug" : "Novo bug"} onClose={() => setForm(null)} wide>
        {form && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Título" className="sm:col-span-2">
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
            </Field>
            <Field label="Categoria">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as BugInput["category"] })}>
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Gravidade">
              <Select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as BugInput["severity"] })}>
                {Object.entries(SEVERITY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BugInput["status"] })}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Versão afetada">
              <Input value={form.affectedVersion ?? ""} onChange={(e) => setForm({ ...form, affectedVersion: e.target.value })} />
            </Field>
            <Field label="Descrição" className="sm:col-span-2">
              <Textarea rows={3} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Passos para reproduzir" className="sm:col-span-2">
              <Textarea rows={3} value={form.steps ?? ""} onChange={(e) => setForm({ ...form, steps: e.target.value })} placeholder={"1. …\n2. …"} />
            </Field>
            <Field label="Comportamento esperado">
              <Textarea rows={3} value={form.expected ?? ""} onChange={(e) => setForm({ ...form, expected: e.target.value })} />
            </Field>
            <Field label="Comportamento observado">
              <Textarea rows={3} value={form.observed ?? ""} onChange={(e) => setForm({ ...form, observed: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button variant="ghost" onClick={() => setForm(null)}>
                Cancelar
              </Button>
              <Button variant="primary" disabled={!form.title.trim()} onClick={() => void save()}>
                Salvar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={linkOpen} title="Associar logs recentes (erros e avisos)" onClose={() => setLinkOpen(false)} wide>
        {recentLogs.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">Nenhum erro ou aviso registrado.</p>
        ) : (
          <ul className="max-h-[50vh] space-y-1 overflow-auto font-mono text-[11px]">
            {recentLogs.map((l) => (
              <li key={l.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded p-1 hover:bg-[var(--color-bg-soft)]">
                  <input
                    type="checkbox"
                    checked={picked.has(l.id)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(l.id);
                      else next.delete(l.id);
                      setPicked(next);
                    }}
                  />
                  <Pill tone={levelTone(l.level)}>{l.level}</Pill>
                  <span className="text-[var(--color-text-faint)]">{fmtWhen(l.ts)}</span>
                  <span className="flex-1 break-all">
                    {l.category} · {l.source} — {l.message}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLinkOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={picked.size === 0} onClick={() => void linkLogs()}>
            Associar {picked.size || ""}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
