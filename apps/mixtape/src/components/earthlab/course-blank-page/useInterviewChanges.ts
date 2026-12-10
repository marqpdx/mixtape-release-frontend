// apps/mixtape/src/components/earthlab/course-blank-page/useInterviewChanges.ts
//
// What the interview agent has changed in its own copy (build plan D2): loaded when the interview has a Dialogue,
// and again whenever `version` changes (the work area bumps it when a reply finishes). Read-only.

"use client";

import { useEffect, useState } from "react";
import { fetchCourseInterviewChanges, type CourseInterviewChanges } from "@mixtape/api/clients/earthlab/earthlabApi";

export function useInterviewChanges(groupSlug: string, courseSlug: string | null, active: boolean, version: number) {
  const [changes, setChanges] = useState<CourseInterviewChanges | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!courseSlug || !active) {
      setChanges(null);
      return;
    }
    fetchCourseInterviewChanges(groupSlug, courseSlug)
      .then((c) => { if (!cancelled) setChanges(c); })
      .catch(() => { /* the interview works without it; the page just shows no changes */ });
    return () => { cancelled = true; };
  }, [groupSlug, courseSlug, active, version]);

  return changes;
}
