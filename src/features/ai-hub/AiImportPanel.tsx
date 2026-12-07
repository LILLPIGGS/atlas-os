import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, MapPin, Sparkles, Upload } from "lucide-react";
import { FORMAT_INSTRUCTIONS } from "./promptTemplates";
import {
  GENERATION_MODES,
  buildAtlasPrompt,
  type GenerationMode,
} from "@/domain/atlasContract";
import {
  PACK_MATERIALS,
  PLACEMENT_LABELS,
  destinationLevelsForMode,
  formatDestinationPath,
  type AiDestination,
  type DestinationPlacement,
  type PackMaterial,
} from "@/domain/aiDestination";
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
import { errorMessage } from "@/lib/errors";
import { parseJsonWithLatex } from "@/lib/mathMarkdown";
import { Markdown } from "@/components/Markdown";
import { MathText } from "@/components/SafeMarkdown";
import { pruneDanglingRefs } from "@/domain/atlasRefs";
import type { Content, Course, Subject, Unit } from "@/types/models";
import { HelpTip } from "@/features/help/HelpTip";

const STEPS = [
  "Escolho o que produzir",
  "Escolho onde adicionar (hierarquia)",
  "Copio o prompt e envio à IA",
  "Importo o JSON com prévia do destino",
  "Confirmo — o Atlas respeita o destino",
];

const SUMMARY_LABELS: Record<string, string> = {
  courses: "Cursos",
  subjects: "Disciplinas",
  units: "Unidades",
  contents: "Conteúdos",
  exercises: "Exercícios",
  flashcards: "Flashcards",
  tasks: "Tarefas",
  mindMaps: "Mapas mentais",
  relations: "Relações",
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
    destination: data.destination,
  };
  if (sections.courses && data.courses?.length) next.courses = data.courses;
  if (sections.subjects && data.subjects?.length) next.subjects = data.subjects;
  if (sections.contents && data.contents?.length) next.contents = data.contents;
  if (sections.exercises && data.exercises?.length) next.exercises = data.exercises;
  if (sections.flashcards && data.flashcards?.length) next.flashcards = data.flashcards;
  if (sections.subjects || sections.contents) {
    next.tasks = data.tasks;
    next.studyPlan = data.studyPlan;
  }
  // 0.5.2.6: mapas mentais e relações acompanham o pacote; referências a materiais
  // desmarcados são retiradas (nunca redirecionadas para outro item).
  if (data.mindMaps?.length) next.mindMaps = data.mindMaps;
  if (data.relations?.length) next.relations = data.relations;
  return pruneDanglingRefs(next);
}

