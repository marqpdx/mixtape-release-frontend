// apps/mixtape/src/components/earthlab/course-blank-page/CourseInterviewOutline.tsx
//
// The Course interview's outline, at the top of the Readiness pane: the Course, the modules it lists (drafted,
// or only named so far) with their lessons, the files lying in the folder that the Course does not place, and
// the files set aside. It reads the same folder the interview agent reads, with the reader an import uses, so
// it is the folder as it is now: nothing the agent has proposed appears until the files change. Shown only when
// the interview is on for this Course. Refresh by the button or by returning to the window. Read-only.
// puddlejump zz/build-plan-course-interview-in-mixtape-2026-12-09.md (D4a).

"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Box, Button, Heading, HStack, Text, VStack } from "@chakra-ui/react";
import {
  fetchCourseInterviewOutline,
  type CourseInterviewOutline,
} from "@mixtape/api/clients/earthlab/earthlabApi";

interface Props {
  groupSlug: string;
  courseSlug: string;
}

export function CourseInterviewOutline({ groupSlug, courseSlug }: Props) {
  const [outline, setOutline] = useState<CourseInterviewOutline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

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
          <Text fontSize="xs" color="fg.muted">The course files the interview reads, as they are now.</Text>
          {outline.course ? (
            <Box>
              <Text fontSize="sm" fontWeight="600">{outline.course.title}</Text>
              <Text fontSize="xs" color="fg.muted">{outline.course.file}</Text>
            </Box>
          ) : (
            <Text fontSize="sm" color="fg.muted">No course file found in the folder.</Text>
          )}

          {outline.course && (
            <VStack align="stretch" gap={2} as="ol" listStyleType="none" m={0} p={0}>
              {modules.length === 0 && <Text fontSize="xs" color="fg.muted">The course lists no modules yet.</Text>}
              {modules.map((m, i) => (
                <Box as="li" key={`${m.title}-${i}`}>
                  <HStack gap={2} align="baseline">
                    <Text fontSize="sm" fontWeight="500">{i + 1}. {m.title}</Text>
                    <Badge size="xs" colorPalette={m.state === "drafted" ? "green" : "yellow"}>
                      {m.state === "drafted" ? "drafted" : "not drafted"}
                    </Badge>
                  </HStack>
                  {m.lessons.length > 0 && (
                    <VStack align="stretch" gap={0} as="ul" listStyleType="none" m={0} pl={5} mt={1}>
                      {m.lessons.map((l) => (
                        <Text as="li" key={l.file} fontSize="xs">{l.title}</Text>
                      ))}
                    </VStack>
                  )}
                </Box>
              ))}
            </VStack>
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
