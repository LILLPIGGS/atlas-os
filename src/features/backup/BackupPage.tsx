import { useEffect, useState } from "react";
import { Download, HardDrive, Shield } from "lucide-react";
import { api } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { isTauri } from "@/lib/utils";

function downloadBlob(filename: string, contents: string, type = "application/json") {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BackupPage() {
  const [dataPath, setDataPath] = useState("");
  const [csvTable, setCsvTable] = useState("subjects");
  const toast = useToast();

  useEffect(() => {
    api.getDataPath().then(setDataPath);
  }, []);

  const exportWithDialog = async (defaultName: string, contents: string, filterName: string, ext: string) => {
    if (isTauri()) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        defaultPath: defaultName,
        filters: [{ name: filterName, extensions: [ext] }],
      });
      if (path) {
        await api.saveTextFile(path, contents);
        toast.push("Arquivo salvo");
        return;
      }
    }
    downloadBlob(defaultName, contents);
    toast.push("Download iniciado");
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Backup e exportação</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Seus dados ficam locais. Atualizações do app não devem apagar o histórico.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <HardDrive size={16} /> Banco local
          </div>
          <p className="mb-3 break-all text-xs text-[var(--color-text-muted)]">{dataPath || "…"}</p>
          <Button
            variant="primary"
            onClick={async () => {
              const path = await api.createBackup();
              toast.push(`Backup criado: ${path}`);
            }}
          >
            <Shield size={14} /> Criar backup agora
          </Button>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Download size={16} /> Exportações
          </div>
          <Button
            onClick={async () => {
              const json = await api.exportJson();
              await exportWithDialog(
                `atlas-export-${new Date().toISOString().slice(0, 10)}.json`,
                json,
                "JSON",
                "json",
              );
            }}
          >
            Exportar JSON completo
          </Button>
          <Button
            onClick={async () => {
              const md = await api.exportMarkdownNotes();
              await exportWithDialog(
                `atlas-notas-${new Date().toISOString().slice(0, 10)}.md`,
                md,
                "Markdown",
                "md",
              );
            }}
          >
            Exportar anotações Markdown
          </Button>
          <div className="flex gap-2">
            <Select value={csvTable} onChange={(e) => setCsvTable(e.target.value)}>
              <option value="courses">courses</option>
              <option value="subjects">subjects</option>
              <option value="contents">contents</option>
              <option value="assessments">assessments</option>
              <option value="exercises">exercises</option>
              <option value="tasks">tasks</option>
              <option value="goals">goals</option>
            </Select>
            <Button
              onClick={async () => {
                const csv = await api.exportCsv(csvTable);
                await exportWithDialog(`atlas-${csvTable}.csv`, csv, "CSV", "csv");
              }}
            >
              Exportar CSV
            </Button>
          </div>
        </section>
      </div>

      <div className="rounded-xl border border-dashed border-[var(--color-border)] p-4 text-sm text-[var(--color-text-muted)]">
        <strong className="text-[var(--color-text)]">Restauração:</strong> no desktop Tauri, copie um
        arquivo <code>atlas-backup-*.db</code> sobre o banco ativo (ou use a função de restauração em
        versões futuras da UI). Faça backup antes de restaurar.
      </div>
    </div>
  );
}
