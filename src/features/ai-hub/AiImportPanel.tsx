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
import { parsePastedAtlasJson } from "@/domain/atlasPaste";
import { Markdown } from "@/components/Markdown";
import { MathText } from "@/components/SafeMarkdown";
import { pruneDanglingRefs } from "@/domain/atlasRefs";
import type { Content, Course, Semester, Subject, Unit } from "@/types/models";
import { HelpTip } from "@/features/help/HelpTip";
import {
  QUANTITY_MODE_LABELS,
  SELECTION_MODE_LABELS,
  applySelectionToRaw,
  contentsInScope,
  distributeExercises,
  effectiveSelection,
  parseQuantity,
  selectionRefs,
  selectionLimitMessage,
  toggleSelection,
  totalOf,
  type ContentSelectionMode,
  type QuantityMode,
} from "@/domain/exerciseSelection";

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
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semesterId, setSemesterId] = useState("");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  // 0.6.0: exercícios a partir de um, vários ou todos os conteúdos.
  const [selectionMode, setSelectionMode] = useState<ContentSelectionMode>("single");
  const [picked, setPicked] = useState<string[]>([]);
  const [quantityMode, setQuantityMode] = useState<QuantityMode>("total");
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
  const isExerciseMode = modeId === "exercises_only";
  const scope = useMemo(
    () => contentsInScope(contents, unitId || undefined, units.map((u) => u.id)),
    [contents, unitId, units],
  );
  const selectedIds = useMemo(
    () => (isExerciseMode ? effectiveSelection(selectionMode, scope, picked, contentId) : []),
    [isExerciseMode, selectionMode, scope, picked, contentId],
  );
  const refs = useMemo(() => selectionRefs(selectedIds, scope), [selectedIds, scope]);
  const selectionLimitError = isExerciseMode ? selectionLimitMessage(refs.length) : null;
  const distribution = useMemo(
    () => distributeExercises(parseQuantity(vars.quantidade), refs, quantityMode),
    [vars.quantidade, refs, quantityMode],
  );
  const visibleSubjects = semesterId ? subjects.filter((s) => s.semesterId === semesterId) : subjects;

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
    setSemesterId("");
    if (!courseId) {
      setSubjects([]);
      setSemesters([]);
      return;
    }
    void api.listSubjects(courseId).then(setSubjects);
    void api
      .listSemesters(courseId)
      .then((list) => setSemesters(list.filter((s) => !s.archived)))
      .catch(() => setSemesters([]));
  }, [courseId]);

  useEffect(() => {
    setPicked([]);
  }, [subjectId, unitId]);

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
    if (isExerciseMode) {
      // Um conteúdo: o caminho de sempre (contentId). Vários/todos: seleção com referências sel-N.
      const single = refs.length === 1 ? contents.find((c) => c.id === refs[0].contentId) : undefined;
      return {
        placement: single ? "existing_content" : unit ? "existing_unit" : "existing_subject",
        courseId: course?.id,
        courseName: course?.name,
        subjectId: subject?.id,
        subjectName: subject?.name,
        unitId: unit?.id || undefined,
        unitName: unit?.name,
        contentId: single?.id,
        contentTitle: single?.title,
        contents: refs.length > 1 ? refs : undefined,
      };
    }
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
    isExerciseMode,
    refs,
  ]);

  const filledPrompt = useMemo(
    () =>
      buildAtlasPrompt({
        mode: modeId,
        vars,
        destination,
        packMaterials: modeId === "full_study_pack" ? packMaterials : undefined,
        selection: isExerciseMode ? { scope, quantityMode } : undefined,
      }),
    [modeId, vars, destination, packMaterials, isExerciseMode, scope, quantityMode],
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
      // 0.5.3: LaTeX com barra única (`"\lim"`, `"\sqrt"`) deixava o JSON inválido.
      // 0.5.4.1 (ATL-062): blocos ``` dentro das strings não cortam mais o JSON colado.
      const parsedText = parsePastedAtlasJson(importText);
      parsedJson = parsedText.value;
      latexRepaired = parsedText.repaired;
    } catch {
      toast.push("JSON inválido. Cole um objeto atlas-ai-v1.", "error");
      return;
    }
    const dest = previewDest ?? destination;
    // 0.6.0: a seleção de conteúdos (com IDs reais) vem da tela, nunca do que a IA ecoou.
    const withSelection = applySelectionToRaw(parsedJson, dest.contents ?? []);
    if (!withSelection.ok) {
      toast.push(withSelection.error, "error");
      return;
    }
    const parsed = parseAtlasPayload(withSelection.value);
    if (!parsed.ok) {
      toast.push(parsed.error, "error");
      return;
    }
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
        // Com vários conteúdos selecionados, um contentId ecoado pela IA nunca fixa o destino.
        contentId: dest.contents?.length ? undefined : dest.contentId ?? parsed.data.destination?.contentId,
        contentTitle: dest.contents?.length ? undefined : dest.contentTitle ?? parsed.data.destination?.contentTitle,
        placement: dest.placement,
        contents: dest.contents?.length ? dest.contents : undefined,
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
      contents: dest.contents?.length ? dest.contents : undefined,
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
    (isExerciseMode && !!subjectId) ||
    placement === "existing_unit" ||
    (placement === "existing_content" && levels.needsContent) ||
    (modeId === "content" && !!subjectId);
  const showContentSelect =
    !isExerciseMode && (levels.needsContent || placement === "existing_content");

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

            {levels.placements.length > 1 && !isExerciseMode && (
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
              {showSubjectSelect && semesters.length > 0 && (
                <Field label="Semestre (opcional)">
                  <Select
                    value={semesterId}
                    onChange={(e) => {
                      setSemesterId(e.target.value);
                      setSubjectId("");
                      setUnitId("");
                      setContentId("");
                    }}
                  >
                    <option value="">Todos os semestres</option>
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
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
                    {visibleSubjects.map((s) => (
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

            {isExerciseMode && subjectId && (
              <ContentSelection
                scope={scope}
                mode={selectionMode}
                onModeChange={(m) => {
                  setSelectionMode(m);
                  if (m !== "single") setContentId("");
                }}
                singleId={contentId}
                onSingleChange={setContentId}
                picked={picked}
                onToggle={(id) => setPicked((prev) => toggleSelection(prev, id))}
                onSelectAll={() => setPicked(scope.map((c) => c.id))}
                onClearAll={() => setPicked([])}
                quantityMode={quantityMode}
                onQuantityModeChange={setQuantityMode}
                quantity={parseQuantity(vars.quantidade)}
                selectedCount={refs.length}
                distribution={refs.map((r) => ({ ...r, count: distribution.get(r.ref) ?? 0 }))}
                total={totalOf(distribution)}
              />
            )}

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
            <Field label={isExerciseMode && refs.length > 1 ? (quantityMode === "total" ? "Quantidade (total da sessão)" : "Quantidade (por conteúdo)") : "Quantidade"}>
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
          {selectionLimitError && (
            <p role="alert" className="text-sm text-[var(--color-danger,#c53030)]">
              {selectionLimitError}
            </p>
          )}
          <Button variant="primary" disabled={!!selectionLimitError} onClick={() => void copy(filledPrompt)}>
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
                        contents: undefined,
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
                        contents: undefined,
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

/**
 * 0.6.0 — etapa de conteúdos da geração de exercícios: um, vários ou todos os conteúdos da
 * disciplina/unidade escolhida, com a distribuição prevista.
 */
function ContentSelection(props: {
  scope: Content[];
  mode: ContentSelectionMode;
  onModeChange: (m: ContentSelectionMode) => void;
  singleId: string;
  onSingleChange: (id: string) => void;
  picked: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  quantityMode: QuantityMode;
  onQuantityModeChange: (m: QuantityMode) => void;
  quantity: number;
  selectedCount: number;
  distribution: { ref: string; title: string; count: number }[];
  total: number;
}) {
  const { scope, mode } = props;
  if (!scope.length) {
    return (
      <p className="mt-3 rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
        Ainda não há conteúdos aqui. Os exercícios serão associados só à disciplina (ou à unidade) escolhida.
      </p>
    );
  }
  const pickedSet = new Set(props.picked);
  const tooFew = props.selectedCount > 1 && props.quantityMode === "total" && props.quantity < props.selectedCount;
  return (
    <fieldset className="mt-3 space-y-3 rounded-lg border border-[var(--color-border-subtle)] p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-faint)]">Conteúdos</legend>
      <div role="radiogroup" aria-label="Quais conteúdos" className="flex flex-wrap gap-3 text-sm">
        {(Object.keys(SELECTION_MODE_LABELS) as ContentSelectionMode[]).map((m) => (
          <label key={m} className="inline-flex items-center gap-1.5">
            <input type="radio" name="content-selection-mode" checked={mode === m} onChange={() => props.onModeChange(m)} />
            {SELECTION_MODE_LABELS[m]}
          </label>
        ))}
      </div>

      {mode === "single" && (
        <Field label="Conteúdo">
          <Select value={props.singleId} onChange={(e) => props.onSingleChange(e.target.value)}>
            <option value="">Selecione…</option>
            {scope.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {mode !== "single" && (
        <div className="space-y-2">
          {mode === "multiple" && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" type="button" onClick={props.onSelectAll}>
                Selecionar todos
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={props.onClearAll} disabled={!props.picked.length}>
                Desmarcar todos
              </Button>
            </div>
          )}
          <ul className="max-h-48 space-y-1 overflow-auto text-sm" aria-label="Conteúdos disponíveis">
            {scope.map((c) => (
              <li key={c.id}>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={mode === "all" || pickedSet.has(c.id)}
                    disabled={mode === "all"}
                    onChange={() => props.onToggle(c.id)}
                  />
                  <MathText text={c.title} />
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[var(--color-text-muted)]" aria-live="polite">
            {props.selectedCount} de {scope.length} conteúdo(s) selecionado(s)
          </p>
        </div>
      )}

      {props.selectedCount > 1 && (
        <div className="space-y-2">
          <div role="radiogroup" aria-label="Como contar a quantidade" className="flex flex-wrap gap-3 text-sm">
            {(Object.keys(QUANTITY_MODE_LABELS) as QuantityMode[]).map((m) => (
              <label key={m} className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="quantity-mode"
                  checked={props.quantityMode === m}
                  onChange={() => props.onQuantityModeChange(m)}
                />
                {QUANTITY_MODE_LABELS[m]}
              </label>
            ))}
          </div>
          <div className="rounded-md bg-[var(--color-bg-soft)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
            <div className="mb-1 font-medium text-[var(--color-text)]">Distribuição prevista: {props.total} exercício(s)</div>
            <ul className="space-y-0.5">
              {props.distribution.map((d) => (
                <li key={d.ref}>
                  <MathText text={d.title} /> — {d.count}
                </li>
              ))}
            </ul>
            {tooFew && (
              <p className="mt-1 text-[var(--color-warning,#b7791f)]">
                A quantidade é menor que o número de conteúdos: alguns ficarão sem exercício próprio.
              </p>
            )}
          </div>
        </div>
      )}
    </fieldset>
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
