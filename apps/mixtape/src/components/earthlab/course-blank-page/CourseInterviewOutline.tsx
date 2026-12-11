// apps/mixtape/src/components/earthlab/course-blank-page/CourseInterviewOutline.tsx
//
// The Course interview's outline, at the top of the Readiness pane: the Course, the modules it lists (drafted,
// or only named so far) with their lessons, the files lying in the folder that the Course does not place, and
// the files set aside. It reads the same folder the interview agent reads, with the reader an import uses, so
// it is the folder as it is now: nothing the agent has proposed appears until the files change. Shown only when
// the interview is on for this Course. Refresh by the button or by returning to the window. Read-only.
// Phase 1 (Interview): it is the whole middle lane, open, and marks where the agent's question is ("you are
// here", from its hidden [at:] line) and lists what the author has settled so far (its [settled:] lines).
// Phase 2 (Prep): it sits collapsed above the Readiness. Build plan §11, P1 and P2.
// A piece the interview has not reached yet is dimmed; it turns dark once the agent has pointed at it ([at:]),
// something under its name has been settled, or the agent has changed its file, so the Outline fills in as the
// interview moves through the Course (CTO, 2026-12-10).
// puddlejump zz/build-plan-course-interview-in-mixtape-2026-12-09.md (D4a).

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Box, Button, Heading, HStack, Text, VStack } from "@chakra-ui/react";
import {
  fetchCourseInterviewOutline,
  type CourseInterviewChanges,
  type CourseInterviewOutline,
  type CourseInterviewPhase,
} from "@mixtape/api/clients/earthlab/earthlabApi";
import { InterviewDiffList } from "./InterviewDiffList";
import { NO_PROGRESS, type InterviewProgress } from "./interviewChoices";

interface Props {
  groupSlug: string;
  courseSlug: string;
  /** null until the interview has been opened; "prep" starts it collapsed. */
  phase?: CourseInterviewPhase | null;
  progress?: InterviewProgress;
  /** What the agent has staged in its copy; marks the rows it changed and lists them. */
  changes?: CourseInterviewChanges | null;
}

// The agent names a piece as "Course", "Modules", or a module's or lesson's title; a leading "Module:" or
// "Lesson:" is allowed. Compared without case.
const norm = (name: string) => name.toLowerCase().replace(/^(module|lesson)\s*[:\-–]\s*/, "").trim();

// What marks the piece the agent's question is about.
const HERE_PROPS = {
  colorPalette: "blue",
  bg: "colorPalette.subtle",
  borderRadius: "md",
  "aria-current": "step" as const,
};

