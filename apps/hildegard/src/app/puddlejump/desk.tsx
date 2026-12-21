"use client";
// apps/hildegard/src/app/puddlejump/desk.tsx — the desk (CTO, 2026-12-20). Built to the Projects
// hub's pattern: panels that recede to pills or minimize, lanes by state, and a docked
// Dialogue, here with Puddlejump. Answers go to the agent as files (/api/answer).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconMinus, IconRefresh } from "@tabler/icons-react";
import { DESK_STATES, type Desk as DeskT, type Seat } from "@/lib/desk-shared";
import { Chat, letsDoBlock, type Kind } from "../projects/hub";
import { useDialogue } from "../projects/use-dialogue";

const age = (m: number | null) => m == null ? "never" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;

function AnswerBox({ to, re, onDone }: { to: string; re: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const send = async () => {
    const r = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, re, text }) });
    const j = await r.json();
    if (j.ok) { setMsg(`Sent: ${j.file}`); setText(""); setOpen(false); onDone(); } else setMsg(j.error ?? `HTTP ${r.status}`);
  };
  if (!open) return <>{msg && <span className="meta">{msg}</span>}<button className="btn" onClick={() => setOpen(true)}>Answer {to}</button></>;
  return (
    <div className="answer">
      <textarea rows={3} value={text} autoFocus onChange={(e) => setText(e.target.value)} placeholder={`Your answer to ${to} (a file in their answers/)`}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
      <div className="acts"><button className="btn primary" disabled={!text.trim()} onClick={send}>Send ⌘↵</button><button className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
      {msg && <span className="meta">{msg}</span>}
    </div>
  );
}

function Card({ s }: { s: Seat }) {
  const n = s.now;
  return (
    <div className={`unit seat ${n.stale ? "stale" : ""}`} style={s.tile?.bg ? { borderLeft: `4px solid ${s.tile.bg}` } : undefined}>
      <span className="uid">{s.name}<span className="ufam"> · {s.harness} · {n.model}</span></span>
      {n.on && <span className="utext">{n.on}</span>}
      {n.doing && <span className="meta">{n.doing}</span>}
      {n.blockedBy && <span className="meta">⛔ {n.blockedBy}</span>}
      {n.waitingOn && <span className="meta">⏸ on {n.waitingOn}</span>}
      {n.asks.length > 0 && <span className="meta">🙋 {n.asks.length} ask{n.asks.length > 1 ? "s" : ""}</span>}
      {n.answersPending > 0 && <span className="meta">✉ {n.answersPending} answer{n.answersPending > 1 ? "s" : ""} not yet read</span>}
      <span className="meta">{s.remit} · {n.updated ? `written ${age(n.ageMin)}` : "no now.md yet"}{n.stale ? " · stale" : ""}</span>
    </div>
  );
}

