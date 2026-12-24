"use client";
// A Dialogue with an agent through the local runner (/api/dialogue). `project` set: the
// Project's orchestrator; unset: Puddlejump opening a Project. The transcript and session
// id persist in this browser per key, so a reload carries on the same Dialogue. The harness that
// started the session is kept with it, so the runner resumes it only on that CLI (P3).
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type Line = { who: "you" | "agent"; text: string; cost?: number; at?: string };

export function useDialogue(key: string, project?: string, as?: string) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([]);
  const [session, setSession] = useState<string | undefined>();
  const [harness, setHarness] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(`board.dialogue.${key}`) ?? "null");
      if (s) { setLines(s.lines ?? []); setSession(s.session); setHarness(s.harness); }
    } catch {}
  }, [key]);
  const save = (l: Line[], s?: string, h?: string) => localStorage.setItem(`board.dialogue.${key}`, JSON.stringify({ lines: l, session: s, harness: h }));

  const send = async (text: string): Promise<boolean> => {
    let ok = false;
    setBusy(true); setErr(null);
    const at = new Date().toTimeString().slice(0, 5);
    let next = [...lines, { who: "you" as const, text, at }];
    setLines(next);
    try {
      const r = await fetch("/api/dialogue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, session, project, as, harness: session ? harness : undefined }) });
      const j = await r.json();
      if (!r.ok || j.error) setErr(j.error ?? `HTTP ${r.status}`);
      // /clear answers with an empty reply and a new session id: say so (CTO, 2026-12-21).
      // A Codex /clear answers with no session at all: the next turn starts one.
      const cleared = text === "/clear" && r.ok && !j.error && (!!j.session || !!j.cleared);
      if (cleared) j.reply = "↺ Cleared: a new session. The next turn starts from the newest checkpoint; earlier turns stay in the log.";
      ok = r.ok && !!j.reply;
      const s = j.cleared ? undefined : j.session ?? session;
      const h = j.harness ?? harness;
      setSession(s); setHarness(h);
      if (j.reply) next = [...next, { who: "agent", text: j.reply, cost: j.cost, at: new Date().toTimeString().slice(0, 5) }];
      if (ok) { setLines(next); save(next, s, h); }
      router.refresh(); // a commit shows up without a reload
    } catch (e) { setErr((e as Error).message); }
    if (!ok) { setLines(lines); } // the failed message returns to the box, not the transcript
    setBusy(false);
    return ok;
  };
  const reset = () => { setLines([]); setSession(undefined); setHarness(undefined); setErr(null); localStorage.removeItem(`board.dialogue.${key}`); };
  const cost = lines.reduce((n, l) => n + (l.cost ?? 0), 0);
  return { lines, session, busy, err, send, reset, cost };
}
