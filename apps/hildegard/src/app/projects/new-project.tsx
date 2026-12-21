"use client";
// apps/hildegard/src/app/projects/new-project.tsx — "New Project": a Dialogue with Puddlejump
// through the local runner (/api/dialogue). Puddlejump asks for what's missing, shows the
// header, and writes and commits the Project's files on the CTO's yes. The tab then reloads.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Line = { who: "you" | "pj"; text: string; cost?: number };
const OPENER = "I'd like to open a new Project.";

export default function NewProject() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [session, setSession] = useState<string | undefined>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [lines, busy]);

  const send = async (text: string) => {
    setBusy(true); setErr(null);
    setLines((l) => [...l, { who: "you", text }]);
    try {
      const r = await fetch("/api/dialogue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, session }) });
      const j = await r.json();
      if (!r.ok || j.error) setErr(j.error ?? `HTTP ${r.status}`);
      if (j.session) setSession(j.session);
      if (j.reply) setLines((l) => [...l, { who: "pj", text: j.reply, cost: j.cost }]);
      router.refresh(); // a commit shows up on the tab without a reload
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const start = () => { setOpen(true); if (!lines.length) send(OPENER); };
  const total = lines.reduce((n, l) => n + (l.cost ?? 0), 0);

  if (!open) return <button className="btn primary" onClick={start}>New Project</button>;
  return (<>
    <button className="btn primary" disabled>New Project</button>
    <div className="dlg floating">
      <div className="dlg-head">
        <strong>New Project · with Puddlejump</strong>
        <span className="meta grow">{session ? "Dialogue open" : "starting…"}{total ? ` · $${total.toFixed(2)} so far` : ""}</span>
        <button className="btn" onClick={() => { setOpen(false); setLines([]); setSession(undefined); setErr(null); }} title="End this Dialogue">Close</button>
      </div>
      <div className="dlg-body">
        {lines.map((l, i) => (
          l.who === "you" ? <div key={i} className="say you">{l.text}</div>
            : <div key={i} className="say pj md"><Markdown remarkPlugins={[remarkGfm]}>{l.text}</Markdown></div>
        ))}
        {busy && <div className="say pj thinking">Puddlejump is thinking…</div>}
        {err && <div className="say err">{err}</div>}
        <div ref={end} />
      </div>
      <form className="dlg-send" onSubmit={(e) => { e.preventDefault(); const t = draft.trim(); if (t && !busy) { setDraft(""); send(t); } }}>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Intent, title, who orchestrates…" rows={3}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit(); }} />
        <button className="btn primary" disabled={busy || !draft.trim()}>Send (⌘↵)</button>
      </form>
    </div>
  </>);
}
