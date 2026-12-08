// apps/mixtape/src/components/earthlab/course-blank-page/CoursePreviewPane.tsx
//
// The far-right pane of the Course Blank Page: the selected course as a learner sees it, rendered by
// the same CohortView the learner's page uses, from the steward preview payload (no enrolment, no
// progress, nothing written). It re-fetches when the saved record changes (`revision`). Participant
// mode only for now; Scaffold is the Readiness pane and Instructor mode comes later
// (puddlejump zz/plan-course-edit-preview-surface-2026-12-08.md, S2).

"use client";

import { useEffect, useState } from "react";
import { Box, Spinner, Text, VStack } from "@chakra-ui/react";
import { fetchCoursePreviewLearn, type CoursePreviewLearn } from "@mixtape/api/clients/earthlab/earthlabApi";
import { CohortView } from "../participant/CohortView";

interface Props {
  groupSlug: string;
  courseSlug: string | null;
  /** Changes whenever the saved course or its modules change; each change re-fetches the preview. */
  revision: string;
}

export function CoursePreviewPane({ groupSlug, courseSlug, revision }: Props) {
  const [data, setData] = useState<CoursePreviewLearn | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => {
    if (!courseSlug) { setData(null); setState("idle"); return; }
    let cancelled = false;
    setState("loading");
    // A short wait so a burst of edits makes one request.
    const t = setTimeout(() => {
      fetchCoursePreviewLearn(groupSlug, courseSlug)
        .then((d) => { if (!cancelled) { setData(d); setState("idle"); } })
        .catch(() => { if (!cancelled) setState("error"); });
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [groupSlug, courseSlug, revision]);

  if (!courseSlug) {
    return <Text fontSize="sm" color="fg.muted">Select a course to see it as a participant does.</Text>;
  }
  return (
    <Box className="cbp-preview" flex="1" minH={0} overflowY="auto" aria-busy={state === "loading"}>
      {state === "error" && <Text role="alert" fontSize="sm" color="status.danger.fg" mb={2}>The preview could not load.</Text>}
      {!data && state === "loading" && <Spinner size="sm" />}
      {data && (
        <VStack align="stretch" gap={6}>
          <Text fontSize="xs" color="fg.muted">
            Preview as a participant{data.preview.course_status !== "published" ? ` · course is ${data.preview.course_status}` : ""}
            {data.preview.hidden_lessons > 0 ? ` · ${data.preview.hidden_lessons} unpublished lesson${data.preview.hidden_lessons === 1 ? "" : "s"} hidden` : ""}
          </Text>
          <CohortView data={data} mode="preview" />
        </VStack>
      )}
    </Box>
  );
}

export default CoursePreviewPane;
