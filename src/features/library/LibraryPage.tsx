import { useEffect, useMemo, useRef, useState } from "react";
import { DATA, useDataChanged } from "@/lib/dataEvents";
import { BookMarked, FileText, Link2, Sparkles, Trash2, Upload } from "lucide-react";
import { api } from "@/services/api";
import type { LibraryItem } from "@/services/db/browserV40";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { isTauri } from "@/lib/utils";
import type { Subject } from "@/types/models";
import { processDocumentForIatlas } from "@/ai/iatlas/documentEngine";
import { PdfViewer } from "./PdfViewer";
import { errorMessage } from "@/lib/errors";
import {
  loadLibraryBlob,
  looksLikeHttpUrl,
  looksLikeLocalPath,
  saveLibraryBlob,
} from "./libraryFiles";

type ViewerState = {
  item: LibraryItem;
  data?: ArrayBuffer | null;
  url?: string | null;
  localPath?: string | null;
};

export function LibraryPage() {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [opening, setOpening] = useState(false);
  const [docStatus, setDocStatus] = useState<
    Record<string, { status: string; progress: number; pagesIndexed: number }>
  >({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  /** OCR opt-in — padrão false (evita crash OOM em PDFs com imagens/fórmulas). */
  const [enableOcr, setEnableOcr] = useState(false);
  const [form, setForm] = useState({
    title: "",
    kind: "link",
    url: "",
    subjectId: "",
    category: "",
    notes: "",
  });

  const reload = async () => {
    setItems(await api.listLibrary());
    const courses = await api.listCourses();
    const subs: Subject[] = [];
    for (const c of courses) subs.push(...(await api.listSubjects(c.id)));
    setSubjects(subs);
    const st = await api.listDocumentStatus();
    const map: typeof docStatus = {};
    for (const row of st) {
      map[row.libraryItemId] = {
        status: row.status,
        progress: row.progress,
        pagesIndexed: row.pagesIndexed,
      };
    }
    setDocStatus(map);
  };

  // 0.6.0 (Mini Atlas): mudança feita na outra interface (ou em outra tela) atualiza esta.
  useDataChanged(DATA.library, () => {
    reload().catch(() => undefined);
  });

  useEffect(() => {
    reload().catch((e) =>
      toast.push(`Não foi possível carregar a biblioteca: ${errorMessage(e)}`, "error"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (kind && it.kind !== kind) return false;
      if (q && !it.title.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [items, q, kind]);

  const importPdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.push("Selecione um arquivo .pdf", "error");
      return;
    }
    const title = form.title.trim() || file.name.replace(/\.pdf$/i, "");
    if (isTauri()) {
      toast.push("No desktop, use o botão Importar PDF (copia para a pasta do Atlas).", "error");
      return;
    }
    const created = (await api.createLibraryItem({
      title,
      kind: "pdf",
      path: `idb://${crypto.randomUUID()}`,
      url: null,
      subjectId: form.subjectId || null,
      category: form.category || null,
      notes: form.notes || null,
    })) as LibraryItem;
    // path placeholder rewritten with real id
    await api.updateLibraryItem(created.id, { path: `idb://${created.id}` });
    await saveLibraryBlob(created.id, file);
    toast.push("PDF importado (armazenado no navegador)");
    setForm({ title: "", kind: "link", url: "", subjectId: "", category: "", notes: "" });
    await reload();
  };

  const importPdfDesktop = async () => {
    if (!isTauri()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        multiple: false,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (!selected || Array.isArray(selected)) return;
      const item = await api.importLibraryPdf({
        sourcePath: selected,
        title: form.title.trim() || undefined,
        subjectId: form.subjectId || undefined,
        category: form.category || undefined,
        notes: form.notes || undefined,
      });
      toast.push("PDF copiado para o armazenamento do Atlas");
      setForm({ title: "", kind: "link", url: "", subjectId: "", category: "", notes: "" });
      await reload();
      void openItem(item as LibraryItem);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const openItem = async (it: LibraryItem) => {
    setOpening(true);
    try {
      await api.updateLibraryItem(it.id, { lastOpenedAt: new Date().toISOString() });
      const path = (it.path || "").trim();
      const url = (it.url || "").trim();

      if (path.startsWith("idb://") || (!isTauri() && it.kind === "pdf")) {
        const blob = await loadLibraryBlob(it.id);
        if (!blob) {
          throw new Error(
            "PDF local não encontrado no armazenamento do navegador. Importe o arquivo novamente.",
          );
        }
        const data = await blob.arrayBuffer();
        setViewer({ item: it, data, url: null });
        return;
      }

      // Desktop: NUNCA carregar PDF inteiro via IPC (number[]) — usa asset:// + iframe
      if (isTauri() && path && !looksLikeHttpUrl(path)) {
        const { convertFileSrc } = await import("@tauri-apps/api/core");
        const assetUrl = convertFileSrc(path);
        setViewer({ item: it, data: null, url: assetUrl, localPath: path });
        return;
      }

      if (url && looksLikeHttpUrl(url)) {
        setViewer({ item: it, data: null, url, localPath: null });
        return;
      }

      if (path && looksLikeHttpUrl(path)) {
        setViewer({ item: it, data: null, url: path, localPath: null });
        return;
      }

      if (path && looksLikeLocalPath(path)) {
        if (isTauri()) {
          const { convertFileSrc } = await import("@tauri-apps/api/core");
          setViewer({
            item: it,
            data: null,
            url: convertFileSrc(path),
            localPath: path,
          });
          return;
        }
        throw new Error(
          "Caminhos locais (ex.: C:\\…) não abrem no navegador. No app desktop use Importar PDF, que copia o arquivo para a pasta do Atlas.",
        );
      }

      throw new Error(
        "Sem URL https nem arquivo importado. Use Importar PDF ou cole um link https://…",
      );
    } catch (err) {
      toast.push(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <BackButton fallbackTo="/" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <BookMarked size={22} /> Biblioteca acadêmica
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Importe PDFs para a pasta do Atlas (persistem após reiniciar). Links https continuam
          funcionando quando o site permite.
        </p>
      </div>

      <section className="grid gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 md:grid-cols-2">
        <Field label="Título (opcional no importar)">
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Apostila de Cálculo…"
          />
        </Field>
        <Field label="Tipo (links / outros)">
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="link">Link</option>
            <option value="slides">Slides</option>
            <option value="image">Imagem</option>
            <option value="other">Outro</option>
            <option value="pdf">PDF (só URL https)</option>
          </Select>
        </Field>
        <Field label="URL https (opcional)" className="md:col-span-2">
          <Input
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://… — caminhos C:\\… não funcionam no visualizador; use Importar PDF"
          />
        </Field>
        <Field label="Disciplina">
          <Select
            value={form.subjectId}
            onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
          >
            <option value="">—</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Categoria">
          <Input
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
        </Field>
        <Field label="Notas" className="md:col-span-2">
          <Textarea
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button variant="primary" onClick={() => void importPdfDesktop()}>
            <Upload size={14} /> Importar PDF
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importPdfFile(f);
              e.target.value = "";
            }}
          />
          <Button
            onClick={async () => {
              const raw = form.url.trim();
              if (!form.title.trim() && !raw) {
                toast.push("Informe título ou URL", "error");
                return;
              }
              if (raw && !looksLikeHttpUrl(raw)) {
                toast.push(
                  "Para arquivo local use Importar PDF. URLs precisam começar com https://",
                  "error",
                );
                return;
              }
              try {
                await api.createLibraryItem({
                  title: form.title.trim() || raw || "Material",
                  kind: form.kind === "pdf" ? "pdf" : form.kind,
                  url: raw || null,
                  path: null,
                  subjectId: form.subjectId || null,
                  category: form.category || null,
                  notes: form.notes || null,
                });
              } catch (e) {
                toast.push(`Não foi possível adicionar o material: ${errorMessage(e)}`, "error");
                return;
              }
              setForm({ title: "", kind: "link", url: "", subjectId: "", category: "", notes: "" });
              toast.push("Material adicionado");
              await reload().catch((e) => toast.push(errorMessage(e), "error"));
            }}
          >
            Adicionar link / URL
          </Button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Pesquisar…"
        />
        <Select value={kind} onChange={(e) => setKind(e.target.value)} className="max-w-[160px]">
          <option value="">Todos os tipos</option>
          <option value="pdf">PDF</option>
          <option value="link">Link</option>
          <option value="slides">Slides</option>
          <option value="image">Imagem</option>
          <option value="other">Outro</option>
        </Select>
        <label className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
          <input
            type="checkbox"
            checked={enableOcr}
            onChange={(e) => setEnableOcr(e.target.checked)}
            disabled
          />
          OCR temporariamente desativado (0.5.2.2 — estabilidade)
        </label>
      </div>

      {opening && (
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-soft)] px-3 py-2 text-sm text-[var(--color-text-muted)]">
          Abrindo material…
        </div>
      )}

      <ul className="space-y-2">
        {filtered.map((it) => (
          <li
            key={it.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-medium">
                {it.kind === "link" ? <Link2 size={16} /> : <FileText size={16} />}
                <span className="truncate">{it.title}</span>
              </div>
              <div className="text-xs text-[var(--color-text-muted)]">
                {it.kind}
                {it.category ? ` · ${it.category}` : ""}
                {it.subjectId
                  ? ` · ${subjects.find((s) => s.id === it.subjectId)?.name ?? ""}`
                  : ""}
                {it.path ? " · arquivo local" : it.url ? " · URL" : ""}
                {docStatus[it.id]
                  ? ` · IATLAS: ${docStatus[it.id].status}${
                      docStatus[it.id].pagesIndexed
                        ? ` (${docStatus[it.id].pagesIndexed} pág.)`
                        : ""
                    }`
                  : ""}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void openItem(it)}>
                Abrir
              </Button>
              {it.path && (it.kind === "pdf" || it.path.toLowerCase().endsWith(".pdf")) && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={processingId === it.id}
                  onClick={async () => {
                    setProcessingId(it.id);
                    try {
                      const result = await processDocumentForIatlas(it.id, {
                        enableOcr,
                        onProgress: (p) => {
                          setDocStatus((prev) => ({
                            ...prev,
                            [it.id]: {
                              status: p.status,
                              progress: p.progress,
                              pagesIndexed: p.pagesDone,
                            },
                          }));
                        },
                      });
                      toast.push(
                        result.message || `Processamento: ${result.status}`,
                        result.status === "failed" ? "error" : undefined,
                      );
                      await reload();
                    } catch (e) {
                      toast.push(
                        `${errorMessage(e, "Falha no processamento.")} (o arquivo original foi preservado)`,
                        "error",
                      );
                      await reload().catch(() => undefined);
                    } finally {
                      setProcessingId(null);
                    }
                  }}
                >
                  <Sparkles size={14} />
                  {processingId === it.id ? "Processando…" : "Processar IATLAS"}
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  if (!confirm("Mover este material para a Lixeira? Você poderá restaurá-lo depois.")) return;
                  // ATL-006: remoção reversível (Lixeira). O índice IATLAS e o arquivo são
                  // preservados para permitir restaurar; a busca ignora itens na Lixeira.
                  try {
                    await api.deleteLibraryItem(it.id);
                  } catch (e) {
                    toast.push(`Não foi possível remover o material: ${errorMessage(e)}`, "error");
                    return;
                  }
                  if (viewer?.item.id === it.id) setViewer(null);
                  toast.push("Material movido para a Lixeira");
                  await reload().catch((e) => toast.push(errorMessage(e), "error"));
                }}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="rounded-xl border border-dashed border-[var(--color-border)] p-6 text-center text-sm text-[var(--color-text-muted)]">
            Nenhum material. Importe um PDF ou adicione um link https.
          </li>
        )}
      </ul>

      {viewer && (
        <PdfViewer
          title={viewer.item.title}
          data={viewer.data}
          url={viewer.url}
          localPath={viewer.localPath}
          initialPage={viewer.item.lastPage ?? 1}
          onBack={() => setViewer(null)}
          onPageChange={(page) => {
            void api.updateLibraryItem(viewer.item.id, { lastPage: page });
          }}
          onError={(message) => toast.push(message, "error")}
        />
      )}
    </div>
  );
}
