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
      // ATL-010: o host abre o diálogo e grava; a interface não informa caminho nenhum.
      const saved = await api.saveTextFileAs(defaultName, contents, filterName, ext);
      // CDX-018: cancelar o diálogo encerra a exportação (antes caía no download do navegador).
      if (!saved) return;
      toast.push("Arquivo salvo");
      return;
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
            Exportar JSON (dados acadêmicos)
          </Button>
          <p className="text-xs text-[var(--color-text-muted)]">
            Cursos, conteúdos, exercícios, flashcards, tarefas e configurações. Não inclui PDFs da biblioteca, mapas
            mentais, conversas da IATLAS nem simulados: para guardar tudo, use <strong>Criar backup agora</strong>.
          </p>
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
        <strong className="text-[var(--color-text)]">Restauração:</strong> feche o Atlas antes de restaurar. Na pasta
        do banco local (acima), renomeie o <code>atlas.db</code> atual para guardá-lo (por exemplo,{" "}
        <code>atlas-antes-de-restaurar.db</code>), apague os arquivos <code>atlas.db-wal</code> e{" "}
        <code>atlas.db-shm</code> se existirem, e copie o backup escolhido (<code>backups/atlas-backup-*.db</code>)
        com o nome <code>atlas.db</code>. Depois abra o Atlas. Nunca substitua o banco com o Atlas aberto.
      </div>
    </div>
  );
}
