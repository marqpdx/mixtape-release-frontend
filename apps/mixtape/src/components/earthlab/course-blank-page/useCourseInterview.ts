// apps/mixtape/src/components/earthlab/course-blank-page/useCourseInterview.ts
//
// The Course's interview summary (enabled, phase, Dialogue), loaded once for the work area and shared by the
// interview panel (left) and the Outline and Readiness (middle), so a change of phase shows in both at once.
// Build plan §11, P1.

"use client";

import { useEffect, useState } from "react";
import { fetchCourseInterview, type CourseInterview } from "@mixtape/api/clients/earthlab/earthlabApi";

export function useCourseInterview(groupSlug: string, courseSlug: string | null) {
  const [interview, setInterview] = useState<CourseInterview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setInterview(null);
    setError(null);
    if (!courseSlug) return;
    fetchCourseInterview(groupSlug, courseSlug)
      .then((i) => { if (!cancelled) setInterview(i); })
      .catch(() => { if (!cancelled) setError("Could not load the interview."); });
    return () => { cancelled = true; };
  }, [groupSlug, courseSlug]);

  return { interview, setInterview, error, setError };
}