export function CourseInterviewOutline({ groupSlug, courseSlug, phase = null, progress = NO_PROGRESS, changes = null }: Props) {
  const [outline, setOutline] = useState<CourseInterviewOutline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(phase !== "prep");
  // Moving to Prep folds the Outline away; going back to the interview opens it.
  useEffect(() => { setOpen(phase !== "prep"); }, [phase]);

  // Files the agent has changed or added in its copy, by name. The Outline still shows the real folder, so a
  // changed piece is marked and a new one is listed under "Staged changes" until the author applies them.
  const staged = changes?.staged ?? [];
  const stagedStatus = new Map(staged.map((c) => [c.file, c.status]));
  const marked = (file: string | null | undefined) => {
    const status = file ? (stagedStatus.get(file) ?? stagedStatus.get(file.split("/").slice(-1)[0])) : undefined;
    return status ? <Badge size="xs" colorPalette="blue" variant="solid">changed</Badge> : null;
  };

  // What the interview has reached: pieces the agent has pointed at, named in a settled line, or changed.
  const visited = new Set(progress.visited.map(norm));
  const settledNames = progress.settled.map((s) => norm(s.label)).filter(Boolean);
  const named = (title: string) => {
    const t = norm(title);
    return !!t && (visited.has(t) || settledNames.some((n) => n === t || n.includes(t)));
  };
  const isStaged = (file: string | null | undefined) =>
    !!file && (stagedStatus.has(file) || stagedStatus.has(file.split("/").slice(-1)[0]));
  const lessonTouched = (l: { title: string; file: string }) => named(l.title) || isStaged(l.file);
  const moduleTouched = (m: { title: string; file: string | null; state: string; lessons: { title: string; file: string }[] }) =>
    named(m.title) || isStaged(m.file) || m.lessons.some(lessonTouched) ||
    (visited.has("modules") && m.state === "drafted");
  const courseTouched = !!outline?.course && (
    visited.has("course") || named(outline.course.title) || settledNames.some((n) => n.startsWith("course")) ||
    isStaged(outline.course.file));
  const DIM = { opacity: 0.5 };

  const here = progress.at ? norm(progress.at) : null;
  const hereCourse = here === "course" || (!!here && !!outline?.course && norm(outline.course.title) === here);
  const hereModules = here === "modules";
  const matched = useMemo(() => {
    if (!here || !outline?.enabled) return false;
    return hereCourse || hereModules ||
      (outline.modules ?? []).some((m) => norm(m.title) === here || m.lessons.some((l) => norm(l.title) === here));
  }, [here, hereCourse, hereModules, outline]);

  const load = useCallback(() => {
    fetchCourseInterviewOutline(groupSlug, courseSlug)
      .then((o) => { setOutline(o); setError(null); })
      .catch(() => setError("Could not read the interview folder."));
  }, [groupSlug, courseSlug]);

  useEffect(() => {
    setOutline(null);
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  if (!outline?.enabled) {
    return error ? <Text fontSize="xs" color="red.500">{error}</Text> : null;
  }

  const modules = outline.modules ?? [];
  const unplaced = outline.unplaced ?? [];
  const setAside = outline.set_aside ?? [];

  return (
    <Box className="cbp-outline" as="section" aria-labelledby="cbp-outline-title" borderBottomWidth="1px" pb={3}>
      <HStack justify="space-between" mb={1}>
        <Heading id="cbp-outline-title" size="sm">Interview outline</Heading>
        <HStack gap={1}>
          <Button size="2xs" variant="ghost" onClick={load}>Refresh</Button>
          <Button size="2xs" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Hide" : "Show"}
          </Button>
        </HStack>
      </HStack>
      {error && <Text fontSize="xs" color="red.500" mb={1}>{error}</Text>}
      {open && (
        <VStack align="stretch" gap={3}>
          <Text fontSize="xs" color="fg.muted">
            The course files the interview reads, as they are now. A dimmed piece has not been reached yet.
          </Text>
          {outline.folder && (
            <Text fontSize="xs" color="fg.muted" as="details">
              <summary style={{ cursor: "pointer" }}>
                Reading {outline.file_count ?? outline.files?.length ?? 0} files in {outline.folder}
              </summary>
              <Box as="ul" listStyleType="none" m={0} pl={3} mt={1}>
                {(outline.files ?? []).map((f) => <Text as="li" key={f} fontSize="xs">{f}</Text>)}
              </Box>
            </Text>
          )}
          {progress.at && !matched && (
            <Text fontSize="xs" color="blue.600" _dark={{ color: "blue.300" }}>You are here: {progress.at}</Text>
          )}
          {outline.course ? (
            <Box
              {...(hereCourse ? HERE_PROPS : {})}
              px={hereCourse ? 2 : 0}
              py={hereCourse ? 1 : 0}
              {...(courseTouched ? {} : DIM)}
            >
              <HStack gap={2} align="baseline">
                <Text fontSize="sm" fontWeight="600">{outline.course.title}</Text>
                {marked(outline.course.file)}
              </HStack>
              <Text fontSize="xs" color="fg.muted">{outline.course.file}</Text>
            </Box>
          ) : (
            <Text fontSize="sm" color="fg.muted">No course file found in the folder.</Text>
          )}

          {outline.course && (
            <VStack
              align="stretch"
              gap={2}
              as="ol"
              listStyleType="none"
              m={0}
              p={hereModules ? 2 : 0}
              {...(hereModules ? HERE_PROPS : {})}
            >
              {modules.length === 0 && <Text fontSize="xs" color="fg.muted">The course lists no modules yet.</Text>}
              {modules.map((m, i) => (
                <Box
                  as="li"
                  key={`${m.title}-${i}`}
                  px={here === norm(m.title) ? 2 : 0}
                  py={here === norm(m.title) ? 1 : 0}
                  {...(here === norm(m.title) ? HERE_PROPS : {})}
                  {...(moduleTouched(m) ? {} : DIM)}
                >
                  <HStack gap={2} align="baseline">
                    <Text fontSize="sm" fontWeight="500">{i + 1}. {m.title}</Text>
                    <Badge size="xs" colorPalette={m.state === "drafted" ? "green" : "yellow"}>
                      {m.state === "drafted" ? "drafted" : "not drafted"}
                    </Badge>
                    {marked(m.file)}
                  </HStack>
                  {m.lessons.length > 0 && (
                    <VStack align="stretch" gap={0} as="ul" listStyleType="none" m={0} pl={5} mt={1}>
                      {m.lessons.map((l) => (
                        <Text
                          as="li"
                          key={l.file}
                          fontSize="xs"
                          px={here === norm(l.title) ? 2 : 0}
                          {...(here === norm(l.title) ? HERE_PROPS : {})}
                          {...(lessonTouched(l) ? {} : DIM)}
                        >
                          {l.title} {marked(l.file)}
                        </Text>
                      ))}
                    </VStack>
                  )}
                </Box>
              ))}
            </VStack>
          )}

          {staged.length > 0 && (
            <Box className="cbp-staged">
              <Text fontSize="xs" fontWeight="600" mb={1}>
                Staged changes ({staged.length}): in the copy the agent works in; your files are not changed yet
              </Text>
              <InterviewDiffList changes={staged} />
            </Box>
          )}

          {progress.settled.length > 0 && (
            <Box className="cbp-settled">
              <Text fontSize="xs" fontWeight="600" mb={1}>Settled so far</Text>
              <VStack align="stretch" gap={1} as="ul" listStyleType="none" m={0} p={0}>
                {progress.settled.map((item, i) => (
                  <Text as="li" key={`${item.label}-${i}`} fontSize="xs">
                    {item.label && <strong>{item.label}: </strong>}
                    {item.text}
                  </Text>
                ))}
              </VStack>
            </Box>
          )}

          {unplaced.length > 0 && (
            <Box>
              <Text fontSize="xs" fontWeight="600" mb={1}>In the folder, not placed in the course</Text>
              <VStack align="stretch" gap={1}>
                {unplaced.map((u) => (
                  <HStack key={u.file} gap={2} align="baseline">
                    <Badge size="xs" variant="outline">{u.kind}</Badge>
                    <Text fontSize="xs" flex="1">{u.title}</Text>
                  </HStack>
                ))}
              </VStack>
            </Box>
          )}

          {setAside.length > 0 && (
            <Box>
              <Text fontSize="xs" fontWeight="600" mb={1}>Set aside ({setAside.length})</Text>
              <VStack align="stretch" gap={0}>
                {setAside.map((s) => (
                  <Text key={s.file} fontSize="xs" color="fg.muted">{s.title}</Text>
                ))}
              </VStack>
            </Box>
          )}
        </VStack>
      )}
    </Box>
  );
}

export default CourseInterviewOutline;
