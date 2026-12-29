"use client";
// apps/hildegard/src/app/puddlejump/desk.tsx — the desk (CTO, 2026-12-20). Built to the Projects
// hub's pattern: panels that recede to pills or minimize, lanes by state, and a docked
// Dialogue, here with Puddlejump. Answers go to the agent as files (/api/answer).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconMinus, IconRefresh, IconPlayerSkipBack, IconPlayerSkipForward } from "@tabler/icons-react";
import { DESK_STATES, TURN_KINDS, type Desk as DeskT, type Seat, type Edge, type Turn, type Recap, type Exchange } from "@/lib/desk-shared";
import { Chat, letsDoBlock, type Kind } from "../projects/hub";
import { useDialogue } from "../projects/use-dialogue";
import Twin from "../projects/twin";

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

// One answer per agent (CTO, 2026-12-29): every open ask of one agent in one form, a line under each
// (blank skips it), and one Send that writes a single file in their answers/. The agent reads it at its
// next stop, so a batch of answers costs one turn, not one per ask.
const IS_PJ = (name: string) => name.toLowerCase() === "puddlejump";
function AgentAnswers({ to, asks, onDone }: { to: string; asks: string[]; onDone: () => void }) {
  const [vals, setVals] = useState<string[]>(() => asks.map(() => ""));
  const [msg, setMsg] = useState<string | null>(null);
  const filled = asks.map((q, i) => ({ q, a: (vals[i] ?? "").trim() })).filter((x) => x.a);
  const send = async () => {
    const text = filled.map((x) => `## ${x.q.replace(/^Q:\s*/i, "Q: ")}\n\n${x.a}`).join("\n\n");
    const re = filled.length === 1 ? filled[0].q : `${filled.length} asks`;
    const r = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, re, text }) });
    const j = await r.json();
    if (j.ok) { setMsg(`Sent: ${j.file}`); setVals(asks.map(() => "")); onDone(); } else setMsg(j.error ?? `HTTP ${r.status}`);
  };
  return (
    <div className="answer">
      {asks.map((q, i) => (
        <div className="askline" key={i}><p>{q}</p>
          <textarea rows={2} value={vals[i] ?? ""} placeholder="Your answer (leave blank to skip)"
            onChange={(e) => setVals((v) => { const n = [...v]; n[i] = e.target.value; return n; })}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && filled.length) { e.preventDefault(); send(); } }} />
        </div>))}
      <div className="acts"><button className="btn primary" disabled={!filled.length} onClick={send}>Send {filled.length || ""} to {to} ⌘↵</button>
        {msg && <span className="meta">{msg}</span>}</div>
    </div>
  );
}

