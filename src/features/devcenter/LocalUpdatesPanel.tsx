/**
 * Atualização LOCAL do Atlas Test (0.5.3): substitui o painel do GitHub no canal Test.
 * A verificação (manifesto, SHA-256, assinatura com a chave do canal Test) acontece no Rust;
 * aqui o usuário só vê o resultado e autoriza a instalação.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, History, RefreshCw, ShieldAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { devApi, type LocalBuild, type UpdateCheck, type UpdateEvent } from "./devApi";
import { DevCard, Pill, errorText, fmtBytes, fmtWhen, type Tone } from "./ui";

const STATUS_TONE: Record<UpdateCheck["status"], Tone> = {
  available: "info",
  "up-to-date": "ok",
  "no-builds": "muted",
  invalid: "bad",
  disabled: "warn",
};

const STATUS_LABEL: Record<UpdateCheck["status"], string> = {
  available: "Atualização disponível",
  "up-to-date": "Atualizado",
  "no-builds": "Sem builds locais",
  invalid: "Build recusada",
  disabled: "Atualizador desligado",
};

const EVENT_LABEL: Record<string, string> = {
  "install-started": "Instalação iniciada",
  installed: "Instalada",
  "install-failed": "Não concluída",
  "install-refused": "Recusada",
};

export function LocalUpdatesPanel() {
  const toast = useToast();
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [builds, setBuilds] = useState<LocalBuild[]>([]);
  const [history, setHistory] = useState<UpdateEvent[]>([]);
  const [checking, setChecking] = useState(false);
  const [confirm, setConfirm] = useState<{ build: number; older: boolean } | null>(null);
  const [installing, setInstalling] = useState(false);

  const load = useCallback(async () => {
    setChecking(true);
    try {
      setCheck(await devApi.updateCheck());
      setBuilds(await devApi.updateBuilds());
      setHistory(await devApi.updateHistory());
    } catch (e) {
      toast.push(errorText(e), "error");
    } finally {
      setChecking(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const install = async () => {
    if (!confirm) return;
    setInstalling(true);
    try {
      await devApi.updateInstall(confirm.build, confirm.older);
      toast.push("Instalador verificado. O Atlas Test vai fechar, instalar e reabrir.", "info");
    } catch (e) {
      setInstalling(false);
      setConfirm(null);
      toast.push(errorText(e), "error");
      await load();
    }
  };

  const m = check?.manifest;
  const current = check?.currentBuild;

  return (
    <div className="space-y-4">
      <DevCard
        title="Atualização local do Atlas Test"
        icon={<Download size={16} />}
        actions={
          <Button size="sm" onClick={() => void load()} disabled={checking}>
            <RefreshCw size={14} /> {checking ? "Verificando…" : "Verificar agora"}
          </Button>
        }
      >
        <p className="mb-3 text-xs text-[var(--color-text-muted)]">
          Builds experimentais vêm da pasta local de builds — sem GitHub e sem internet. Antes de instalar, o Atlas Test
          confere o manifesto, o tamanho, o SHA-256 e a assinatura com a chave do canal Test. Builds do Atlas Stable são
          recusadas. Seus dados experimentais não são tocados pelo instalador.
        </p>
        {check && (
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={STATUS_TONE[check.status]}>{STATUS_LABEL[check.status]}</Pill>
              <span>{check.message}</span>
            </div>
            <div className="text-xs text-[var(--color-text-faint)]">
              Build instalada: {current ?? "não informada"} · pasta: <code>{check.buildsDir}</code>
            </div>
            {m && check.status === "available" && (
              <div className="rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] p-3">
                <div className="font-medium">
                  Build {m.build} · versão {m.version}
                  {m.commit ? ` · commit ${m.commit}` : ""}
                </div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  {m.builtAt ? `compilada em ${fmtWhen(m.builtAt)} · ` : ""}
                  {fmtBytes(m.size)} · {m.arch} · SHA-256 {m.sha256.slice(0, 16)}… · assinatura verificada
                </div>
                {m.notes && <div className="mt-1 whitespace-pre-wrap text-xs">{m.notes}</div>}
                <Button className="mt-2" variant="primary" size="sm" onClick={() => setConfirm({ build: m.build, older: false })}>
                  <CheckCircle2 size={14} /> Instalar build {m.build}
                </Button>
              </div>
            )}
            {check.status === "invalid" && (
              <div className="flex items-start gap-2 rounded-md bg-[var(--color-danger)]/10 p-2 text-xs text-[var(--color-danger)]">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                Nada foi instalado. Gere a build de novo com <code>scripts/build-test-channel.ps1</code>.
              </div>
            )}
          </div>
        )}
      </DevCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <DevCard title="Builds na pasta local" icon={<History size={16} />}>
          {builds.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhuma build experimental guardada.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {builds.map((b) => (
                <li key={b.build} className="flex items-center gap-2">
                  <span className="font-medium">build {b.build}</span>
                  {b.isLatest && <Pill tone="info">mais recente</Pill>}
                  {current === b.build && <Pill tone="ok">instalada</Pill>}
                  <span className="text-[var(--color-text-muted)]">
                    {b.version}
                    {b.commit ? ` · ${b.commit}` : ""} · {fmtWhen(b.builtAt)}
                  </span>
                  {current != null && b.build < current && (
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setConfirm({ build: b.build, older: true })}>
                      <Undo2 size={12} /> Reinstalar build anterior
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DevCard>
        <DevCard title="Histórico de atualizações">
          {history.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Nenhuma atualização local registrada.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="font-medium">{EVENT_LABEL[h.kind] ?? h.kind}</span> · build {h.fromBuild ?? "?"} → {h.toBuild ?? "?"} ·{" "}
                  <span className="text-[var(--color-text-faint)]">{fmtWhen(h.ts)}</span>
                  {h.detail && <div className="text-[var(--color-text-muted)]">{h.detail}</div>}
                </li>
              ))}
            </ul>
          )}
        </DevCard>
      </div>

      <Modal open={confirm !== null} title={confirm?.older ? "Reinstalar build anterior" : "Instalar atualização experimental"} onClose={() => !installing && setConfirm(null)}>
        <p className="text-sm text-[var(--color-text-muted)]">
          {confirm?.older
            ? `Voltar para a build ${confirm.build}. Use só para recuperar de uma build com problema. `
            : `Instalar a build ${confirm?.build}. `}
          O Atlas Test será fechado, o instalador verificado será executado e o aplicativo reabrirá sozinho. Seus dados
          experimentais (banco, anotações, PDFs, configurações) ficam como estão. Anotações com alterações pendentes são
          gravadas antes de fechar.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={installing} onClick={() => setConfirm(null)}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={installing} onClick={() => void install()}>
            {installing ? "Instalando…" : "Autorizar instalação"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

export default LocalUpdatesPanel;
