"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { getGroupVisitTimes, recordGroupVisit, GROUP_VISITS_CHANGED } from "@mixtape/core/lib/groupVisitTracker";

export function useGroupVisitTimes(): Record<string, number> {
  const { user } = useAuth();
  const accountId = user?.id ? String(user.id) : "";
  const [history, setHistory] = useState<{ accountId: string; visits: Record<string, number> }>({ accountId: "", visits: {} });
  useEffect(() => {
    const refresh = () => setHistory({ accountId, visits: getGroupVisitTimes(accountId) });
    refresh();
    window.addEventListener(GROUP_VISITS_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener(GROUP_VISITS_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [accountId]);
  return history.accountId === accountId ? history.visits : {};
}

/** Record actual foreground use, including work in a tab left open overnight. */
export function useRecordGroupVisit(slug?: string): void {
  const { user } = useAuth();
  const accountId = user?.id ? String(user.id) : "";
  useEffect(() => {
    if (!slug || !accountId) return;
    let lastRecorded = 0;
    const record = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRecorded < 1000) return;
      lastRecorded = Date.now();
      recordGroupVisit(slug, accountId);
    };
    record();
    window.addEventListener("pointerdown", record);
    window.addEventListener("keydown", record);
    window.addEventListener("focus", record);
    return () => {
      window.removeEventListener("pointerdown", record);
      window.removeEventListener("keydown", record);
      window.removeEventListener("focus", record);
    };
  }, [slug, accountId]);
}
