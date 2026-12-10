// apps/mixtape/src/components/earthlab/course-blank-page/CourseBlankPageWorkArea.tsx
//
// Slice 1 of the blank-page course surface (puddlejump
// zz/plan-course-blank-page-surface-2026-12-01.md). Additive pilot: a command
// field upper left (/cou, /cou <text>, /cou new <title>), the course list or the
// selected course in the middle, and the scaffold outline with readiness in the
// right third. The record is the source of truth; the markdown is its preview.
// Slice 2: modules live in the record (/module, the prompt line, editable cards)
// and the ignored set is stored on the course.
// Import: /import opens a panel to paste or load a scaffold (.md), check its plan, and apply it
// (core: POST .../courses/import). Re-import = "Delete course" (confirm), then apply again.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Box, Button, Heading, HStack, Input, Text, Textarea, VStack } from "@chakra-ui/react";
import { useDissolve } from "@mixtape/ui/dissolve";
import { FocusPane, FocusPanes } from "@/components/common/FocusPanes";
import { openCompanion, type FocusLayout } from "@/components/common/focusPaneLayout";
import {
  createCourse,
  createCourseModule,
  deleteCourse,
  deleteCourseModule,
  fetchCourseModules,
  fetchGroupCourses,
  importCourse,
  updateCourseModule,
  previewCourse,
  updateCourse,
  type CourseListItem,
  type CourseModule,
  type CourseImportResult,
  type CourseModuleFields,
  type CoursePreview,
} from "@mixtape/api/clients/earthlab/earthlabApi";
import { CoursePreviewPane } from "./CoursePreviewPane";
import { CourseInterviewOutline } from "./CourseInterviewOutline";
import { PacketEditor } from "./PacketEditor";
import { CourseInterviewPanel } from "./CourseInterviewPanel";
import { NO_PROGRESS, sameProgress, type InterviewProgress } from "./interviewChoices";
import { useCourseInterview } from "./useCourseInterview";
import { useInterviewChanges } from "./useInterviewChanges";
import { parseCourseCommand } from "./parseCourseCommand";

const LEVEL_COLOR = { red: "red", yellow: "orange", green: "green" } as const;
const OPTIONAL_RE = /optional '([a-z_]+)' is empty and not in ignored/;

function errorText(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
  return detail || fallback;
}

function ModuleCard({
  module: m, open, onToggle, onSave, onDelete,
}: {
  module: CourseModule;
  open: boolean;
  onToggle: () => void;
  onSave: (fields: CourseModuleFields) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(m.title);
  const [summary, setSummary] = useState(m.summary ?? "");
  const [audience, setAudience] = useState(m.audience ?? "");
  const [span, setSpan] = useState(m.span ?? "");
  const [hours, setHours] = useState(m.effort_hours != null ? String(m.effort_hours) : "");
  const [expectations, setExpectations] = useState((m.expectations ?? []).join("\n"));

  return (
    <Box className="cbp-module" border="1px solid" borderColor="border.muted" borderRadius="md" p={3}>
      <HStack justify="space-between" as="button" w="100%" textAlign="left" onClick={onToggle}>
        <Text fontWeight="600">{m.title}</Text>
        <Text fontSize="xs" color="fg.muted">{open ? "close" : m.summary ? m.summary.slice(0, 48) : "add details"}</Text>
      </HStack>
      {open && (
        <VStack align="stretch" gap={2} mt={3}>
          <Input size="sm" aria-label="Module title" value={title} onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== m.title && onSave({ title })} />
          <Textarea size="sm" aria-label="Module summary" placeholder="Summary: what this module is about"
            value={summary} onChange={(e) => setSummary(e.target.value)}
            onBlur={() => summary !== (m.summary ?? "") && onSave({ summary })} />
          <Input size="sm" aria-label="Module audience" placeholder="Audience"
            value={audience} onChange={(e) => setAudience(e.target.value)}
            onBlur={() => audience !== (m.audience ?? "") && onSave({ audience })} />
          <Textarea size="sm" aria-label="Module learning objectives" placeholder="Learning objectives, one per line (“Likely able to …”)"
            value={expectations} onChange={(e) => setExpectations(e.target.value)}
            onBlur={() => {
              const list = expectations.split("\n").map((l) => l.trim()).filter(Boolean);
              if (list.join("\n") !== (m.expectations ?? []).join("\n")) onSave({ expectations: list });
            }} />
          <HStack gap={2}>
            <Input size="sm" aria-label="Module span" placeholder="Span, e.g. 1 week"
              value={span} onChange={(e) => setSpan(e.target.value)}
              onBlur={() => span !== (m.span ?? "") && onSave({ span })} />
            <Input size="sm" aria-label="Module effort hours" placeholder="Hours" inputMode="decimal" maxW="100px"
              value={hours} onChange={(e) => setHours(e.target.value)}
              onBlur={() => {
                const n = hours.trim() === "" ? null : Number(hours);
                if (n !== null && Number.isNaN(n)) return;
                if (n !== (m.effort_hours ?? null)) onSave({ effort_hours: n });
              }} />
          </HStack>
          <Button size="2xs" variant="ghost" colorPalette="red" alignSelf="flex-start" onClick={onDelete}>
            Delete module
          </Button>
        </VStack>
      )}
    </Box>
  );
}

