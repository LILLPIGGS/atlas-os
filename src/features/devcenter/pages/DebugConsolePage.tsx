import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { devApi, type LogEntry, type LogQuery } from "../devApi";
import { DevCard, Pill, errorText, fmtWhen, levelTone, saveTextWithDialog } from "../ui";

const MAX_ROWS = 1500;

export function DebugConsolePage() {
  const toast = useToast();
  const [rows, setRows] = useState<LogEntry[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [level, setLevel] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [live, setLive] = useState(true);
  const [clearOpen, setClearOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const lastId = useRef(0);

  const filters = useMemo<LogQuery>(
    () => ({ level: level || undefined, category: category || undefined, search: search.trim() || undefined }),
    [level, category, search],
  );

  const reload = useCallback(async () => {
    try {
      const list = await devApi.logsQuery({ ...filters, limit: 500 });
      setRows(list);
      lastId.current = list.reduce((m, r) => Math.max(m, r.id), 0);
      setCategories(await devApi.logsCategories());
    } catch (e) {
      toast.push(`Não foi possível ler os logs: ${errorText(e)}`, "error");
    }
  }, [filters, toast]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Tempo real: busca só o que chegou depois do último ID mostrado.
  useEffect(() => {
    if (!live) return;
    const t = setInterval(async () => {
      try {
        const fresh = await devApi.logsQuery({ ...filters, afterId: lastId.current, limit: 500 });
        if (fresh.length) {
          lastId.current = fresh[fresh.length - 1].id;
          setRows((prev) => [...fresh.reverse(), ...prev].slice(0, MAX_ROWS));
        }
      } catch {
        // tenta de novo no próximo ciclo
      }
    }, 1000);
    return () => clearInterval(t);
  }, [live, filters]);

  const exportReport = async (format: "md" | "json") => {
    try {
      const text = await devApi.logsExport(filters, format);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const path = await saveTextWithDialog(`atlas-test-logs-${stamp}.${format}`, text, format);
      if (path) toast.push("Relatório sanitizado exportado.");
    } catch (e) {
      toast.push(`Falha ao exportar: ${errorText(e)}`, "error");
    }
  };

  const clearLogs = async () => {
    try {
      const n = await devApi.logsClear(confirmText);
      toast.push(`${n} registro(s) apagado(s).`);
      setClearOpen(false);
      setConfirmText("");
      await reload();
    } catch (e) {
      toast.push(errorText(e), "error");
    }
  };

  return (
    <DevCard
      title="Debug Console"
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => setLive((v) => !v)} aria-label={live ? "Pausar" : "Retomar"}>
            {live ? <Pause size={14} /> : <Play size={14} />} {live ? "Ao vivo" : "Pausado"}
          </Button>
          <Button size="sm" onClick={() => void exportReport("md")}>
            <Download size={14} /> Markdown
          </Button>
          <Button size="sm" onClick={() => void exportReport("json")}>
            <Download size={14} /> JSON
          </Button>
          <Button size="sm" variant="danger" onClick={() => setClearOpen(true)}>
            <Trash2 size={14} /> Limpar
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Select value={level} onChange={(e) => setLevel(e.target.value)} className="w-36" aria-label="Nível">
          <option value="">Todos os níveis</option>
          <option value="INFO">INFO</option>
          <option value="WARNING">WARNING</option>
          <option value="ERROR">ERROR</option>
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44" aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="absolute left-2.5 top-2.5 text-[var(--color-text-faint)]" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar mensagens ou origem" className="pl-8" />
        </div>
      </div>
      <p className="mb-2 text-xs text-[var(--color-text-faint)]">
        {rows.length} registro(s) mostrados · tokens, chaves, e-mails e caminhos pessoais são removidos antes de gravar.
      </p>
      <div className="max-h-[60vh] overflow-auto rounded-lg border border-[var(--color-border-subtle)] font-mono text-[12px]">
        {rows.length === 0 ? (
          <p className="p-4 font-sans text-sm text-[var(--color-text-muted)]">Nenhum registro com estes filtros.</p>
        ) : (
          <table className="w-full">
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[var(--color-border-subtle)] align-top last:border-0">
                  <td className="whitespace-nowrap px-2 py-1 text-[var(--color-text-faint)]">{fmtWhen(r.ts)}</td>
                  <td className="px-2 py-1">
                    <Pill tone={levelTone(r.level)}>{r.level}</Pill>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-[var(--color-accent)]">{r.category}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-[var(--color-text-muted)]">{r.source}</td>
                  <td className="w-full whitespace-pre-wrap break-all px-2 py-1">
                    {r.message}
                    {r.context && <div className="text-[var(--color-text-faint)]">{r.context}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Modal open={clearOpen} title="Limpar todos os logs" onClose={() => setClearOpen(false)}>
        <p className="text-sm text-[var(--color-text-muted)]">
          Isto apaga todos os registros do Debug Console do Atlas Test. Logs já associados a bugs continuam guardados
          no Bug Tracker. Digite <strong>LIMPAR</strong> para confirmar.
        </p>
        <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="mt-3" aria-label="Confirmação" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setClearOpen(false)}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={confirmText !== "LIMPAR"} onClick={() => void clearLogs()}>
            Apagar logs
          </Button>
        </div>
      </Modal>
    </DevCard>
  );
}