// Asks handed to Puddlejump by hand (CTO, 2026-12-29): while Puddlejump's own UI is worked out, one button
// copies the asks as a block for the CTO to paste into Puddlejump's terminal, in place of a turn per ask.
function CopyAsks({ asks, label }: { asks: { agent: string; text: string }[]; label: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const copy = async () => {
    const by = new Map<string, string[]>();
    for (const a of asks) by.set(a.agent, [...(by.get(a.agent) ?? []), a.text]);
    const block = [...by].map(([agent, ts]) => `[${agent}]\n${ts.map((t) => `- ${t}`).join("\n")}`).join("\n\n");
    try { await navigator.clipboard.writeText(`Asks from the desk:\n\n${block}\n`); setMsg(`Copied ${asks.length}`); }
    catch { setMsg("Copy failed"); }
  };
  return <><button className="btn" onClick={copy} disabled={!asks.length}>{label}</button>{msg && <span className="meta">{msg}</span>}</>;
}

const stateOf = (k: string) => DESK_STATES.find((x) => x.key === k) ?? DESK_STATES[DESK_STATES.length - 1];

// An agent tile (CTO, 2026-12-20): who, where you reach them (seat), live state, and whom they wait on.
function Tile({ s, open }: { s: Seat; open: () => void }) {
  const n = s.now, st = stateOf(n.state);
  return (
    <button className={`atile st-${n.state} ${n.stale ? "stale" : ""}`} onClick={open} style={s.tile?.bg ? { borderTopColor: s.tile.bg } : undefined}>
      <span className="atop"><strong>{s.name}</strong><span className={`seatb ${s.seat ?? "terminal"}`} title={s.seat === "board" ? `Talk with ${s.name} here (handed over ${s.handover?.on ?? ""})` : `${s.name} runs in a terminal; messages go to their answers/ folder`}>{s.seat === "board" ? "in Hildegard" : "terminal"}</span></span>
      <span className="meta">{s.harness} · {n.model} · {s.status}</span>
      <span className={`achip st-${n.state}`}>{st.mark} {st.name}</span>
      {n.doing && <span className="adoing">{n.doing}</span>}
      {s.waitsOn.length > 0 && <span className="await">⏸ waits on {s.waitsOn.join(", ")}</span>}
      <span className="meta">{n.asks.length ? `🙋 ${n.asks.length} · ` : ""}{n.answersPending ? `✉ ${n.answersPending} unread · ` : ""}{n.updated ? age(n.ageMin) : "no now.md yet"}</span>
    </button>
  );
}

function AgentDrawer({ s, onClose, discuss, refresh }: { s: Seat; onClose: () => void; discuss: (t: string) => void; refresh: () => void }) {
  const n = s.now, st = stateOf(n.state);
  return (
    <div className="drawer" onClick={onClose}>
      <div className="drawer-in" onClick={(e) => e.stopPropagation()}>
        <div className="dlg-head"><strong>{s.name}</strong><span className="meta grow">{st.mark} {st.name} · {s.remit}</span><button className="btn" onClick={onClose}>Close</button></div>
        <div className="drawer-body">
          <dl>
            {n.intent && <><dt>Intent</dt><dd>{n.intent}</dd></>}
            <dt>On</dt><dd>{n.on || "—"}</dd>
            <dt>Doing</dt><dd>{n.doing || "—"}</dd>
            {n.waitingOn && <><dt>Waiting on</dt><dd>{n.waitingOn}</dd></>}
            {n.blockedBy && <><dt>Blocked by</dt><dd>{n.blockedBy}</dd></>}
            <dt>Last commit</dt><dd>{n.lastCommit || "—"}</dd>
            <dt>Seat</dt><dd>{s.seat === "board" ? `In Hildegard since ${s.handover?.on ?? "?"} (from ${s.handover?.from ?? "?"})` : "Terminal. Messages go to their answers/ folder, read at their next stop."}</dd>
            <dt>Harness</dt><dd>{s.harness} · {n.model} · flow {s.flow}, bundle {s.bundle}, velocity {s.velocity}</dd>
            <dt>Live state</dt><dd>{n.updated ? `written ${age(n.ageMin)}` : "no now.md yet"}{n.stale ? " (stale)" : ""} · <code>agents/{s.dir}/now.md</code></dd>
          </dl>
          {n.body && <p className="meta">{n.body}</p>}
          {s.flowAsks.length > 0 && <div><h5>Asks</h5>{s.flowAsks.filter((a) => a.struck).map((a, i) => (
            <div className="askline" key={i}><p><s>{a.text}</s> <em className="meta">answered: {a.struck}</em></p></div>))}
            {(() => { const open = s.flowAsks.filter((a) => !a.struck).map((a) => a.text); return open.length === 0 ? null
              : IS_PJ(s.name) ? <>{open.map((t, i) => <div className="askline" key={i}><p>{t}</p></div>)}<div className="acts"><CopyAsks asks={open.map((text) => ({ agent: s.name, text }))} label="Copy for Puddlejump's terminal" /></div></>
              : <AgentAnswers key={open.join("|")} to={s.name} asks={open} onDone={refresh} />; })()}</div>}
          <div><h5>Message {s.name}</h5>
            <div className="acts">
              <AnswerBox to={s.name} re="" onDone={refresh} />
              {s.seat === "board" && s.roles.includes("orchestrator") && <a className="btn" href="/projects">Open {s.name}&apos;s chat (Projects)</a>}
              <button className="btn" onClick={() => { discuss(`About ${s.name}: ${n.state}${n.doing ? `, ${n.doing}` : ""}\n`); onClose(); }}>Discuss with Puddlejump</button>
            </div>
          </div>
          {s.reports.length > 0 && <div><h5>Latest reports</h5><ul className="work">{s.reports.map((r) => <li key={r.where}><span className="d">{r.date}</span><span>{r.title}<span className="w">{r.where}</span></span></li>)}</ul></div>}
          {s.commits.length > 0 && <div><h5>Recent commits</h5><ul className="work">{s.commits.map((c) => <li key={c.where}><span className="d">{c.date}</span><span>{c.title}<span className="w">{c.where}</span></span></li>)}</ul></div>}
        </div>
      </div>
    </div>
  );
}

// The agent-flow view (CTO, 2026-12-28): one row per agent, its turns left to right as boxes (from the
// turn lines in events.jsonl), and Now, from now.md, at the right. Rows by most recent activity; idle
// rows can be hidden. Day markers, never clock times. Reads only: answering happens in the drawer.
const kindOf = (k: string | null) => TURN_KINDS.find((x) => x.key === k);
// Formatted by hand, not toLocaleDateString: server and browser format dates differently, which breaks hydration.
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (day: string) => { const d = new Date(`${day}T12:00:00Z`); return Number.isNaN(d.getTime()) ? "" : `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };

// Hover opens a scrollable overlay (CTO, 2026-12-28): the whole turn (the reply the hook kept, else
// the summary and the rules digest), or on Now the agent's whole live state. It stays open while the
// pointer is on the box or the overlay, so it can be scrolled; Esc closes it; a click on Now (box or
// overlay) opens the agent's drawer.
type HoverAt = { rect: DOMRect };
type Hover = (HoverAt & ({ kind: "turn"; text: string } | { kind: "now"; seat: Seat })) | null;
// What a click opens: a recap's turns (fetched from the transcript) or a stretch's (already in the events).
type Span = { seat: Seat; title: string; day: string; n: number; fetch?: { session: string; at: string }; exchanges?: Exchange[] };
type HoverFns = { show: (h: Hover) => void; leave: () => void; span: (x: Span) => void };
const turnText = (t: Turn) => t.reply || [t.summary, t.digest && `Rules digest: ${t.digest}`].filter(Boolean).join("\n\n") || "No text kept for this turn.";

// A stretch (CTO, 2026-12-28): where a session writes no recaps (Codex), turns less than STRETCH_MIN apart
// make one box, the grain a recap would give. The box is its last turn; hover lists every turn line in it
// (or, for one turn, shows the whole reply); a click shows each of the CTO's messages with the reply.
const STRETCH_MIN = 20;
type Stretch = { at: string; day: string; turns: Turn[] };
function stretches(turns: Turn[]): Stretch[] {
  const out: Stretch[] = [];
  for (const t of turns) {
    const last = out.at(-1), prev = last?.turns.at(-1);
    const gap = prev ? (Date.parse(t.at) - Date.parse(prev.at)) / 60_000 : Infinity;
    if (last && prev && prev.session === t.session && gap < STRETCH_MIN) { last.turns.push(t); last.at = t.at; last.day = t.day; }
    else out.push({ at: t.at, day: t.day, turns: [t] });
  }
  return out;
}
const lineOf = (t: Turn) => t.line === "ok" ? `${kindOf(t.kind)?.mark ?? ""} ${t.summary}` : `(no turn line) ${t.digest}`;

function TurnBox({ s, g, latest, hover, step }: { s: Seat; g: Stretch; latest: boolean; hover: HoverFns; step: Step }) {
  const t = g.turns.at(-1)!, n = g.turns.length;
  const k = kindOf(t.kind);
  const text = n === 1 ? turnText(t) : `${n} turns, ${ago(g.turns[0].ageMin)} to ${ago(t.ageMin)}:\n\n${g.turns.map((x) => `· ${ago(x.ageMin)}: ${lineOf(x)}`).join("\n\n")}\n\nClick to read them.`;
  const enter = (e: React.MouseEvent<HTMLDivElement>) => hover.show({ kind: "turn", text, rect: e.currentTarget.getBoundingClientRect() });
  const click = () => hover.span({ seat: s, title: n === 1 ? lineOf(t) : `${n} turns, the last: ${lineOf(t)}`, day: g.day, n,
    exchanges: g.turns.map((x) => ({ at: x.at, ask: x.ask || "(the CTO's message wasn't kept for this turn)", reply: x.reply || lineOf(x) })) });
  const on = { onMouseEnter: enter, onMouseLeave: hover.leave, onClick: click, style: sized(step) };
  const many = n > 1 ? <span className="flw-n">{n} turns · </span> : null;
  if (t.line !== "ok" || !k) {
    const why = t.line === "none" ? "rules digest" : t.line === "missing" ? "rules digest · no turn line" : "rules digest · turn line malformed";
    return (
      <div className="flw-turn nodigest" {...on}>
        <span className="flw-tag">{many}{why}<span className="flw-ago">{ago(t.ageMin)}</span></span>
        <span className="flw-sum">{t.digest || "no digest"}</span>
      </div>
    );
  }
  // The latest turn is almost only its ~30-word summary (CTO, 2026-12-28); older ones keep their signals.
  return (
    <div className={`flw-turn k-${k.key} ${latest ? "latest" : ""}`} {...on}>
      <span className="flw-kind">{many}{k.mark}{latest ? "" : ` ${k.key}`}<span className="flw-ago">{ago(t.ageMin)}</span></span>
      {!latest && t.signals.length > 0 && <span className="flw-sigs">{t.signals.map((g, i) => <span className="flw-sig" key={i}>{g}</span>)}</span>}
      <span className="flw-sum">{t.summary}</span>
    </div>
  );
}

// Boxes step down with age, drawing the eye to the newest without leaving white space (CTO,
// 2026-12-28, second pass): the newest full size; the three before it as tall but 16% narrower;
// older ones narrower again and a little shorter. All centred on the row's axis.
type Step = { w: number; h: number };
const stepOf = (fromEnd: number): Step => fromEnd === 0 ? { w: 1, h: 1 } : fromEnd <= 3 ? { w: 0.84, h: 1 } : { w: 0.72, h: 0.9 };
const sized = (st: Step) => ({ width: `${Math.round(230 * st.w)}px`, height: `${st.h * 100}%` });
const ago = (m: number | null) => m == null ? "" : m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;

// A recap box (CTO, 2026-12-28): the first quarter of the recap's words; on hover the whole recap;
// a click opens the conversation turns it covers. The box after the newest recap has no recap yet,
// so it shows the first line of the last reply (the turn line, when the agent wrote one).
const quarter = (t: string) => { const w = t.split(/\s+/).filter(Boolean); const n = Math.max(6, Math.ceil(w.length / 4)); return w.length > n ? `${w.slice(0, n).join(" ")} …` : t; };
function RecapBox({ s, r, step, hover }: { s: Seat; r: Recap; step: Step; hover: HoverFns }) {
  const turns = `${r.n} turn${r.n === 1 ? "" : "s"}`;
  const full = r.text ? `${r.text}\n\n${turns} · click to read them` : `Since the last recap, ${turns}. Latest reply opens:\n\n${r.lead}\n\nClick to read them.`;
  return (
    <div className={`flw-turn recap ${r.text ? "" : "open"}`} style={sized(step)}
      onMouseEnter={(e) => hover.show({ kind: "turn", text: full, rect: e.currentTarget.getBoundingClientRect() })} onMouseLeave={hover.leave}
      onClick={() => hover.span({ seat: s, title: r.text || "Since the last recap: no recap yet.", day: r.day, n: r.n, fetch: { session: r.session, at: r.text ? r.at : "" } })}>
      <span className="flw-tag">{r.text ? turns : `since · ${turns}`}<span className="flw-ago">{ago(r.ageMin)}</span></span>
      <span className="flw-sum">{r.text ? quarter(r.text) : quarter(r.lead)}</span>
    </div>
  );
}

// Row height slopes down with quiet (CTO, 2026-12-28): every row the same height when equally recent,
// shorter the longer since the agent last moved, from ROW_MAX (today) to ROW_MIN (QUIET_DAYS or more).
// Boxes are clipped to the row and fade out; the whole text is on hover, or in the agent's panel.
const ROW_MAX = 150, ROW_MIN = 72, QUIET_DAYS = 7;
const rowHeight = (days: number | null) => days == null ? ROW_MIN : Math.round(ROW_MAX - (ROW_MAX - ROW_MIN) * Math.min(days, QUIET_DAYS) / QUIET_DAYS);

// The left anchor (CTO, 2026-12-28): a stripe in the agent's colour with the name, then the agent's
// intent, then space. Intent is now.md's `intent`; until agents write one, what they are doing.
// Distilled intent, for the stripe: the intent up to its first colon or dash, at most 12 words (CTO chose
// this over a separate short field in now.md, 2026-12-28): agents write intent headline first.
const distil = (t: string) => { const w = t.split(/\s*[:;—–]\s|\.\s/)[0].split(/\s+/); return w.length > 12 ? `${w.slice(0, 12).join(" ")} …` : w.join(" "); };
function FlowRow({ s, open, hover, rtl }: { s: Seat; open: () => void; hover: HoverFns; rtl: boolean }) {
  const n = s.now, st = stateOf(n.state);
  const track = useRef<HTMLDivElement>(null);
  // Recaps where the agent's sessions have them; turns from events.jsonl for the rest (Codex, older sessions).
  const flow = [...s.recaps.map((r) => ({ at: r.at, day: r.day, r })), ...stretches(s.turns).map((g) => ({ at: g.at, day: g.day, g }))]
    .sort((x, y) => x.at.localeCompare(y.at)).slice(-12);
  // The stripe's slider (CTO, 2026-12-28): its position is how far toward the newest box the track
  // shows (0 oldest, 1 newest), mirrored with the row; the end buttons jump to the first and last turn.
  const [pos, setPos] = useState(1), [scrolls, setScrolls] = useState(false);
  const sync = () => { const el = track.current; if (!el) return; const max = el.scrollWidth - el.clientWidth; setScrolls(max > 2); const f = max > 0 ? Math.abs(el.scrollLeft) / max : 1; setPos(f); pinned.current = f > 0.995; };
  const go = (f: number) => { const el = track.current; if (!el) return; const max = el.scrollWidth - el.clientWidth; el.scrollLeft = rtl ? -f * max : f * max; };
  // Pinned to the newest on load and whenever the row changes size, unless the CTO has slid away from it.
  const pinned = useRef(true);
  useEffect(() => {
    const el = track.current; if (!el) return;
    const fit = () => { if (pinned.current) el.scrollLeft = rtl ? -el.scrollWidth : el.scrollWidth; sync(); };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [flow.length, rtl]); // eslint-disable-line react-hooks/exhaustive-deps
  const items: React.ReactNode[] = [];
  let day = "";
  flow.forEach((x, i) => {
    if (x.day !== day) { day = x.day; items.push(<span className="flw-day" key={`d${i}`}>{dayLabel(day)}</span>); }
    const step = stepOf(flow.length - 1 - i);
    items.push("r" in x && x.r ? <RecapBox s={s} r={x.r} step={step} hover={hover} key={`r${i}`} />
      : <TurnBox s={s} g={(x as { g: Stretch }).g} latest={i === flow.length - 1} step={step} hover={hover} key={`t${i}`} />);
  });
  const intent = n.intent || n.doing || n.on || s.current || "";
  return (
    <div className={`flw-row ${n.stale ? "stale" : ""}`}
      style={{ "--agent": s.tile?.bg ?? "var(--soft)", "--agent-fg": s.tile?.fg ?? "#fff", "--rowh": `${rowHeight(s.quietDays)}px` } as React.CSSProperties}>
      <div className="flw-stripe" title={`${s.name}: ${s.remit}`}>
        <strong className="flw-name">{s.name}</strong>
        {intent && <span className="flw-sub">{distil(intent)}</span>}
        {scrolls && <span className="flw-slide" style={{ direction: rtl ? "rtl" : "ltr" }}>
          <button className="ib" onClick={() => go(0)} title="First turn" aria-label="First turn"><IconPlayerSkipBack size={13} /></button>
          <input type="range" min={0} max={1000} value={Math.round(pos * 1000)} onChange={(e) => { const f = Number(e.target.value) / 1000; setPos(f); go(f); }} aria-label={`Scroll ${s.name}'s turns`} />
          <button className="ib" onClick={() => go(1)} title="Last turn" aria-label="Last turn"><IconPlayerSkipForward size={13} /></button>
        </span>}
      </div>
      <div className="flw-head">
        {intent && <span className={`flw-intent ${n.intent ? "" : "fallback"}`}>{intent}</span>}
      </div>
      <div className="flw-track" ref={track} onScroll={sync}>
        {items.length ? items : <span className="flw-none meta">no turns</span>}
        <button className={`flw-now st-${n.state}`} onClick={open}
          onMouseEnter={(e) => hover.show({ kind: "now", seat: s, rect: e.currentTarget.getBoundingClientRect() })} onMouseLeave={hover.leave}>
          <span className="flw-kind">Now · {st.mark} {st.name}</span>
          {n.doing && <span className="flw-sum">{n.doing}</span>}
          {s.flowAsks.map((a, i) => <span className={`flw-ask ${a.struck ? "struck" : ""}`} key={i} title={a.struck ? `Answered: ${a.struck}` : "Open"}>{a.struck ? <s>{a.text}</s> : a.text}{a.struck && <em> · {a.struck}</em>}</span>)}
          <span className="meta">{n.updated ? `written ${age(n.ageMin)}` : "no now.md yet"}{n.stale ? " · stale" : ""}</span>
        </button>
      </div>
    </div>
  );
}

