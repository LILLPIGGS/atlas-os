import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Sparkles, Upload } from "lucide-react";
import { FORMAT_INSTRUCTIONS } from "./promptTemplates";
import {
  GENERATION_MODES,
  buildAtlasPrompt,
  type GenerationMode,
} from "@/domain/atlasContract";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  buildImportTree,
  parseAtlasPayload,
  summarizeAtlasPayload,
  type AtlasAiPayload,
} from "@/domain/atlasFormat";
import { api } from "@/services/api";
import { HelpTip } from "@/features/help/HelpTip";

const STEPS = [
  "Seleciono o que quero produzir",
  "Preencho o contexto acadêmico",
  "O Atlas gera um prompt contextualizado",
  "Copio o prompt",
  "Envio ao Claude ou ChatGPT",
  "Recebo a resposta",
  "Importo a resposta no Atlas",
  "Confiro a árvore e escolho o que importar",
  "Confirmo a importação",
];

const EXAMPLE_JSON = `{
  "format": "atlas-ai-v1",
  "version": 1,
  "subjects": [{
    "name": "Cálculo II",
    "units": [{
      "name": "Integrais",
      "contents": [{
        "title": "Integrais definidas",
        "summaryMd": "Área sob a curva...",
        "formulasMd": "$$\\\\int_a^b f(x)\\\\,dx$$"
      }]
    }]
  }],
  "exercises": [{ "title": "Q1", "stemMd": "Calcule…", "kind": "calculation" }],
  "flashcards": [
    { "frontMd": "O que é integral definida?", "backMd": "Limite de somas de Riemann..." }
  ]
}`;

const VAR_LABELS: Record<string, string> = {
  curso: "Curso",
  disciplina: "Disciplina",
  unidade: "Unidade",
  titulo: "Título / conteúdo",
  nivel: "Nível",
  quantidade: "Quantidade",
  assuntos: "Assuntos",
  data_alvo: "Data alvo",
  lista_conteudos: "Lista de conteúdos",
  material: "Material de referência",
};

const SUMMARY_LABELS: Record<string, string> = {
  courses: "Cursos",
  subjects: "Disciplinas",
  units: "Unidades",
  contents: "Conteúdos",
  exercises: "Exercícios",
  flashcards: "Flashcards",
  tasks: "Tarefas",
  hasStudyPlan: "Plano de estudos",
};

type ImportSections = {
  courses: boolean;
  subjects: boolean;
  contents: boolean;
  exercises: boolean;
  flashcards: boolean;
};

function filterPayload(data: AtlasAiPayload, sections: ImportSections): AtlasAiPayload {
  const next: AtlasAiPayload = {
    format: data.format,
    version: data.version,
    source: data.source,
    generatedAt: data.generatedAt,
    deckName: data.deckName,
  };

  if (sections.courses && data.courses?.length) {
    next.courses = data.courses.map((course) => ({
      ...course,
      subjects: sections.subjects
        ? course.subjects?.map((sub) => ({
            ...sub,
            contents: sections.contents ? sub.contents : undefined,
            units: sections.contents
              ? sub.units
              : sub.units?.map((u) => ({ ...u, contents: undefined })),
          }))
        : undefined,
    }));
  }

  if (sections.subjects && data.subjects?.length) {
    next.subjects = data.subjects.map((sub) => ({
      ...sub,
      contents: sections.contents ? sub.contents : undefined,
      units: sections.contents
        ? sub.units
        : sub.units?.map((u) => ({ ...u, contents: undefined })),
    }));
  } else if (sections.contents && data.subjects?.length) {
    // Conteúdos avulsos a partir de subjects sem criar disciplinas novas: flatten
    const flat: NonNullable<AtlasAiPayload["contents"]> = [];
    for (const sub of data.subjects) {
      for (const c of sub.contents ?? []) flat.push({ ...c, subjectName: sub.name });
      for (const u of sub.units ?? []) {
        for (const c of u.contents ?? []) {
          flat.push({ ...c, subjectName: sub.name, unitName: u.name });
        }
      }
    }
    if (flat.length) next.contents = [...(next.contents ?? []), ...flat];
  }

  if (sections.contents && data.contents?.length) {
    next.contents = [...(next.contents ?? []), ...data.contents];
  }

  if (sections.exercises && data.exercises?.length) next.exercises = data.exercises;
  if (sections.flashcards && data.flashcards?.length) next.flashcards = data.flashcards;

  // tasks / studyPlan seguem com importação completa quando há subjects/contents
  if (sections.subjects || sections.contents) {
    next.tasks = data.tasks;
    next.studyPlan = data.studyPlan;
  }

  return next;
}

function collectSubjectNames(data: AtlasAiPayload): string[] {
  const names = new Set<string>();
  for (const c of data.courses ?? []) {
    for (const s of c.subjects ?? []) names.add(s.name.trim().toLowerCase());
  }
  for (const s of data.subjects ?? []) names.add(s.name.trim().toLowerCase());
  return [...names].filter(Boolean);
}