export function AiImportPanel() {
  const toast = useToast();
  const [modeId, setModeId] = useState<GenerationMode>("full_subject");
  const [vars, setVars] = useState({
    nivel: "intermediário",
    quantidade: "8",
    assuntos: "",
    data_alvo: "",
    lista_conteudos: "",
    material: "",
  });
  const [packMaterials, setPackMaterials] = useState<PackMaterial[]>(
    PACK_MATERIALS.map((m) => m.id),
  );
  const [placement, setPlacement] = useState<DestinationPlacement>("existing_course");
  const [courseId, setCourseId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [contentId, setContentId] = useState("");

  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [contents, setContents] = useState<Content[]>([]);

  const [importText, setImportText] = useState("");
  const importInProgress = useRef(false);
  const [importBusy, setImportBusy] = useState(false);
  const [source, setSource] = useState("claude");
  const [preview, setPreview] = useState<{
    summary: ReturnType<typeof summarizeAtlasPayload>;
    payload: AtlasAiPayload;
    tree: string[];
  } | null>(null);
  const [previewDest, setPreviewDest] = useState<AiDestination | null>(null);
  const [sections, setSections] = useState<ImportSections>({
    courses: true,
    subjects: true,
    contents: true,
    exercises: true,
    flashcards: true,
  });
  const [copied, setCopied] = useState(false);

  const mode = GENERATION_MODES.find((m) => m.id === modeId) ?? GENERATION_MODES[0];
  const levels = destinationLevelsForMode(modeId);

  useEffect(() => {
    void api.listCourses().then(setCourses);
  }, []);

  useEffect(() => {
    const allowed = levels.placements;
    if (!allowed.includes(placement)) {
      setPlacement(allowed[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeId]);

  useEffect(() => {
    if (!courseId) {
      setSubjects([]);
      return;
    }
    void api.listSubjects(courseId).then(setSubjects);
  }, [courseId]);

  useEffect(() => {
    if (!subjectId) {
      setUnits([]);
      setContents([]);
      return;
    }
    void (async () => {
      setUnits(await api.listUnits(subjectId));
      setContents(await api.listContents(subjectId));
    })();
  }, [subjectId]);

  const destination: AiDestination = useMemo(() => {
    const course = courses.find((c) => c.id === courseId);
    const subject = subjects.find((s) => s.id === subjectId);
    const unit = units.find((u) => u.id === unitId);
    const content = contents.find((c) => c.id === contentId);
    return {
      placement,
      courseId: course?.id,
      courseName:
        placement === "new_course"
          ? vars.assuntos || "Novo curso"
          : placement === "independent_subject"
            ? "Estudos pessoais"
            : course?.name,
      subjectId: subject?.id,
      subjectName: subject?.name,
      unitId: unit?.id || undefined,
      unitName: unit?.name,
      contentId: content?.id,
      contentTitle: content?.title,
    };
  }, [
    placement,
    courseId,
    subjectId,
    unitId,
    contentId,
    courses,
    subjects,
    units,
    contents,
    vars.assuntos,
  ]);

  const filledPrompt = useMemo(
    () =>
      buildAtlasPrompt({
        mode: modeId,
        vars,
        destination,
        packMaterials: modeId === "full_study_pack" ? packMaterials : undefined,
      }),
    [modeId, vars, destination, packMaterials],
  );

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.push("Copiado para a área de transferência");
    setTimeout(() => setCopied(false), 1500);
  };

  const runImportOperation = async (operation: () => Promise<void>) => {
    if (importInProgress.current) return;
    importInProgress.current = true;
    setImportBusy(true);
    try {
      await operation();
    } catch (error) {
      toast.push(errorMessage(error, "Não foi possível concluir a importação."), "error");
    } finally {
      importInProgress.current = false;
      setImportBusy(false);
    }
  };

  const validateAndPreview = () => runImportOperation(async () => {
    setPreview(null);
    let parsedJson: unknown;
    let latexRepaired = false;
    try {
      const trimmed = importText.trim();
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
      // 0.5.3: LaTeX com barra única (`"\lim"`, `"\sqrt"`) deixava o JSON inválido.
      const parsedText = parseJsonWithLatex(fenced ? fenced[1] : trimmed);
      parsedJson = parsedText.value;
      latexRepaired = parsedText.repaired;
    } catch {
      toast.push("JSON inválido. Cole um objeto atlas-ai-v1.", "error");
      return;
    }
    const parsed = parseAtlasPayload(parsedJson);
    if (!parsed.ok) {
      toast.push(parsed.error, "error");
      return;
    }
    const dest = previewDest ?? destination;
    const payload: AtlasAiPayload = {
      ...parsed.data,
      destination: {
        ...parsed.data.destination,
        courseId: dest.courseId ?? parsed.data.destination?.courseId,
        courseName: dest.courseName ?? parsed.data.destination?.courseName,
        subjectId: dest.subjectId ?? parsed.data.destination?.subjectId,
        subjectName: dest.subjectName ?? parsed.data.destination?.subjectName,
        unitId: dest.unitId ?? parsed.data.destination?.unitId,
        unitName: dest.unitName ?? parsed.data.destination?.unitName,
        contentId: dest.contentId ?? parsed.data.destination?.contentId,
        contentTitle: dest.contentTitle ?? parsed.data.destination?.contentTitle,
        placement: dest.placement,
      },
    };
    await api.importAtlasPayload({
      source,
      promptTemplate: modeId,
      payload,
      apply: false,
      destination: dest,
    });
    setPreview({
      summary: summarizeAtlasPayload(payload),
      payload,
      tree: buildImportTree(payload),
    });
    setPreviewDest(dest);
    setSections({
      courses: modeId === "full_course",
      subjects: modeId === "full_course" || modeId === "full_subject",
      contents: true,
      exercises: true,
      flashcards: true,
    });
    toast.push(
      latexRepaired
        ? "Prévia pronta — fórmulas com barra invertida simples foram corrigidas. Revise o destino antes de importar"
        : "Prévia pronta — revise o destino antes de importar",
      "info",
    );
  });

  const applyImport = () => runImportOperation(async () => {
    if (!preview) return;
    const dest = previewDest ?? destination;
    const payload = filterPayload(preview.payload, sections);
    payload.destination = {
      ...payload.destination,
      courseId: dest.courseId,
      courseName: dest.courseName,
      subjectId: dest.subjectId,
      subjectName: dest.subjectName,
      unitId: dest.unitId,
      unitName: dest.unitName,
      contentId: dest.contentId,
      contentTitle: dest.contentTitle,
      placement: dest.placement,
    };
    const result = (await api.importAtlasPayload({
      source,
      promptTemplate: modeId,
      payload,
      apply: true,
      destination: dest,
      mergeMode: "append",
    })) as { created?: Record<string, number> };
    toast.push(
      `Importado no destino: ${formatDestinationPath(dest)} — ${result.created?.contents ?? 0} conteúdos, ${result.created?.exercises ?? 0} exercícios, ${result.created?.flashcards ?? 0} flashcards`,
    );
    setPreview(null);
    setPreviewDest(null);
    setImportText("");
  });

  const showCourseSelect =
    levels.needsCourse &&
    (placement === "existing_course" ||
      placement === "existing_subject" ||
      placement === "existing_unit" ||
      placement === "existing_content");
  const showSubjectSelect =
    (levels.needsSubject ||
      placement === "existing_subject" ||
      placement === "existing_unit" ||
      placement === "existing_content") &&
    placement !== "new_course" &&
    placement !== "independent_subject";
  const showUnitSelect =
    placement === "existing_unit" ||
    (placement === "existing_content" && levels.needsContent) ||
    (modeId === "content" && !!subjectId);
  const showContentSelect =
    levels.needsContent || placement === "existing_content";

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          Importar atlas-ai-v1 <HelpTip tutorialId="ai-hub" />
        </h2>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Escolha o que produzir e exatamente onde adicionar na sua biblioteca acadêmica.
        </p>
      </div>

      <section className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
        <h2 className="text-sm font-semibold">Como funciona</h2>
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
            Tutorial →
          </Link>
          <Link className="text-[var(--color-accent)]" to="/help/import">
            Formato de importação →
          </Link>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles size={16} /> Produção
          </div>

          <Field label="O que você quer produzir?">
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

          {modeId === "full_study_pack" && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">
                Materiais do pacote
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
                {PACK_MATERIALS.map((m) => (
                  <label key={m.id} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={packMaterials.includes(m.id)}
                      onChange={(e) =>
                        setPackMaterials((prev) =>
                          e.target.checked
                            ? [...prev, m.id]
                            : prev.filter((x) => x !== m.id),
                        )
                      }
                    />
                    {m.label}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-[var(--color-border-subtle)] pt-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <MapPin size={16} /> Adicionar em
            </div>
            <p className="mb-3 text-xs text-[var(--color-text-muted)]">{levels.hint}</p>

            {levels.placements.length > 1 && (
              <Field label="Como adicionar">
                <Select
                  value={placement}
                  onChange={(e) => setPlacement(e.target.value as DestinationPlacement)}
                >
                  {levels.placements.map((p) => (
                    <option key={p} value={p}>
                      {PLACEMENT_LABELS[p]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {showCourseSelect && (
                <Field label="Curso">
                  <Select
                    value={courseId}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setSubjectId("");
                      setUnitId("");
                      setContentId("");
                    }}
                  >
                    <option value="">Selecione…</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {showSubjectSelect && (
                <Field label="Disciplina">
                  <Select
                    value={subjectId}
                    onChange={(e) => {
                      setSubjectId(e.target.value);
                      setUnitId("");
                      setContentId("");
                    }}
                    disabled={!courseId}
                  >
                    <option value="">Selecione…</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {showUnitSelect && (
                <Field label="Unidade (opcional)">
                  <Select
                    value={unitId}
                    onChange={(e) => {
                      setUnitId(e.target.value);
                      setContentId("");
                    }}
                    disabled={!subjectId}
                  >
                    <option value="">Sem unidade / todas</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {showContentSelect && (
                <Field label="Conteúdo">
                  <Select
                    value={contentId}
                    onChange={(e) => setContentId(e.target.value)}
                    disabled={!subjectId}
                  >
                    <option value="">Selecione…</option>
                    {contents
                      .filter((c) => !unitId || c.unitId === unitId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                  </Select>
                </Field>
              )}
            </div>

            <div className="mt-3 rounded-lg bg-[var(--color-bg-soft)] px-3 py-2 text-sm">
              <span className="text-xs text-[var(--color-text-faint)]">Destino: </span>
              <span className="font-medium">{formatDestinationPath(destination)}</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nível">
              <Input
                value={vars.nivel}
                onChange={(e) => setVars({ ...vars, nivel: e.target.value })}
              />
            </Field>
            <Field label="Quantidade">
              <Input
                value={vars.quantidade}
                onChange={(e) => setVars({ ...vars, quantidade: e.target.value })}
              />
            </Field>
            <Field label="Assuntos / tema" className="sm:col-span-2">
              <Input
                value={vars.assuntos}
                onChange={(e) => setVars({ ...vars, assuntos: e.target.value })}
                placeholder="Ex.: Química — geometria molecular"
              />
            </Field>
            <Field label="Instruções personalizadas" className="sm:col-span-2">
              <Textarea
                value={vars.material}
                onChange={(e) => setVars({ ...vars, material: e.target.value })}
                placeholder="Detalhes extras para a IA…"
              />
            </Field>
          </div>

          <Textarea className="min-h-[200px] font-mono text-xs" value={filledPrompt} readOnly />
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
              className="min-h-[200px] font-mono text-xs"
              value={importText}
              disabled={importBusy}
              onChange={(e) => {
                setImportText(e.target.value);
                setPreview(null);
                setPreviewDest(null);
              }}
              placeholder="Cole aqui o pacote gerado pela IA…"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button disabled={importBusy} onClick={() => void validateAndPreview()}>Validar e pré-visualizar</Button>
            <Button variant="ghost" onClick={() => void copy(FORMAT_INSTRUCTIONS)}>
              Copiar instruções do formato
            </Button>
          </div>

          {preview && previewDest && (
            <div className="space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
              <div className="text-sm font-medium">Prévia da importação</div>
              <div className="rounded-md bg-[var(--color-accent-soft)] px-3 py-2 text-sm text-[var(--color-accent)]">
                Destino final: <strong>{formatDestinationPath(previewDest)}</strong>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Corrigir curso">
                  <Select
                    value={previewDest.courseId ?? ""}
                    onChange={(e) => {
                      const c = courses.find((x) => x.id === e.target.value);
                      setPreviewDest({
                        ...previewDest,
                        courseId: c?.id,
                        courseName: c?.name,
                        subjectId: undefined,
                        subjectName: undefined,
                        unitId: undefined,
                        unitName: undefined,
                        contentId: undefined,
                        contentTitle: undefined,
                      });
                      setCourseId(e.target.value);
                    }}
                  >
                    <option value="">—</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Corrigir disciplina">
                  <Select
                    value={previewDest.subjectId ?? ""}
                    onChange={async (e) => {
                      const sid = e.target.value;
                      const list = sid ? await api.listSubjects(previewDest.courseId) : [];
                      const s = list.find((x) => x.id === sid) ?? subjects.find((x) => x.id === sid);
                      setSubjects(list.length ? list : subjects);
                      setPreviewDest({
                        ...previewDest,
                        subjectId: s?.id,
                        subjectName: s?.name,
                        unitId: undefined,
                        unitName: undefined,
                        contentId: undefined,
                        contentTitle: undefined,
                      });
                      setSubjectId(sid);
                    }}
                  >
                    <option value="">—</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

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

              <ul className="max-h-40 space-y-0.5 overflow-auto rounded-md bg-[var(--color-bg-soft)] p-2 font-mono text-[11px]">
                {preview.tree.map((line) => {
                  const [, indent, rest] = /^(\s*)([\s\S]*)$/.exec(line) ?? ["", "", line];
                  return (
                    <li key={line} className="whitespace-pre text-[var(--color-text-muted)]">
                      {indent}
                      <MathText text={rest} />
                    </li>
                  );
                })}
              </ul>

              <ImportMathSamples payload={preview.payload} />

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
                      onChange={(e) => setSections({ ...sections, [key]: e.target.checked })}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <p className="text-xs text-[var(--color-text-muted)]">
                Materiais existentes não são sobrescritos automaticamente (modo acrescentar). O
                destino selecionado tem prioridade sobre nomes inventados pela IA.
              </p>

              <div className="flex gap-2">
                <Button variant="primary" disabled={importBusy} onClick={() => void applyImport()}>
                  Confirmar importação
                </Button>
                <Button disabled={importBusy} onClick={() => setPreview(null)}>Descartar</Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Primeiros parágrafos de um texto (amostra curta, sem cortar uma fórmula de bloco no meio). */
function excerpt(md: string | undefined, maxChars = 700): string {
  const text = (md ?? "").trim();
  if (text.length <= maxChars) return text;
  const paras = text.split(/\n\s*\n/);
  let out = "";
  for (const p of paras) {
    if (out && out.length + p.length > maxChars) break;
    out += (out ? "\n\n" : "") + p;
  }
  return out.length > maxChars * 2 ? `${out.slice(0, maxChars)}…` : `${out}\n\n…`;
}

/**
 * Amostra renderizada do material (0.5.3): o estudante confere as fórmulas antes de importar, com
 * o mesmo renderizador usado nas telas de estudo.
 */
function ImportMathSamples({ payload }: { payload: AtlasAiPayload }) {
  const contents = [
    ...(payload.contents ?? []),
    ...(payload.subjects ?? []).flatMap((s) => [...(s.contents ?? []), ...(s.units ?? []).flatMap((u) => u.contents ?? [])]),
    ...(payload.courses ?? []).flatMap((c) =>
      (c.subjects ?? []).flatMap((s) => [...(s.contents ?? []), ...(s.units ?? []).flatMap((u) => u.contents ?? [])]),
    ),
  ];
  const content = contents.find((c) => c.notesMd || c.summaryMd || c.formulasMd || c.examplesMd);
  const exercise = payload.exercises?.[0];
  const card = payload.flashcards?.[0];
  const samples: { label: string; md: string }[] = [];
  if (content) {
    const md = content.formulasMd || content.summaryMd || content.notesMd || content.examplesMd;
    samples.push({ label: `Conteúdo: ${content.title}`, md: excerpt(md) });
  }
  if (exercise) {
    const opts = (exercise.options ?? []).map((o, i) => `${String.fromCharCode(65 + i)}) ${o.text}`).join("\n\n");
    samples.push({ label: `Exercício: ${exercise.title}`, md: excerpt(exercise.stemMd) + (opts ? `\n\n${opts}` : "") });
  }
  if (card) samples.push({ label: "Flashcard", md: `${excerpt(card.frontMd, 300)}\n\n---\n\n${excerpt(card.backMd, 300)}` });
  if (!samples.length) return null;
  return (
    <details className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-soft)] p-2 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-[var(--color-text-muted)]">
        Amostra do material (confira as fórmulas antes de importar)
      </summary>
      <div className="mt-2 max-h-72 space-y-3 overflow-auto">
        {samples.map((sample) => (
          <div key={sample.label} className="rounded-md bg-[var(--color-bg-elevated)] p-2">
            <div className="mb-1 text-xs font-semibold text-[var(--color-text-faint)]">
              <MathText text={sample.label} />
            </div>
            <Markdown content={sample.md} />
          </div>
        ))}
      </div>
    </details>
  );
}