export function CourseBlankPageWorkArea({ groupSlug }: { groupSlug: string }) {
  const [input, setInput] = useState("");
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [selected, setSelected] = useState<CourseListItem | null>(null);
  // The Course's interview (build plan §11): shared by the interview panel (left) and the middle lane. In
  // Phase 1 the middle lane shows only the Outline; in Phase 2 (Prep) the Outline is collapsed above the Readiness.
  const { interview, setInterview, error: interviewError } = useCourseInterview(groupSlug, selected?.slug ?? null);
  const [interviewProgress, setInterviewProgress] = useState<InterviewProgress>(NO_PROGRESS);
  const onInterviewProgress = useCallback(
    (p: InterviewProgress) => setInterviewProgress((prev) => (sameProgress(prev, p) ? prev : p)),
    [],
  );
  const interviewOnly = !!interview?.enabled && interview.phase === "interview";
  // What the interview agent has changed in its own copy (build plan D2); reloaded when a reply finishes.
  const [changesVersion, setChangesVersion] = useState(0);
  const onInterviewTurnDone = useCallback(() => setChangesVersion((v) => v + 1), []);
  const interviewChanges = useInterviewChanges(
    groupSlug, selected?.slug ?? null, !!interview?.enabled && !!interview.dialogue, changesVersion);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [openModule, setOpenModule] = useState<string | null>(null);
  const [modulesVersion, setModulesVersion] = useState(0);
  const [preview, setPreview] = useState<CoursePreview | null>(null);
  const [busy, setBusy] = useState(false);
  // The description is edited in a big field until submitted, then shown read-only.
  const [editingBody, setEditingBody] = useState(true);
  const [modulePromptDismissed, setModulePromptDismissed] = useState(false);
  // True after "yes" to the module prompt: the next line typed is a module title.
  const [moduleMode, setModuleMode] = useState(false);
  const [importMode, setImportMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [importText, setImportText] = useState("");
  const [importResult, setImportResult] = useState<CourseImportResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  // Which panes have the width: Edit (85%), Readiness (the middle, a companion that opens beside
  // whatever is primary), Preview (far right). Numbers and transitions: components/common/focusPaneLayout.ts.
  const [layout, setLayout] = useState<FocusLayout>({ primary: "edit", companion: null });
  const { dissolving, transitionDuration, dissolveTo } = useDissolve({ regionKey: "course-blank-page" });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const command = useMemo(() => parseCourseCommand(input), [input]);
  const filterText = command.kind === "filter" ? command.text : "";
  const listing = command.kind === "list" || command.kind === "filter";

  // List and filter as the command is typed (debounced). Nothing else fetches.
  useEffect(() => {
    if (!listing && courses.length > 0) return;
    let cancelled = false;
    const t = setTimeout(() => {
      fetchGroupCourses(groupSlug, filterText || undefined)
        .then((rows) => { if (!cancelled) setCourses(rows); })
        .catch(() => { if (!cancelled) setError("Could not load courses."); });
    }, 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [groupSlug, filterText, listing]); // eslint-disable-line react-hooks/exhaustive-deps

  const courseIgnored = selected?.ignored ?? [];

  useEffect(() => { if (importResult) setLayout((l) => openCompanion(l, "readiness")); }, [importResult]);

  const refreshPreview = useCallback(async (course: CourseListItem, ign: string[]) => {
    try {
      setPreview(await previewCourse(groupSlug, course.slug, ign));
    } catch {
      setPreview(null);
    }
  }, [groupSlug]);

  // Preview follows the saved record and the ignored set.
  useEffect(() => {
    if (selected) void refreshPreview(selected, courseIgnored);
    else setPreview(null);
  }, [selected, courseIgnored.join("|"), modulesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Modules follow the selected course.
  useEffect(() => {
    if (!selected) { setModules([]); return; }
    let cancelled = false;
    fetchCourseModules(groupSlug, selected.slug)
      .then((rows) => { if (!cancelled) setModules(rows); })
      .catch(() => { if (!cancelled) setError("Could not load modules."); });
    return () => { cancelled = true; };
  }, [groupSlug, selected?.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced autosave of title and description.
  useEffect(() => {
    if (!selected) return;
    if (draftTitle === selected.title && draftBody === (selected.body ?? "")) return;
    setSaved("saving");
    const t = setTimeout(async () => {
      try {
        await updateCourse(groupSlug, selected.slug, { title: draftTitle, body: draftBody });
        const next = { ...selected, title: draftTitle, body: draftBody };
        setSelected(next);
        setCourses((rows) => rows.map((c) => (c.id === next.id ? next : c)));
        setSaved("saved");
      } catch {
        setError("Could not save. Your text is still here; try again.");
        setSaved("idle");
      }
    }, 800);
    return () => clearTimeout(t);
  }, [draftTitle, draftBody]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (course: CourseListItem) =>
    dissolveTo(() => {
      setImportMode(false);
      setSelected(course);
      setDraftTitle(course.title);
      setDraftBody(course.body ?? "");
      setEditingBody(!(course.body ?? "").trim());
      setModulePromptDismissed(false);
      setModuleMode(false);
      setOpenModule(null);
      setSaved("idle");
      setError(null);
    });

  // Save the description now and collapse it to a read-only view.
  const submitBody = async () => {
    if (!selected || !draftBody.trim()) return;
    setSaved("saving");
    try {
      await updateCourse(groupSlug, selected.slug, { title: draftTitle, body: draftBody });
      const next = { ...selected, title: draftTitle, body: draftBody };
      setSelected(next);
      setCourses((rows) => rows.map((c) => (c.id === next.id ? next : c)));
      setSaved("saved");
      setEditingBody(false);
      inputRef.current?.focus();
    } catch {
      setError("Could not save. Your text is still here; try again.");
      setSaved("idle");
    }
  };

  const close = () => dissolveTo(() => { setSelected(null); setPreview(null); setConfirmDelete(false); });

  const removeCourse = async () => {
    if (!selected) return;
    try {
      await deleteCourse(groupSlug, selected.slug);
      const gone = selected.id;
      setCourses((rows) => rows.filter((c) => c.id !== gone));
      close();
    } catch {
      setError("Could not delete the course.");
      setConfirmDelete(false);
    }
  };

  const startImport = () =>
    dissolveTo(() => { setSelected(null); setPreview(null); setImportMode(true); setImportResult(null); setError(null); });

  const loadImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImportText(await file.text());
    setImportResult(null);
  };

  // Check shows the plan and writes nothing; apply creates the draft course and its modules.
  const runImport = async (apply: boolean) => {
    if (!importText.trim() || importBusy) return;
    setImportBusy(true);
    setError(null);
    try {
      const result = await importCourse(groupSlug, importText, apply);
      if (apply && result.course) {
        setCourses((rows) => [result.course as CourseListItem, ...rows]);
        setImportText("");
        setImportResult(null);
        open(result.course as CourseListItem);
      } else {
        setImportResult(result);
        if (result.error) setError(result.error);
      }
    } catch (err) {
      setError(errorText(err, "Could not read that scaffold."));
    } finally {
      setImportBusy(false);
    }
  };

  const canApply = !!importResult && !importResult.error && importResult.state !== "red"
    && !importResult.exists.some((e) => e.includes("already exists"));

  const MODULE_RE = /^\/mod(?:ule)?\b\s*(.*)$/i;
  const YES_RE = /^(y|yes|yep|sure|ok|okay|add|add one)$/i;
  const NO_RE = /^(n|no|nope|not now|later|skip)$/i;

  const submitModule = async (title: string) => {
    if (!selected) return;
    if (!title) { setError("Give the module a title: /module Foundations"); return; }
    try {
      const created = await createCourseModule(groupSlug, selected.slug, { title });
      setModules((rows) => [...rows, created]);
      setOpenModule(created.id);
      setModulesVersion((v) => v + 1);
    } catch (err) {
      setError(errorText(err, "Could not add the module."));
    }
  };

  const saveModule = async (id: string, fields: CourseModuleFields) => {
    if (!selected) return;
    try {
      const next = await updateCourseModule(groupSlug, selected.slug, id, fields);
      setModules((rows) => rows.map((m) => (m.id === id ? next : m)));
      setModulesVersion((v) => v + 1);
    } catch (err) {
      setError(errorText(err, "Could not save the module."));
    }
  };

  const removeModule = async (id: string) => {
    if (!selected) return;
    try {
      await deleteCourseModule(groupSlug, selected.slug, id);
      setModules((rows) => rows.filter((m) => m.id !== id));
      setModulesVersion((v) => v + 1);
    } catch {
      setError("Could not delete the module.");
    }
  };

  const submit = async () => {
    setError(null);
    const text = input.trim();
    if (selected && command.kind === "none") {
      const m = MODULE_RE.exec(text);
      if (m) { setInput(""); void submitModule(m[1].trim()); return; }
      if (moduleMode && text) { setInput(""); setModuleMode(false); void submitModule(text); return; }
      if (bodySaved && !modulePromptDismissed) {
        if (YES_RE.test(text)) { setInput(""); setModuleMode(true); return; }
        if (NO_RE.test(text)) { setInput(""); setModulePromptDismissed(true); return; }
      }
    }
    if (command.kind === "import") { setInput(""); startImport(); return; }
    if (command.kind !== "new" || busy) return;
    setBusy(true);
    try {
      const created = await createCourse(groupSlug, { title: command.title, status: "draft" });
      setCourses((rows) => [created, ...rows]);
      setInput("");
      open(created);
    } catch (err) {
      setError(errorText(err, "Could not create the course."));
    } finally {
      setBusy(false);
    }
  };

  const toggleIgnore = async (key: string) => {
    if (!selected) return;
    const cur = selected.ignored ?? [];
    const nextIgnored = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    try {
      await updateCourse(groupSlug, selected.slug, { ignored: nextIgnored });
      const next = { ...selected, ignored: nextIgnored };
      setSelected(next);
      setCourses((rows) => rows.map((c) => (c.id === next.id ? next : c)));
    } catch {
      setError("Could not save that choice.");
    }
  };

  const bodySaved = !!selected && !editingBody && !!(selected.body ?? "").trim();
  const hint =
    command.kind === "none" && moduleMode ? "What is the first module called? Type its title and press Enter."
    : command.kind === "none" && selected && editingBody ? "Describe the course, then press the green check (or Ctrl/Cmd+Enter)."
    : command.kind === "none" && bodySaved && !modulePromptDismissed
      ? "Modules are a common way to organize course material. Would you like to add one now? Type yes or no, or /module <title>."
    : command.kind === "import" ? "Enter opens the import panel: paste or load a scaffold, check it, apply it."
    : command.kind === "new" ? `Enter creates a draft course “${command.title}”`
    : command.kind === "new-missing-title" ? "Give it a title: /cou new Knowledge Building"
    : command.kind === "filter" ? `Courses matching “${command.text}”`
    : command.kind === "list" ? "All courses. /cou new <title> creates one; /cou <text> filters."
    : "Type /cou to list, /cou <text> to filter, /cou new <title> to start a course, /import to bring in a scaffold.";

  // What the narrow strips show: the editor's weeks as numbers, the preview's open findings.
  const stripFindings = importMode && !selected ? importResult : preview;
  const openFindings = stripFindings ? stripFindings.findings.filter((f) => f.level !== "green").length : 0;
  const sideways = { writingMode: "vertical-rl", transform: "rotate(180deg)" } as const;
  const editRail = (
    <>
      <Text fontSize="sm" style={sideways}>Edit</Text>
      {selected && modules.map((m, i) => <Badge key={m.id} size="xs" variant="subtle">{i + 1}</Badge>)}
    </>
  );
  const readinessStrip = (
    <>
      <Text fontSize="sm" style={sideways}>Readiness</Text>
      {stripFindings && <Badge size="xs" colorPalette={LEVEL_COLOR[stripFindings.state]}>{openFindings}</Badge>}
    </>
  );

  return (
    <FocusPanes layout={layout} onLayout={setLayout} companionId="readiness" homeId="edit" h="calc(100vh - 200px)" minH="480px">
      <FocusPane id="edit" label="Edit" collapsed={editRail}>
      <Box className="cbp-main" flex="1" minW="0" minH="0" overflowY="auto" pr={1} opacity={dissolving ? 0 : 1} transition={`opacity ${transitionDuration} ease`}>
        <Box className="cbp-input" position="sticky" top={0} zIndex={2} bg="bg" pb={3}
          _after={{ content: '""', position: "absolute", left: 0, right: 0, bottom: -4, h: 4,
            bgGradient: "to-b", gradientFrom: "bg", gradientTo: "transparent", pointerEvents: "none" }}>
        <Input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submit(); } }}
          placeholder={
            selected && moduleMode ? "Module title, e.g. Foundations"
            : selected && bodySaved ? "/module Foundations"
            : "/cou new Knowledge Building"
          }
          aria-label="Course command"
          size="sm"
          mb={1}
        />
        <HStack mb={1} gap={2}>
          <Text fontSize="xs" color="fg.muted" flex="1">{hint}</Text>
          {command.kind === "none" && bodySaved && !modulePromptDismissed && (
            <Button size="2xs" variant="ghost" onClick={() => setModulePromptDismissed(true)}>Not now</Button>
          )}
        </HStack>
        {error && <Text fontSize="xs" color="red.500">{error}</Text>}
        </Box>

        {importMode && !selected && !listing ? (
          <VStack align="stretch" gap={3} className="cbp-import">
            <Heading size="sm">Import a course scaffold</Heading>
            <Text fontSize="xs" color="fg.muted">
              Paste a scaffold (markdown) or load a .md file, then check it. Checking writes nothing. Apply creates a
              draft course and its modules for this group. To import the same course again, delete it first.
            </Text>
            <input
              type="file"
              accept=".md,text/markdown,text/plain"
              aria-label="Load a scaffold file"
              onChange={(e) => void loadImportFile(e.target.files?.[0])}
            />
            <Textarea
              aria-label="Course scaffold"
              placeholder="Paste the scaffold here"
              value={importText}
              onChange={(e) => { setImportText(e.target.value); setImportResult(null); }}
              minH="320px"
              fontFamily="mono"
              fontSize="xs"
            />
            <HStack gap={2}>
              <Button size="sm" variant="outline" disabled={!importText.trim() || importBusy} onClick={() => void runImport(false)}>
                Check
              </Button>
              <Button size="sm" colorPalette="green" disabled={!canApply || importBusy} onClick={() => void runImport(true)}>
                Apply
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setImportMode(false); setImportResult(null); }}>
                Cancel
              </Button>
            </HStack>
          </VStack>
        ) : selected ? (
          <VStack align="stretch" gap={3}>
            <HStack justify="space-between">
              <Button size="xs" variant="ghost" onClick={close}>← Courses</Button>
              {confirmDelete ? (
                <HStack gap={1}>
                  <Text fontSize="xs">Delete this course and its modules?</Text>
                  <Button size="xs" colorPalette="red" onClick={removeCourse}>Delete</Button>
                  <Button size="xs" variant="ghost" onClick={() => setConfirmDelete(false)}>Keep</Button>
                </HStack>
              ) : (
                <Button size="xs" variant="ghost" colorPalette="red" onClick={() => setConfirmDelete(true)}>
                  Delete course
                </Button>
              )}
            </HStack>
            <Input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              aria-label="Course title"
              fontWeight="600"
            />
            {editingBody ? (
              <Box position="relative">
                <Textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submitBody(); }
                  }}
                  aria-label="Course description"
                  placeholder="Describe the course in a few sentences."
                  minH="220px"
                  pr={12}
                />
                <Button
                  aria-label="Save description"
                  title="Save description (Ctrl/Cmd+Enter)"
                  size="xs"
                  colorPalette="green"
                  position="absolute"
                  top={2}
                  right={2}
                  disabled={!draftBody.trim()}
                  onClick={() => void submitBody()}
                >✓</Button>
              </Box>
            ) : (
              <Box
                className="cbp-body"
                as="button"
                textAlign="left"
                p={3}
                borderRadius="md"
                border="1px solid transparent"
                _hover={{ bg: "bg.muted", borderColor: "border.muted" }}
                whiteSpace="pre-wrap"
                aria-label="Edit course description"
                onClick={() => setEditingBody(true)}
              >
                <Text fontSize="sm">{draftBody}</Text>
              </Box>
            )}
            {modules.length > 0 && (
              <VStack align="stretch" gap={2} className="cbp-modules">
                <Heading size="sm">Modules</Heading>
                {modules.map((m) => (
                  <ModuleCard
                    key={m.id}
                    module={m}
                    open={openModule === m.id}
                    onToggle={() => setOpenModule(openModule === m.id ? null : m.id)}
                    onSave={(fields) => saveModule(m.id, fields)}
                    onDelete={() => removeModule(m.id)}
                  />
                ))}
              </VStack>
            )}
            <PacketEditor
              groupSlug={groupSlug}
              courseSlug={selected.slug}
              onChanged={() => setModulesVersion((v) => v + 1)}
            />
            <CourseInterviewPanel
              groupSlug={groupSlug}
              courseSlug={selected.slug}
              interview={interview}
              loadError={interviewError}
              onInterviewChange={setInterview}
              onProgress={onInterviewProgress}
              changes={interviewChanges}
              onTurnDone={onInterviewTurnDone}
            />
            <Text fontSize="xs" color="fg.muted">
              Draft · {saved === "saving" ? "saving…" : saved === "saved" ? "saved" : "autosaves as you type"}
            </Text>
          </VStack>
        ) : (
          <VStack align="stretch" gap={2}>
            {courses.length === 0 && listing && <Text fontSize="sm" color="fg.muted">No courses yet.</Text>}
            {courses.map((c) => (
              <Box
                key={c.id}
                as="button"
                textAlign="left"
                p={3}
                border="1px solid"
                borderColor="border.muted"
                borderRadius="md"
                _hover={{ bg: "bg.muted" }}
                onClick={() => open(c)}
              >
                <HStack justify="space-between">
                  <Text fontWeight="600">{c.title || "(untitled)"}</Text>
                  <Badge variant="subtle">{c.status}</Badge>
                </HStack>
                {c.summary && <Text fontSize="xs" color="fg.muted" lineClamp={2}>{c.summary}</Text>}
              </Box>
            ))}
          </VStack>
        )}
      </Box>
      </FocusPane>

      {/* The readiness pane: the scaffold outline and what is still missing. */}
      <FocusPane id="readiness" label="Readiness" collapsed={readinessStrip}>
      <Box className="cbp-readiness" flex="1" minH="0" overflowY="auto">
        {importMode && !selected && !listing ? (
          !importResult ? (
            <Text fontSize="sm" color="fg.muted">Check a scaffold to see what applying it would do.</Text>
          ) : (
            <VStack align="stretch" gap={3}>
              <HStack justify="space-between">
                <Heading size="sm">Import plan</Heading>
                <Badge colorPalette={LEVEL_COLOR[importResult.state]}>{importResult.state}</Badge>
              </HStack>
              {importResult.creates.length > 0 && (
                <VStack align="stretch" gap={0}>
                  <Text fontSize="xs" fontWeight="600">Would create</Text>
                  {importResult.creates.map((c, i) => <Text key={i} fontSize="xs">{c}</Text>)}
                </VStack>
              )}
              {importResult.exists.length > 0 && (
                <VStack align="stretch" gap={0}>
                  <Text fontSize="xs" fontWeight="600">Already there</Text>
                  {importResult.exists.map((c, i) => <Text key={i} fontSize="xs">{c}</Text>)}
                </VStack>
              )}
              <VStack align="stretch" gap={1}>
                {importResult.findings.filter((f) => f.level !== "green").map((f, i) => (
                  <HStack key={i} align="flex-start" gap={2}>
                    <Badge colorPalette={LEVEL_COLOR[f.level]} flexShrink={0}>{f.level}</Badge>
                    <Text fontSize="xs" flex="1"><strong>{f.where}</strong>: {f.message}</Text>
                  </HStack>
                ))}
              </VStack>
              <Text fontSize="xs" color="fg.muted">Nothing here publishes or invites anyone.</Text>
            </VStack>
          )
        ) : !selected || !preview ? (
          <Text fontSize="sm" color="fg.muted">
            Open or create a course to see its outline and what is still missing.
          </Text>
        ) : (
          <VStack align="stretch" gap={3}>
            <CourseInterviewOutline
              groupSlug={groupSlug}
              courseSlug={selected.slug}
              phase={interview?.phase ?? null}
              progress={interviewProgress}
              changes={interviewChanges}
            />
            {!interviewOnly && (<>
            <HStack justify="space-between">
              <Heading size="sm">Readiness</Heading>
              <Badge colorPalette={LEVEL_COLOR[preview.state]}>{preview.state}</Badge>
            </HStack>
            <VStack align="stretch" gap={1}>
              {preview.findings.filter((f) => f.level !== "green").map((f, i) => {
                const key = f.field ?? OPTIONAL_RE.exec(f.message)?.[1];
                return (
                  <HStack key={i} align="flex-start" gap={2}>
                    <Badge colorPalette={LEVEL_COLOR[f.level]} flexShrink={0}>{f.level}</Badge>
                    <Text fontSize="xs" flex="1"><strong>{f.where}</strong>: {f.message}</Text>
                    {key && (
                      <Button size="2xs" variant="outline" onClick={() => void toggleIgnore(key)}>Ignore</Button>
                    )}
                  </HStack>
                );
              })}
              {courseIgnored.map((key) => (
                <HStack key={key} gap={2}>
                  <Badge variant="outline">ignored</Badge>
                  <Text fontSize="xs" flex="1" color="fg.muted">{key}</Text>
                  <Button size="2xs" variant="ghost" onClick={() => void toggleIgnore(key)}>Undo</Button>
                </HStack>
              ))}
            </VStack>
            <Text fontSize="xs" color="fg.muted">
              Nothing here publishes or invites anyone.
            </Text>
            <Heading size="sm">Outline</Heading>
            <Box
              as="pre"
              fontSize="xs"
              whiteSpace="pre-wrap"
              bg="bg.muted"
              p={3}
              borderRadius="md"
              overflowX="auto"
            >
              {preview.markdown}
            </Box>
            </>)}
          </VStack>
        )}
      </Box>
      </FocusPane>

      {/* The far-right pane: the course as a learner sees it (the same CohortView the learner's page uses). */}
      <FocusPane id="preview" label="Preview">
        <CoursePreviewPane
          groupSlug={groupSlug}
          courseSlug={selected?.slug ?? null}
          revision={`${selected?.title ?? ""}|${selected?.body ?? ""}|${modulesVersion}`}
        />
      </FocusPane>
    </FocusPanes>
  );
}

export default CourseBlankPageWorkArea;
