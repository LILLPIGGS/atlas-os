import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/services/api";
import { useTheme } from "@/app/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { isTauri } from "@/lib/utils";
import { toPublicVersion } from "@/lib/versionLabel";
import { browserApi } from "@/services/db/browserStore";
import { UpdatesPanel } from "@/features/updates/UpdatesPanel";

/**
 * 0.5.3: o Atlas Test atualiza só a partir da pasta local de builds (nunca do GitHub).
 * Na build Stable este painel não existe e continua o UpdatesPanel oficial.
 */
const LocalUpdatesPanel =
  __ATLAS_CHANNEL__ === "test"
    ? lazy(() => import("@/features/devcenter/LocalUpdatesPanel"))
    : null;

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [autoBackup, setAutoBackup] = useState("false");
  const [dataPath, setDataPath] = useState("");
  const [version, setVersion] = useState("");
  const toast = useToast();

  useEffect(() => {
    api.getSetting("auto_backup").then((v) => setAutoBackup(v ?? "false"));
    api.getDataPath().then(setDataPath);
    api.getAppVersion().then((v) => setVersion(toPublicVersion(v)));
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Preferências</h2>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Preferências locais do Atlas · versão {version || "…"}
        </p>
      </div>

      {LocalUpdatesPanel ? (
        <Suspense fallback={null}>
          <LocalUpdatesPanel />
        </Suspense>
      ) : (
        <UpdatesPanel />
      )}

      <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <Field label="Tema">
          <Select value={theme} onChange={(e) => setTheme(e.target.value as "dark" | "light")}>
            <option value="dark">Escuro</option>
            <option value="light">Claro</option>
          </Select>
        </Field>
        <Field label="Backup automático (lembrete local)">
          <Select
            value={autoBackup}
            onChange={async (e) => {
              setAutoBackup(e.target.value);
              await api.setSetting("auto_backup", e.target.value);
              toast.push("Preferência salva");
            }}
          >
            <option value="false">Desligado</option>
            <option value="true">Ligado (lembrete ao abrir)</option>
          </Select>
        </Field>
        <div className="text-xs text-[var(--color-text-muted)]">
          <div className="mb-1 font-medium text-[var(--color-text)]">Caminho dos dados</div>
          <code className="break-all">{dataPath}</code>
        </div>
        <div className="text-xs text-[var(--color-text-muted)]">
          Ambiente: {isTauri() ? "Aplicativo desktop" : "Navegador (dados locais)"}
        </div>
        <p className="text-xs text-[var(--color-text-muted)]">
          Veja também{" "}
          <Link className="text-[var(--color-accent)]" to="/settings/whats-new">
            Novidades
          </Link>{" "}
          e a{" "}
          <Link className="text-[var(--color-accent)]" to="/settings/help/updates">
            ajuda de atualização
          </Link>
          .
        </p>
        {!isTauri() && (
          <Button
            variant="danger"
            onClick={() => {
              if (!confirm("Apagar todos os dados do modo navegador?")) return;
              browserApi.resetDemo();
              toast.push("Dados locais limpos");
              window.location.reload();
            }}
          >
            Limpar dados do navegador
          </Button>
        )}
      </section>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 text-sm text-[var(--color-text-muted)]">
        <div className="mb-1 font-medium text-[var(--color-text)]">Atalhos</div>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <kbd>Ctrl</kbd>+<kbd>K</kbd> — pesquisa global
          </li>
          <li>
            <kbd>Esc</kbd> — fechar modais
          </li>
        </ul>
      </section>
    </div>
  );
}