export function AiHubPage() {
  const toast = useToast();
  const [modeId, setModeId] = useState<GenerationMode>(GENERATION_MODES[0].id);
  const [vars, setVars] = useState({
    curso: "",
    disciplina: "",
    unidade: "",
    titulo: "",
    nivel: "intermediário",
    quantidade: "8",
    assuntos: "",
    data_alvo: "",
    lista_conteudos: "",
    material: "",
  });
  const [importText, setImportText] = useState("");
  const [source, setSource] = useState("claude");
  const [preview, setPreview] = useState<{
    summary: ReturnType<typeof summarizeAtlasPayload>;
    payload: AtlasAiPayload;
    tree: string[];
  } | null>(null);
  const [sections, setSections] = useState<ImportSections>({
    courses: true,
    subjects: true,
    contents: true,
    exercises: true,
    flashcards: true,
  });
  const [conflictNames, setConflictNames] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const mode = GENERATION_MODES.find((m) => m.id === modeId) ?? GENERATION_MODES[0];

  const filledPrompt = useMemo(
    () => buildAtlasPrompt({ mode: modeId, vars }),
    [modeId, vars],
  );

  useEffect(() => {
    if (!preview) {
      setConflictNames([]);
      return;
    }
    void (async () => {
      const existing = await api.listSubjects();
      const existingNames = new Set(existing.map((s) => s.name.trim().toLowerCase()));
      const incoming = collectSubjectNames(preview.payload);
      setConflictNames(
        incoming
          .filter((n) => existingNames.has(n))
          .map((n) => existing.find((s) => s.name.trim().toLowerCase() === n)?.name ?? n),
      );
    })();
  }, [preview]);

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
    await api.importAtlasPayload({
      source,
      promptTemplate: modeId,
      payload: parsed.data,
      apply: false,
    });
    setPreview({
      summary: summarizeAtlasPayload(parsed.data),
      payload: parsed.data,
      tree: buildImportTree(parsed.data),
    });
    setSections({
      courses: true,
      subjects: true,
      contents: true,
      exercises: true,
      flashcards: true,
    });
    toast.push("Prévia pronta — revise antes de importar", "info");
  };

  const applyImport = async () => {
    if (!preview) return;
    const payload = filterPayload(preview.payload, sections);
    const result = (await api.importAtlasPayload({
      source,
      promptTemplate: modeId,
      payload,
      apply: true,
    })) as { created?: Record<string, number> };
    toast.push(
      `Importado: ${result.created?.contents ?? 0} conteúdos, ${result.created?.exercises ?? 0} exercícios, ${result.created?.flashcards ?? 0} flashcards`,
    );
    setPreview(null);
    setImportText("");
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
          acadêmico; você cola no Claude ou ChatGPT, traz a resposta no formato Atlas e importa com
          prévia.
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
            <Select
              value={modeId}
              onChange={(e) => setModeId(e.target.value as GenerationMode)}
            >
              {GENERATION_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-[var(--color-text-muted)]">{mode.description}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(vars).map(([key, value]) => (
              <Field
                key={key}
                label={VAR_LABELS[key] ?? key}
                className={key === "material" || key === "lista_conteudos" ? "sm:col-span-2" : ""}
              >
                {key === "material" || key === "lista_conteudos" ? (
                  <Textarea
                    value={value}
                    onChange={(e) => setVars({ ...vars, [key]: e.target.value })}
                  />
                ) : (
                  <Input
                    value={value}
                    onChange={(e) => setVars({ ...vars, [key]: e.target.value })}
                  />
                )}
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
          <Field label="Cole a resposta da IA">
            <Textarea
              className="min-h-[220px] font-mono text-xs"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Cole aqui o pacote gerado pela IA…"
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
                {Object.entries(preview.summary).map(([k, v]) => {
                  if (v === 0 || v === false) return null;
                  return (
                    <Badge key={k} tone="accent">
                      {SUMMARY_LABELS[k] ?? k}: {typeof v === "boolean" ? "sim" : String(v)}
                    </Badge>
                  );
                })}
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
                  Árvore
                </div>
                <ul className="max-h-48 space-y-0.5 overflow-auto rounded-md bg-[var(--color-bg-soft)] p-2 font-mono text-[11px] leading-relaxed">
                  {preview.tree.map((line) => {
                    const depth = line.match(/^ */)?.[0].length ?? 0;
                    const indent = Math.floor(depth / 2);
                    return (
                      <li
                        key={line + String(indent)}
                        style={{ paddingLeft: indent * 12 }}
                        className="text-[var(--color-text-muted)]"
                      >
                        {indent > 0 && (
                          <span className="mr-1 text-[var(--color-text-faint)]">└</span>
                        )}
                        {line.trim()}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
                  Importar seções
                </div>
                <div className="flex flex-wrap gap-3 text-sm">
                  {(
                    [
                      ["courses", "Cursos"],
                      ["subjects", "Disciplinas"],
                      ["contents", "Conteúdos"],
                      ["exercises", "Exercícios"],
                      ["flashcards", "Flashcards"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={sections[key]}
                        onChange={(e) =>
                          setSections({ ...sections, [key]: e.target.checked })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              {conflictNames.length > 0 && (
                <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  Atenção: já existem disciplinas com estes nomes — a importação reutilizará as
                  existentes: {conflictNames.join(", ")}.
                </p>
              )}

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