// Placed under the box, or above it when there's more room there; scrolls inside; never off screen.
function HoverCard({ h, keep, leave, open }: { h: NonNullable<Hover>; keep: () => void; leave: () => void; open: (s: Seat) => void }) {
  const r = h.rect, below = window.innerHeight - r.bottom, above = r.top;
  const pos: React.CSSProperties = { left: Math.max(8, Math.min(r.left, window.innerWidth - 508)), maxHeight: Math.max(below, above) - 16 };
  if (below >= above) pos.top = r.bottom + 4; else pos.bottom = window.innerHeight - r.top + 4;
  if (h.kind === "turn") return <div className="flw-hover" style={pos} onMouseEnter={keep} onMouseLeave={leave}>{h.text}</div>;
  const s = h.seat, n = s.now, st = stateOf(n.state);
  return (
    <div className="flw-hover now" style={pos} onMouseEnter={keep} onMouseLeave={leave} onClick={() => open(s)} title={`Click to open ${s.name}`}>
      <strong>{s.name} · {st.mark} {st.name}</strong>
      {n.intent && <p><em>Intent:</em> {n.intent}</p>}
      {n.doing && <p><em>Doing:</em> {n.doing}</p>}
      {n.on && <p><em>On:</em> {n.on}</p>}
      {n.waitingOn && <p><em>Waiting on:</em> {n.waitingOn}</p>}
      {n.blockedBy && <p><em>Blocked by:</em> {n.blockedBy}</p>}
      {s.flowAsks.length > 0 && <div><em>Asks</em><ul>{s.flowAsks.map((a, i) => <li key={i}>{a.struck ? <><s>{a.text}</s> · answered: {a.struck}</> : a.text}</li>)}</ul></div>}
      {n.body && <p className="body">{n.body}</p>}
      <span className="meta">{n.updated ? `written ${age(n.ageMin)}` : "no now.md yet"}{n.stale ? " · stale" : ""} · click to open, Esc to close</span>
    </div>
  );
}

