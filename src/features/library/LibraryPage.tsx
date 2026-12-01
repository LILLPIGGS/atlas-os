import { useEffect, useMemo, useState } from "react";
import { BookMarked, FileText, Link2, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { LibraryItem } from "@/services/db/browserV40";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { Subject } from "@/types/models";

export function LibraryPage() {
  const toast = useToast();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [viewer, setViewer] = useState<LibraryItem | null>(null);
  const [form, setForm] = useState({
    title: "",
    kind: "pdf",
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
  };

  useEffect(() => {
    void reload();
  }, []);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (kind && it.kind !== kind) return false;
      if (q && !it.title.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [items, q, kind]);

  return (
    <div className="space-y-4">
      <div>
        <BackButton fallbackTo="/" />
        <h1 className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold">
          <BookMarked size={22} /> Biblioteca acadêmica
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Organize PDFs, links e materiais. Anotações ficam separadas do arquivo original.
        </p>
      </div>

      <section className="grid gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 md:grid-cols-2">
        <Field label="Título">
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Apostila de Cálculo…"
          />
        </Field>
        <Field label="Tipo">
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="pdf">PDF</option>
            <option value="link">Link</option>
            <option value="slides">Slides</option>
            <option value="image">Imagem</option>
            <option value="other">Outro</option>
          </Select>
        </Field>
        <Field label="URL ou caminho local" className="md:col-span-2">
          <Input
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://… ou caminho do arquivo"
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
        <div className="md:col-span-2">
          <Button
            variant="primary"
            onClick={async () => {
              if (!form.title.trim()) {
                toast.push("Informe um título", "error");
                return;
              }
              await api.createLibraryItem({
                title: form.title.trim(),
                kind: form.kind,
                url: form.url || null,
                path: form.url || null,
                subjectId: form.subjectId || null,
                category: form.category || null,
                notes: form.notes || null,
              });
              setForm({
                title: "",
                kind: "pdf",
                url: "",
                subjectId: "",
                category: "",
                notes: "",
              });
              toast.push("Material adicionado");
              await reload();
            }}
          >
            Adicionar à biblioteca
          </Button>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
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
      </div>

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
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  await api.updateLibraryItem(it.id, {
                    lastOpenedAt: new Date().toISOString(),
                  });
                  setViewer(it);
                }}
              >
                Abrir
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  if (!confirm("Remover este material?")) return;
                  await api.deleteLibraryItem(it.id);
                  await reload();
                }}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {viewer && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-bg)]">
          <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-4 py-2">
            <div className="font-medium">{viewer.title}</div>
            <Button onClick={() => setViewer(null)}>Fechar</Button>
          </div>
          <div className="min-h-0 flex-1">
            {viewer.url || viewer.path ? (
              <iframe
                title={viewer.title}
                src={viewer.url || viewer.path || ""}
                className="h-full w-full border-0"
              />
            ) : (
              <div className="p-8 text-center text-sm text-[var(--color-text-muted)]">
                Sem URL/caminho. Edite o material e informe um link ou arquivo acessível.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
