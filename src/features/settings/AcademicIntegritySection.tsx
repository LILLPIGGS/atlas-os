/**
 * ATL-038 — diagnóstico de integridade acadêmica (somente leitura).
 * Mostra registros que existem no banco mas não aparecem na interface, ou estão ligados de forma
 * incoerente. Não corrige nada: os casos ambíguos dependem da decisão do usuário.
 */
import { useState } from "react";
import { api, type AcademicIntegrityReport } from "@/services/api";
import { Button } from "@/components/ui/Button";
import { isTauri } from "@/lib/utils";

const SEVERITY: Record<string, string> = {
  hidden: "Não aparece na interface",
  inconsistent: "Vínculo incoerente",
  orphan: "Aponta para algo que não existe",
};

export function AcademicIntegritySection() {
  const [report, setReport] = useState<AcademicIntegrityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport(await api.getAcademicIntegrityReport());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="integrity-title"
      className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4"
    >
      <div>
        <h3 id="integrity-title" className="font-semibold">
          Integridade acadêmica
        </h3>
        <p className="text-xs text-[var(--color-text-muted)]">
          Procura conteúdos que existem mas não aparecem nas unidades, materiais ligados a outra disciplina e relações
          quebradas. Somente leitura: nada é alterado.
        </p>
      </div>
      <Button size="sm" onClick={() => void run()} disabled={busy || !isTauri()}>
        {busy ? "Verificando…" : "Verificar integridade"}
      </Button>
      {!isTauri() && (
        <p className="text-xs text-[var(--color-text-faint)]">Disponível no aplicativo instalado.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          Não foi possível verificar: {error}
        </p>
      )}
      {report && (
        <div className="space-y-2 text-sm" data-testid="integrity-report">
          <p className="text-[var(--color-text-muted)]">
            {report.activeContents} conteúdo(s) e {report.activeUnits} unidade(s) verificados.{" "}
            {report.issues.length === 0
              ? "Nenhum problema encontrado."
              : `${report.issues.length} problema(s) encontrado(s).`}
          </p>
          {report.issues.length > 0 && (
            <ul className="space-y-2">
              {report.issues.map((i) => (
                <li
                  key={`${i.kind}:${i.entityId}`}
                  className="rounded-lg border border-[var(--color-border-subtle)] p-2"
                >
                  <div className="font-medium">{i.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {SEVERITY[i.severity] ?? i.severity} · {i.detail}
                  </div>
                  <div className="text-xs">
                    {i.ambiguous ? "Precisa da sua decisão: " : "Sugestão: "}
                    {i.suggestion}
                  </div>
                  <div className="text-[10px] text-[var(--color-text-faint)]">
                    {i.entityType} {i.entityId}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {report.issues.length > 0 && (
            <p className="text-xs text-[var(--color-text-muted)]">
              Nenhuma correção é feita automaticamente. Faça um backup (Configurações › Backup) e informe estes
              resultados para preparar uma correção com prévia.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