// A click on a recap box (CTO, 2026-12-28): every conversation turn it covers, the CTO's message and
// the agent's reply, read from the transcript on demand; then the agent's own actions, as in its drawer.
function SpanDrawer({ x, onClose, openAgent }: { x: Span; onClose: () => void; openAgent: () => void }) {
  const s = x.seat;
  const [ex, setEx] = useState<Exchange[] | null>(x.exchanges ?? null);
  const [err, setErr] = useState("");
  const f = x.fetch;
  useEffect(() => {
    if (!f) return;
    const q = new URLSearchParams({ agent: s.name, session: f.session, at: f.at });
    fetch(`/api/recap?${q}`).then((res) => res.json()).then((j) => j.exchanges ? setEx(j.exchanges) : setErr(j.error ?? "Couldn't read the turns.")).catch(() => setErr("Couldn't read the turns."));
  }, [s.name, f?.session, f?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="drawer" onClick={onClose}>
      <div className="drawer-in flw-span" onClick={(e) => e.stopPropagation()}>
        <div className="dlg-head"><strong>{s.name}</strong><span className="meta grow">{dayLabel(x.day)} · {x.n} turn{x.n === 1 ? "" : "s"}</span>
          <button className="btn" onClick={openAgent}>Open {s.name}</button><button className="btn" onClick={onClose}>Close</button></div>
        <div className="drawer-body">
          <p className="flw-recap">{x.title}</p>
          {err && <p className="meta">{err}</p>}
          {!ex && !err && <p className="meta">Reading the transcript…</p>}
          {ex?.map((e, i) => (
            <div className="flw-ex" key={i}>
              <div className="flw-ask-cto"><span className="flw-tag">CTO · {dayLabel(e.at.slice(0, 10))}</span><p>{e.ask}</p></div>
              <div className="flw-reply" style={{ borderLeftColor: s.tile?.bg ?? "var(--line)" }}><span className="flw-tag">{s.name}</span><p>{e.reply || "(no reply text)"}</p></div>
            </div>))}
        </div>
      </div>
    </div>
  );
}

function Flow({ seats, open }: { seats: Seat[]; open: (s: Seat) => void }) {
  const [hideIdle, setHideIdleS] = useState(false);
  const [span, setSpan] = useState<Span | null>(null);
  // Newest at the right by default; right to left for those who'd rather (CTO, 2026-12-28).
  const [rtl, setRtlS] = useState(false);
  useEffect(() => { setRtlS(localStorage.getItem("board.flowRtl") === "1"); }, []);
  const setRtl = (v: boolean) => { setRtlS(v); localStorage.setItem("board.flowRtl", v ? "1" : "0"); };
  const [hover, setHover] = useState<Hover>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keep = () => { if (closing.current) { clearTimeout(closing.current); closing.current = null; } };
  const fns: HoverFns = { show: (h) => { keep(); setHover(h); }, leave: () => { keep(); closing.current = setTimeout(() => setHover(null), 180); },
    span: (x) => { keep(); setHover(null); setSpan(x); } };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setHover(null); setSpan(null); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => { setHideIdleS(localStorage.getItem("board.flowHideIdle") === "1"); }, []);
  const setHideIdle = (v: boolean) => { setHideIdleS(v); localStorage.setItem("board.flowHideIdle", v ? "1" : "0"); };
  const idle = (s: Seat) => s.now.state === "idle" || s.status === "inactive";
  const rows = [...seats].sort((x, y) => (y.lastActivity || "").localeCompare(x.lastActivity || ""));
  const shown = hideIdle ? rows.filter((s) => !idle(s)) : rows;
  const hidden = rows.length - shown.length;
  return (
    <div className={`flw-root ${rtl ? "rtl" : ""}`}>
      <h4>Agent flow <span className="n">{shown.length}</span>
        <button className="flw-dir" onClick={() => setRtl(!rtl)} title={rtl ? "Newest at the left; click for newest at the right" : "Newest at the right; click for newest at the left"}>{rtl ? "← newest" : "newest →"}</button>
        <label className="flw-ctl" title="Hide agents whose live state is idle"><input type="checkbox" checked={hideIdle} onChange={(e) => setHideIdle(e.target.checked)} /> hide idle{hideIdle && hidden ? ` (${hidden})` : ""}</label>
      </h4>
      {shown.map((s) => <FlowRow s={s} key={`${s.name}-${s.host}`} open={() => open(s)} hover={fns} rtl={rtl} />)}
      {span && <SpanDrawer x={span} onClose={() => setSpan(null)} openAgent={() => { setSpan(null); open(span.seat); }} />}
      {hover && <HoverCard h={hover} keep={keep} leave={fns.leave} open={(s) => { setHover(null); open(s); }} />}
    </div>
  );
}

