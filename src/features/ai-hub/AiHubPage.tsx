import { useMemo, useState } from "react";
import { Check, Copy, Sparkles, Upload } from "lucide-react";
import { FORMAT_INSTRUCTIONS, PROMPT_TEMPLATES } from "./promptTemplates";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { parseAtlasPayload, summarizeAtlasPayload } from "@/domain/atlasFormat";
import { api } from "@/services/api";

export function AiHubPage() {
  const toast = useToast();
  const [templateId, setTemplateId] = useState<string>(PROMPT_TEMPLATES[0].id);
  const [vars, setVars] = useState({
    titulo: "",
    disciplina: "",
    nivel: "intermediário",
    quantidade: "8",
    enunciado: "",
    resposta: "",
    assuntos: "",
    data_alvo: "",
    lista_conteudos: "",
    material: "",
  });
  const [importText, setImportText] = useState("");
  const [source, setSource] = useState("claude");
  const [preview, setPreview] = useState<{
    summary: Record<string, unknown>;
    payload: unknown;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const template = PROMPT_TEMPLATES.find((t) => t.id === templateId) ?? PROMPT_TEMPLATES[0];

  const filledPrompt = useMemo(() => {
    let body: string = template.body;
    for (const [k, v] of Object.entries(vars)) {
      body = body.replaceAll(`{{${k}}}`, v || `‹${k}›`);
    }
    return `${body}\n\n---\n\n${FORMAT_INSTRUCTIONS}`;
  }, [template, vars]);

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.push("Copiado para a área de transferência");
    setTimeout(() => setCopied(false), 1500);
  };

  const validateAndPreview = async () => {
    let parsedJson: unknown;
    try {
      const trimmed = importText.trim();
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
      parsedJson = JSON.parse(fenced ? fenced[1] : trimmed);
    } catch {
      toast.push("JSON inválido", "error");
      return;
    }
    const parsed = parseAtlasPayload(parsedJson);
    if (!parsed.ok) {
      toast.push(parsed.error, "error");
      return;
    }
    const result = (await api.importAtlasPayload({
      source,
      promptTemplate: templateId,
      payload: parsed.data,
      apply: false,
    })) as { summary: Record<string, unknown>; payload: unknown };
    setPreview({
      summary: (result.summary as Record<string, unknown>) ?? summarizeAtlasPayload(parsed.data),
      payload: parsed.data,
    });
    toast.push("Prévia pronta — revise antes de importar", "info");
  };

  const applyImport = async () => {
    if (!preview) return;
    const result = (await api.importAtlasPayload({
      source,
      promptTemplate: templateId,
      payload: preview.payload,
      apply: true,
    })) as { created?: Record<string, number> };
    toast.push(
      `Importado: ${result.created?.contents ?? 0} conteúdos, ${result.created?.exercises ?? 0} exercícios`,
    );
    setPreview(null);
    setImportText("");
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Central de IA</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Integração manual com Claude e ChatGPT — sem APIs pagas obrigatórias.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles size={16} /> Gerador de prompts
          </div>
          <Field label="Modelo">
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {PROMPT_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-[var(--color-text-muted)]">{template.description}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(vars).map(([key, value]) => (
              <Field key={key} label={key}>
                <Input
                  value={value}
                  onChange={(e) => setVars({ ...vars, [key]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <Textarea className="min-h-[220px] font-mono text-xs" value={filledPrompt} readOnly />
          <Button variant="primary" onClick={() => void copy(filledPrompt)}>
            {copied ? <Check size={14} /> : <Copy size={14} />} Copiar prompt completo
          </Button>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Upload size={16} /> Importar resposta
          </div>
          <Field label="Origem">
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="claude">Claude</option>
              <option value="chatgpt">ChatGPT</option>
              <option value="other">Outro</option>
            </Select>
          </Field>
          <Field label="Cole o JSON (ou Markdown com bloco json)">
            <Textarea
              className="min-h-[220px] font-mono text-xs"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"format":"atlas-ai-v1","version":1,...}'
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void validateAndPreview()}>Validar e pré-visualizar</Button>
            <Button variant="ghost" onClick={() => void copy(FORMAT_INSTRUCTIONS)}>
              Copiar instruções do formato
            </Button>
          </div>

          {preview && (
            <div className="space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
              <div className="text-sm font-medium">Prévia da importação</div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(preview.summary).map(([k, v]) => (
                  <Badge key={k} tone="accent">
                    {k}: {String(v)}
                  </Badge>
                ))}
              </div>
              <pre className="max-h-48 overflow-auto rounded-md bg-[var(--color-bg-soft)] p-2 text-[11px]">
                {JSON.stringify(preview.payload, null, 2)}
              </pre>
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => void applyImport()}>
                  Confirmar importação
                </Button>
                <Button onClick={() => setPreview(null)}>Descartar</Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
