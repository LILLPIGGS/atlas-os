import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Sparkles, Upload } from "lucide-react";
import { FORMAT_INSTRUCTIONS, PROMPT_TEMPLATES } from "./promptTemplates";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { parseAtlasPayload, summarizeAtlasPayload } from "@/domain/atlasFormat";
import { api } from "@/services/api";
import { HelpTip } from "@/features/help/HelpTip";

const STEPS = [
  "Seleciono o que quero produzir",
  "Escolho disciplina e conteúdo",
  "O Atlas gera um prompt contextualizado",
  "Copio o prompt",
  "Envio ao Claude ou ChatGPT",
  "Recebo a resposta",
  "Importo a resposta no Atlas",
  "Confiro os dados",
  "Confirmo a importação",
];

const EXAMPLE_JSON = `{
  "format": "atlas-ai-v1",
  "version": 1,
  "contents": [
    {
      "title": "Integrais definidas",
      "summaryMd": "Área sob a curva...",
      "formulasMd": "$$\\\\int_a^b f(x)\\\\,dx$$",
      "mastery": "studying"
    }
  ],
  "flashcards": [
    { "frontMd": "O que é integral definida?", "backMd": "Limite de somas de Riemann..." }
  ]
}`;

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
      toast.push(
        "JSON inválido. Cole um objeto atlas-ai-v1 ou um bloco ```json. Veja o exemplo na introdução.",
        "error",
      );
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
      `Importado: ${result.created?.contents ?? 0} conteúdos, ${result.created?.exercises ?? 0} exercícios, ${result.created?.flashcards ?? 0} flashcards`,
    );
    setPreview(null);
    setImportText("");
  };

  const VAR_LABELS: Record<string, string> = {
    titulo: "Título / conteúdo",
    disciplina: "Disciplina",
    nivel: "Nível",
    quantidade: "Quantidade",
    enunciado: "Enunciado",
    resposta: "Sua resposta",
    assuntos: "Assuntos",
    data_alvo: "Data alvo",
    lista_conteudos: "Lista de conteúdos",
    material: "Material / erros",
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          Central de IA <HelpTip tutorialId="ai-hub" />
        </h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Integração manual com Claude e ChatGPT — sem APIs pagas obrigatórias. Os dados ficam no
          Atlas após a importação.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="text-sm font-semibold">Como funciona</h2>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">
          O Atlas não chama modelos de IA pela internet. Ele monta um prompt rico com o contexto
          acadêmico; você cola no Claude ou ChatGPT, traz a resposta no formato{" "}
          <code className="font-mono text-xs">atlas-ai-v1</code> e importa com prévia.
        </p>
        <ol className="mt-3 grid gap-1.5 text-sm text-[var(--color-text-muted)] sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-2">
              <span className="font-mono text-[var(--color-accent)]">{i + 1}.</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Link className="text-[var(--color-accent)]" to="/help/ai-hub">
            Tutorial completo →
          </Link>
          <Link className="text-[var(--color-accent)]" to="/help/import">
            Formato de importação →
          </Link>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium">Exemplo de resposta válida</summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-[var(--color-bg-soft)] p-2 text-[11px]">
            {EXAMPLE_JSON}
          </pre>
        </details>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles size={16} /> Gerador de prompts
          </div>
          <Field label="O que quero produzir">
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
              <Field key={key} label={VAR_LABELS[key] ?? key}>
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