function Edges({ edges }: { edges: Edge[] }) {
  return <div className="edges">{edges.map((e, i) => (
    <div className={`edge ${e.kind}`} key={i} title={e.why}><strong>{e.from}</strong><span className="arrow">{e.kind === "blocked" ? "⛔ blocked by" : "⏸ waits on"} →</span><strong>{e.to}</strong><span className="meta">{e.why}</span></div>))}</div>;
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
  const [agent, setAgent] = useState<Seat | null>(null);
  const featured = desk.seats.filter((s) => s.featured);
  const boxes = [
    { key: "deps", label: "Who waits on whom", n: desk.edges.length, body: [<Edges edges={desk.edges} key="e" />] },
    // Grouped by agent (CTO, 2026-12-29): one answer form and one Send per agent; Puddlejump's asks, and any
    // ask to talk over with Puddlejump, go by one copy button to its terminal.
    { key: "needs", label: "Needs you", n: desk.asks.length, body: [
      <div className="acts" key="copy"><CopyAsks asks={desk.asks} label={`Copy all ${desk.asks.length} asks for Puddlejump`} /></div>,
      ...[...new Set(desk.asks.map((a) => a.agent))].map((agent) => {
        const mine = desk.asks.filter((a) => a.agent === agent);
        return (
          <div className="askgroup" key={agent}>
            <p><strong>{agent}</strong> <code>agents/{agent.toLowerCase()}/now.md · {age(mine[0].ageMin)}</code></p>
            {IS_PJ(agent)
              ? <>{mine.map((a, i) => <div className="askline" key={i}><p>{a.text}</p></div>)}<div className="acts"><CopyAsks asks={mine} label="Copy for Puddlejump's terminal" /></div></>
              : <AgentAnswers key={mine.map((a) => a.text).join("|")} to={agent} asks={mine.map((a) => a.text)} onDone={() => router.refresh()} />}
          </div>);
      })] },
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
    // Twin panes, 92.5/7.5 as on a Project (CTO, 2026-12-28): the desk, and the Dialogue with Puddlejump.
    <>
      <Twin labels={{ project: "Desk", workflow: "Puddlejump" }} project={
      <section className="project">
        <header className="phead">
          <h2>Puddlejump</h2>
          <p className="intent">Every agent, what they are on, and what they need from you. Click an agent to see their state and message them.</p>
        </header>
        <Flow seats={desk.seats} open={setAgent} />
        <div className="tiles">{featured.map((s) => <Tile s={s} key={s.name} open={() => setAgent(s)} />)}</div>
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
            const rows = desk.seats.filter((s) => !s.featured && s.now.state === st.key);
            return (
              <div className="lane" key={st.key}>
                <h4>{st.mark} {st.name} <span className="n">{rows.length}</span></h4>
                {rows.map((s) => <Card s={s} key={`${s.name}-${s.host}`} />)}
              </div>
            );
          })}
        </div>
      </section>} workflow={
      <Chat who="Puddlejump" role="librarian" slug="puddlejump" d={d} draft={draft} setDraft={setDraft} letsDo={letsDo} hold={hold} box={box}
        start={{ blurb: "A Dialogue with Puddlejump: the team, the gaps, answers and Decisions.", message: "Give me the picture of the team from the desk: agents' now.md, asks, handoffs, reports and gaps, in the four sections." }}
        resetWidth={() => {}} />} />
      {agent && <AgentDrawer s={agent} onClose={() => setAgent(null)} discuss={fill} refresh={() => router.refresh()} />}
    </>
  );
}
