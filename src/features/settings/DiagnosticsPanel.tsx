import { useEffect, useState } from "react";
import { api } from "@/services/api";
import { getAiSecrets, maskConfigured, setAiSecret } from "@/ai/credentials";
import { APP_FULL_LABEL } from "@/lib/appVersion";
import { toPublicVersion } from "@/lib/versionLabel";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { AcademicIntegritySection } from "./AcademicIntegritySection";

export function DiagnosticsPanel() {
  const toast = useToast();
  const [diag, setDiag] = useState<Awaited<ReturnType<typeof api.getDiagnostics>> | null>(null);
  const [errors, setErrors] = useState<{ message: string; source: string; createdAt: string }[]>(
    [],
  );
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o-mini");
  const [anthropicModel, setAnthropicModel] = useState("claude-sonnet-4-20250514");
  const [engine, setEngine] = useState("local");
  const [allowExt, setAllowExt] = useState(false);
  const [masked, setMasked] = useState({ openai: "", anthropic: "" });

  const reload = async () => {
    setDiag(await api.getDiagnostics());
    setErrors((await api.listAiErrors(10)) as typeof errors);
    const s = await getAiSecrets();
    setMasked({
      openai: maskConfigured(s.openaiConfigured),
      anthropic: maskConfigured(s.anthropicConfigured),
    });
    setOpenaiModel(s.openaiModel || "gpt-4o-mini");
    setAnthropicModel(s.anthropicModel || "claude-sonnet-4-20250514");
    setEngine(s.iatlasEngine || "local");
    setAllowExt(Boolean(s.allowExternalReasoning));
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Diagnóstico</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          {APP_FULL_LABEL}. Credenciais ficam no cofre do SO (não no SQLite); nunca em texto
          completo após salvar.
        </p>
      </div>

      {diag && (
        <section className="grid gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4 text-sm md:grid-cols-2">
          <div>
            Versão: <code>{toPublicVersion(String(diag.version))}</code>
          </div>
          <div>
            DB: <code className="break-all text-xs">{diag.dbPath}</code>
          </div>
          <div>Tamanho DB: {(diag.dbSizeBytes / 1024).toFixed(1)} KiB</div>
          <div>
            Contagens:{" "}
            {Object.entries(diag.counts || {})
              .map(([k, v]) => `${k}=${v}`)
              .join(" · ") || "—"}
          </div>
          <div className="md:col-span-2">
            Provedores: OpenAI{" "}
            {diag.providers?.openaiConfigured ? "configurado" : "ausente"} · Anthropic{" "}
            {diag.providers?.anthropicConfigured ? "configurado" : "ausente"} · IATLAS engine=
            {String(diag.providers?.iatlasEngine ?? "local")}
          </div>
          <div className="md:col-span-2">
            Referências de biblioteca quebradas:{" "}
            {diag.brokenLibraryPaths?.length
              ? diag.brokenLibraryPaths.map((b) => b.title).join(", ")
              : "nenhuma"}
          </div>
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h3 className="font-semibold">Credenciais de IA (API)</h3>
        <p className="text-xs text-[var(--color-text-muted)]">
          Assinatura ChatGPT/Claude no site não inclui automaticamente créditos de API. No desktop,
          as chaves usam Windows Credential Manager / Keychain (ou cofre cifrado local). Não entram
          em backups acadêmicos nem em exportações. Se uma chave antiga ficou em texto puro, ela é
          migrada na abertura e deve ser revogada se houve exposição.
        </p>
        <Field label={`OpenAI API key ${masked.openai ? `(salva: ${masked.openai})` : ""}`}>
          <Input
            type="password"
            autoComplete="off"
            value={openaiKey}
            placeholder="sk-…"
            onChange={(e) => setOpenaiKey(e.target.value)}
          />
        </Field>
        <Field label="Modelo OpenAI">
          <Input value={openaiModel} onChange={(e) => setOpenaiModel(e.target.value)} />
        </Field>
        <Field
          label={`Anthropic API key ${masked.anthropic ? `(salva: ${masked.anthropic})` : ""}`}
        >
          <Input
            type="password"
            autoComplete="off"
            value={anthropicKey}
            placeholder="sk-ant-…"
            onChange={(e) => setAnthropicKey(e.target.value)}
          />
        </Field>
        <Field label="Modelo Anthropic">
          <Input value={anthropicModel} onChange={(e) => setAnthropicModel(e.target.value)} />
        </Field>
        <Field label="Motor de raciocínio do IATLAS">
          <Select value={engine} onChange={(e) => setEngine(e.target.value)}>
            <option value="local">Local (fechado, sem API)</option>
            <option value="openai">OpenAI (só com contexto recuperado)</option>
            <option value="anthropic">Anthropic (só com contexto recuperado)</option>
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allowExt}
            onChange={(e) => setAllowExt(e.target.checked)}
          />
          Autorizar envio do contexto recuperado a motor externo (IATLAS)
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={async () => {
              if (openaiKey.trim()) await setAiSecret("ai.openai.api_key", openaiKey.trim());
              if (anthropicKey.trim())
                await setAiSecret("ai.anthropic.api_key", anthropicKey.trim());
              await setAiSecret("ai.openai.model", openaiModel);
              await setAiSecret("ai.anthropic.model", anthropicModel);
              await setAiSecret("ai.iatlas.engine", engine);
              await setAiSecret(
                "ai.iatlas.allow_external_reasoning",
                allowExt ? "true" : "false",
              );
              setOpenaiKey("");
              setAnthropicKey("");
              toast.push("Preferências de IA salvas");
              await reload();
            }}
          >
            Salvar
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await setAiSecret("ai.openai.api_key", "");
              await setAiSecret("ai.anthropic.api_key", "");
              toast.push("Chaves removidas");
              await reload();
            }}
          >
            Remover chaves
          </Button>
        </div>
      </section>

      <AcademicIntegritySection />

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h3 className="mb-2 font-semibold">Erros recentes de IA</h3>
        <ul className="space-y-1 text-xs text-[var(--color-text-muted)]">
          {errors.map((e, i) => (
            <li key={i}>
              [{e.source}] {e.message}
            </li>
          ))}
          {!errors.length && <li>Nenhum registro.</li>}
        </ul>
      </section>
    </div>
  );
}
