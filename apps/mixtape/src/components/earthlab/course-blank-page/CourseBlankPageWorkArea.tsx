// apps/mixtape/src/components/earthlab/course-blank-page/CourseBlankPageWorkArea.tsx
//
// Slice 1 of the blank-page course surface (puddlejump
// zz/plan-course-blank-page-surface-2026-12-01.md). Additive pilot: a command
// field upper left (/cou, /cou <text>, /cou new <title>), the course list or the
// selected course in the middle, and the scaffold outline with readiness in the
// right third. The record is the source of truth; the markdown is its preview.
// Course-level only: modules and persisted ignores arrive in Slice 2.
// `ignored` is held in this component's state for now.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Box, Button, Heading, HStack, Input, Text, Textarea, VStack } from "@chakra-ui/react";
import { useDissolve } from "@mixtape/ui/dissolve";
import {
  createCourse,
  fetchGroupCourses,
  previewCourse,
  updateCourse,
  type CourseListItem,
  type CoursePreview,
} from "@mixtape/api/clients/earthlab/earthlabApi";
import { parseCourseCommand } from "./parseCourseCommand";

const LEVEL_COLOR = { red: "red", yellow: "orange", green: "green" } as const;
const OPTIONAL_RE = /optional '([a-z_]+)' is empty and not in ignored/;

function errorText(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
  return detail || fallback;
}

export function CourseBlankPageWorkArea({ groupSlug }: { groupSlug: string }) {
  const [input, setInput] = useState("");
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [selected, setSelected] = useState<CourseListItem | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [ignored, setIgnored] = useState<Record<string, string[]>>({});
  const [preview, setPreview] = useState<CoursePreview | null>(null);
  const [busy, setBusy] = useState(false);
  // The description is edited in a big field until submitted, then shown read-only.
  const [editingBody, setEditingBody] = useState(true);
  const [modulePromptDismissed, setModulePromptDismissed] = useState(false);
  // True after "yes" to the module prompt: the next line typed is a module title.
  const [moduleMode, setModuleMode] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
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

  const courseIgnored = selected ? ignored[selected.slug] ?? [] : [];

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
  }, [selected, courseIgnored.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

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
      setSelected(course);
      setDraftTitle(course.title);
      setDraftBody(course.body ?? "");
      setEditingBody(!(course.body ?? "").trim());
      setModulePromptDismissed(false);
      setModuleMode(false);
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

  const close = () => dissolveTo(() => { setSelected(null); setPreview(null); });

  const MODULE_RE = /^\/mod(?:ule)?\b\s*(.*)$/i;
  const YES_RE = /^(y|yes|yep|sure|ok|okay|add|add one)$/i;
  const NO_RE = /^(n|no|nope|not now|later|skip)$/i;

  const submitModule = (title: string) => {
    if (!title) { setError("Give the module a title: /module Foundations"); return; }
    // Modules are not in the record until Slice 2 (migration pending).
    setError(`Modules can't be saved yet. “${title}” was not added; this arrives with the next slice.`);
  };

  const submit = async () => {
    setError(null);
    const text = input.trim();
    if (selected && command.kind === "none") {
      const m = MODULE_RE.exec(text);
      if (m) { setInput(""); submitModule(m[1].trim()); return; }
      if (moduleMode && text) { setInput(""); setModuleMode(false); submitModule(text); return; }
      if (bodySaved && !modulePromptDismissed) {
        if (YES_RE.test(text)) { setInput(""); setModuleMode(true); return; }
        if (NO_RE.test(text)) { setInput(""); setModulePromptDismissed(true); return; }
      }
    }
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

  const toggleIgnore = (key: string) => {
    if (!selected) return;
    setIgnored((prev) => {
      const cur = prev[selected.slug] ?? [];
      return { ...prev, [selected.slug]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key] };
    });
  };

  const bodySaved = !!selected && !editingBody && !!(selected.body ?? "").trim();
  const hint =
    command.kind === "none" && moduleMode ? "What is the first module called? Type its title and press Enter."
    : command.kind === "none" && selected && editingBody ? "Describe the course, then press the green check (or Ctrl/Cmd+Enter)."
    : command.kind === "none" && bodySaved && !modulePromptDismissed
      ? "Modules are a common way to organize course material. Would you like to add one now? Type yes or no, or /module <title>."
    : command.kind === "new" ? `Enter creates a draft course “${command.title}”`
    : command.kind === "new-missing-title" ? "Give it a title: /cou new Knowledge Building"
    : command.kind === "filter" ? `Courses matching “${command.text}”`
    : command.kind === "list" ? "All courses. /cou new <title> creates one; /cou <text> filters."
    : "Type /cou to list, /cou <text> to filter, /cou new <title> to start a course.";

  return (
    <Box display="flex" gap={4} h="100%" minH="0">
      <Box flex="2" minW="0" opacity={dissolving ? 0 : 1} transition={`opacity ${transitionDuration} ease`}>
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

        {selected ? (
          <VStack align="stretch" gap={3}>
            <Button size="xs" variant="ghost" alignSelf="flex-start" onClick={close}>← Courses</Button>
            <Input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              aria-label="Course title"
              fontWeight="600"
            />
            {editingBody ? (
              <Box position="relative">
                <Textarea
                  autoFocus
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

      {/* Right third: the scaffold outline and its readiness. */}
      <Box flex="1" minW="260px" borderLeft="1px solid" borderColor="border.muted" pl={4} overflowY="auto">
        {!selected || !preview ? (
          <Text fontSize="sm" color="fg.muted">
            Open or create a course to see its outline and what is still missing.
          </Text>
        ) : (
          <VStack align="stretch" gap={3}>
            <HStack justify="space-between">
              <Heading size="sm">Readiness</Heading>
              <Badge colorPalette={LEVEL_COLOR[preview.state]}>{preview.state}</Badge>
            </HStack>
            <VStack align="stretch" gap={1}>
              {preview.findings.filter((f) => f.level !== "green").map((f, i) => {
                const key = OPTIONAL_RE.exec(f.message)?.[1];
                return (
                  <HStack key={i} align="flex-start" gap={2}>
                    <Badge colorPalette={LEVEL_COLOR[f.level]} flexShrink={0}>{f.level}</Badge>
                    <Text fontSize="xs" flex="1"><strong>{f.where}</strong>: {f.message}</Text>
                    {key && (
                      <Button size="2xs" variant="outline" onClick={() => toggleIgnore(key)}>Ignore</Button>
                    )}
                  </HStack>
                );
              })}
              {courseIgnored.map((key) => (
                <HStack key={key} gap={2}>
                  <Badge variant="outline">ignored</Badge>
                  <Text fontSize="xs" flex="1" color="fg.muted">{key}</Text>
                  <Button size="2xs" variant="ghost" onClick={() => toggleIgnore(key)}>Undo</Button>
                </HStack>
              ))}
            </VStack>
            <Text fontSize="xs" color="fg.muted">
              Ignored is kept in this view only for now. Nothing here publishes or invites anyone.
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
          </VStack>
        )}
      </Box>
    </Box>
  );
}

export default CourseBlankPageWorkArea;