export default function Desk({ desk }: { desk: DeskT }) {
  const d = useDialogue("puddlejump.desk.v1", undefined, "puddlejump");
  const [draft, setDraft] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const fill = (t: string) => {
    setDraft((cur) => `${cur.replace(/\s+$/, "")}${cur.trim() ? "\n\n" : ""}${t}`);
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.selectionStart = el.selectionEnd = el.value.length; el.scrollTop = el.scrollHeight; } });
  };
  const letsDo = (k: Kind, t: string) => fill(`---\n${letsDoBlock(k, t)}`);
  const hold = () => {};
  const router = useRouter();
  const [auto, setAutoS] = useState(false);
  useEffect(() => { setAutoS(localStorage.getItem("board.deskAuto") === "1"); }, []);
  const setAuto = (v: boolean) => { setAutoS(v); localStorage.setItem("board.deskAuto", v ? "1" : "0"); };
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 10_000);
    return () => clearInterval(t);
  }, [auto, router]);
  const [mins, setMins] = useState<string[]>([]);
  useEffect(() => { try { setMins(JSON.parse(localStorage.getItem("board.deskMin") ?? "[]")); } catch {} }, []);
  const toggleMin = (k: string) => { const n = mins.includes(k) ? mins.filter((x) => x !== k) : [...mins, k]; setMins(n); localStorage.setItem("board.deskMin", JSON.stringify(n)); };

  const refreshCtl = (
    <span className="refresh">
      <button className="ib" onClick={() => router.refresh()} title={`Refresh now (as of ${new Date(desk.asOf).toLocaleTimeString()})`} aria-label="Refresh"><IconRefresh size={15} /></button>
      <label title="Check every 10 seconds while this tab is visible"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> 10s</label>
    </span>
  );
  const boxes = [
    { key: "needs", label: "Needs you", n: desk.asks.length, body: desk.asks.map((a, i) => (
      <div className="askline" key={i}>
        <p><strong>{a.agent}</strong> {a.text}</p><code>agents/{a.agent.toLowerCase()}/now.md · {age(a.ageMin)}</code>
        <div className="acts">
          <AnswerBox to={a.agent} re={a.text} onDone={() => router.refresh()} />
          <button className="btn" onClick={() => fill(`Ask: [${a.agent}] ${a.text}\n(written ${age(a.ageMin)})\n`)}>Discuss with Puddlejump</button>
        </div>
      </div>)) },
    { key: "handoffs", label: "Handoffs to approve", n: desk.handoffs.length, body: desk.handoffs.map((h, i) => (
      <div className="askline" key={i}><p>{h.title}</p><code>{h.where}</code>
        <div className="acts"><button className="btn" onClick={() => fill(`Needs you: handoff awaiting approval: ${h.title}\n(${h.where})\n`)}>Discuss with Puddlejump</button></div></div>)) },
    { key: "reports", label: "Reports to file", n: desk.reports.length, body: desk.reports.map((r, i) => (
      <div className="askline" key={i}><p>{r.title}</p><code>{r.where}</code></div>)) },
    { key: "gaps", label: "Gaps", n: desk.gaps.length, body: [
      ...desk.gaps.slice(0, 30).map((g, i) => (
        <div className="askline" key={i}><p><span className="hk">{g.kind}</span> {g.title}</p><code>{g.where}</code>
          <div className="acts"><button className="btn" onClick={() => fill(`Gap: ${g.kind}: ${g.title}\n(${g.where})\n`)}>Discuss with Puddlejump</button></div></div>)),
      desk.gaps.length > 30 ? <p className="meta" key="more">…and {desk.gaps.length - 30} more. Say “reconcile” to walk them.</p> : null] },
  ];
  const full = boxes.filter((b) => b.n > 0 && !mins.includes(b.key));
  const minned = boxes.filter((b) => b.n > 0 && mins.includes(b.key));
  const empty = boxes.filter((b) => b.n === 0);

  return (
    <div className="hub" style={{ gridTemplateColumns: "minmax(0,1fr) 10px 420px" }}>
      <section className="project">
        <header className="phead">
          <h2>Puddlejump</h2>
          <p className="intent">Every agent, what they are on, and what they need from you. Agents write their own <code>now.md</code>; answers go to them as files.</p>
        </header>
        <div className="pillbar">
          {minned.map((b) => <button className="pill minned" key={b.key} onClick={() => toggleMin(b.key)} title="Show this panel">{b.label} · {b.n} ▸</button>)}
          {empty.map((b) => <span className="pill" key={b.key}>{b.label} · 0{b.key === "needs" && refreshCtl}</span>)}
        </div>
        <div className="plane">{full.map((b) => (
          <div className={`panel ${b.key}`} key={b.key}>
            <h4>{b.label} <span className="n">{b.n}</span>{b.key === "needs" && refreshCtl}<button className="ib min" onClick={() => toggleMin(b.key)} title="Minimize this panel" aria-label="Minimize"><IconMinus size={14} /></button></h4>
            {b.body}
          </div>))}
        </div>
        <div className="lanes desk-lanes">
          {DESK_STATES.map((st) => {
            const rows = desk.seats.filter((s) => s.now.state === st.key);
            return (
              <div className="lane" key={st.key}>
                <h4>{st.mark} {st.name} <span className="n">{rows.length}</span></h4>
                {rows.map((s) => <Card s={s} key={`${s.name}-${s.host}`} />)}
              </div>
            );
          })}
        </div>
      </section>
      <div className="split" />
      <Chat who="Puddlejump" role="librarian" slug="puddlejump" d={d} draft={draft} setDraft={setDraft} letsDo={letsDo} hold={hold} box={box}
        start={{ blurb: "A Dialogue with Puddlejump: the team, the gaps, answers and Decisions.", message: "Give me the picture of the team from the desk: agents' now.md, asks, handoffs, reports and gaps, in the four sections." }}
        resetWidth={() => {}} />
    </div>
  );
}
