"use client";
// apps/hildegard/src/app/projects/hub.tsx — a Project as the CTO's hub (CTO, 2026-12-19):
// overview, Needs you with dispatch, units by state you can click into, and a chat with the
// Project's orchestrator docked beside it. Dispatch sends the item's text to the chat.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { IconArrowBarToDown, IconArrowBarToUp, IconCheck, IconChevronDown, IconChevronRight, IconChevronUp, IconClipboard, IconClipboardCheck, IconCopy, IconMinus, IconRefresh, IconScriptPlus, IconX } from "@tabler/icons-react";
import type { Project, Unit } from "@/lib/projects";
import { useDialogue } from "./use-dialogue";

const STATES = [
  { mark: "⏳", name: "Pending" }, { mark: "📝", name: "Handoff drafted" }, { mark: "📤", name: "With agent" },
  { mark: "🔍", name: "Orchestrator reviewing" }, { mark: "✅", name: "Done" },
];
// ADR status rows a unit's text names (M1–M5, C1–C8, B2 …), worked out from the text (CTO, 2026-12-19)
const rowsNamed = (t: string) => Array.from(new Set(t.match(/\b[A-Z]{1,2}\d+(?:[–-][A-Z]?\d+)?\b/g) ?? []));

// A reply's sections (CTO, 2026-12-19): the orchestrator opens with Orienting (team included),
// then Blocker, Let's do, Informational, one bullet per item. Each item gets Got it (read: it's
// on the Actor now) and Let's do (appends a --- block to the message being written).
export type Kind = "orienting" | "blocker" | "letsdo" | "info";
export const KINDS: { re: RegExp; kind: Kind; label: string }[] = [
  { re: /^orient/i, kind: "orienting", label: "Orienting" },
  { re: /^blocker/i, kind: "blocker", label: "Blocker" },
  { re: /^let.?s do/i, kind: "letsdo", label: "Let's do" },
  { re: /^info/i, kind: "info", label: "Informational" },
];
type Section = { kind?: Kind; label?: string; intro: string[]; items: string[] };
function sections(text: string): Section[] {
  const out: Section[] = [];
  let cur: Section = { intro: [], items: [] };
  for (const raw of text.split("\n")) {
    const h = raw.match(/^#{1,4}\s+(.+?)\s*:?\s*$/) ?? raw.match(/^\*\*([^*]+?):?\*\*:?\s*$/);
    const k = h && KINDS.find((x) => x.re.test(h[1].trim()));
    if (k) { out.push(cur); cur = { kind: k.kind, label: k.label, intro: [], items: [] }; continue; }
    if (cur.kind && /^[-*]\s+/.test(raw)) cur.items.push(raw.replace(/^[-*]\s+/, ""));
    else if (cur.items.length) cur.items[cur.items.length - 1] += "\n" + raw.replace(/^ {2}/, "");
    else cur.intro.push(raw);
  }
  out.push(cur);
  return out.filter((x) => x.kind || x.intro.join("").trim());
}
export const plainText = (md: string) => md.replace(/\*\*|__|`/g, "").replace(/\s*\n\s*/g, " ").trim();
// Let's do (CTO, 2026-12-20): frugal and specific. The orchestrator already has its reply, so the
// block carries the item's tag and its question, not the whole text. If the item ends with
// "Q: …" (the orchestrator's question for the Actor), that question is used and the Actor answers
// after "A:"; otherwise a question that fits the item.
const AGENTS_TAG = /^(Puddlejump|Gwen|Mobile|Mary|Opie|Blue|Max[2LR]?|BA\d)$/;
export function letsDoBlock(kind: Kind, item: string): string {
  const t = plainText(item);
  const tag = t.match(/^\[([^\]]+)\]/)?.[1];
  const body = tag ? t.slice(tag.length + 2).trim() : t;
  const q = body.match(/(?:→\s*)?\bQ:\s*(.+)$/)?.[1]?.trim();
  const head = tag ? `[${tag}]` : `"${body.split(/(?<=[.?!])\s/)[0].slice(0, 90)}"`;
  if (q) return `${head} ${q}\nA: `;
  if (tag && AGENTS_TAG.test(tag)) return `${head} Draft a message for me to give to ${tag}.\nA: `;
  return {
    blocker: `${head} Let's clear this first. What do you need from me?\nA: `,
    letsdo: `${head} Go ahead.\nA: `,
    info: `${head} What should we do with this?\nA: `,
    orienting: `${head} Let's look at this.\nA: `,
  }[kind];
}
// Code blocks in a reply get a copy button: relays ("For Gwen (relay as written):") come as code.
function Pre({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [ok, setOk] = useState(false);
  return (
    <div className="pre-wrap">
      <button className="ib copy" title={ok ? "Copied" : "Copy to clipboard"} onClick={() => { navigator.clipboard.writeText(ref.current?.innerText ?? ""); setOk(true); setTimeout(() => setOk(false), 1500); }}>
        {ok ? <IconClipboardCheck size={15} /> : <IconCopy size={15} />}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}
export const md = (t: string) => <Markdown remarkPlugins={[remarkGfm]} components={{ pre: Pre }}>{t}</Markdown>;

export type Mark = { got?: boolean; did?: boolean; held?: boolean };
export type Held = { key: string; kind: Kind; text: string; at: string };

function Reply({ text, id, marks, mark, letsDo, hold }: {
  text: string; id: string; marks: Record<string, Mark>; mark: (k: string, m: Mark) => void;
  letsDo: (k: Kind, t: string) => void; hold: (key: string, k: Kind, t: string) => void;
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const secs = sections(text);
  if (!secs.some((s) => s.kind)) {
    // A plain reply gets one set of buttons for the whole message (CTO, 2026-12-20)
    const k = `${id}:all`;
    const m = marks[k] ?? {};
    const folded = m.got && !opened[k];
    return (
      <div className="say pj md sorted">
        <div className={`item ${m.got ? "acked" : ""} ${folded ? "folded" : ""} ${m.did ? "did" : ""} ${m.held ? "held" : ""}`}>
          <div className="itext" onClick={() => m.got && setOpened({ ...opened, [k]: !opened[k] })} title={m.got ? (folded ? "Click to expand" : "Click to fold") : undefined}>{md(text)}</div>
          <div className="ibtns">
            <button className={`ib got ${m.got ? "on" : ""}`} onClick={() => { mark(k, { got: !m.got }); setOpened({ ...opened, [k]: false }); }} title="Got it" aria-label="Got it"><IconCheck size={16} /></button>
            <button className={`ib do ${m.did ? "on" : ""}`} onClick={() => { letsDo("letsdo", text); mark(k, { did: true }); }} title={m.did ? "Added" : "Let's do"} aria-label={m.did ? "Added" : "Let's do"}>{m.did ? <IconClipboardCheck size={16} /> : <IconClipboard size={16} />}</button>
            <button className={`ib hold ${m.held ? "on" : ""}`} onClick={() => { if (!m.held) { hold(k, "info", plainText(text)); mark(k, { held: true }); } }} title={m.held ? "Kept" : "Keep"} aria-label={m.held ? "Kept" : "Keep"}><IconScriptPlus size={16} /></button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="say pj md sorted">
      {secs.map((s, i) => (
        <div className={`sec ${s.kind ?? ""}`} key={i}>
          {s.label && <h5>{s.label}</h5>}
          {s.intro.join("\n").trim() && md(s.intro.join("\n"))}
          {s.items.map((it, j) => {
            const k = `${id}:${i}:${j}`;
            const m = marks[k] ?? {};
            const folded = m.got && !opened[k];
            return (
              <div className={`item ${m.got ? "acked" : ""} ${folded ? "folded" : ""} ${m.did ? "did" : ""} ${m.held ? "held" : ""}`} key={j}>
                <div className="itext" onClick={() => m.got && setOpened({ ...opened, [k]: !opened[k] })} title={m.got ? (folded ? "Click to expand" : "Click to fold") : undefined}>{md(it)}</div>
                <div className="ibtns">
                  <button className={`ib got ${m.got ? "on" : ""}`} onClick={() => { mark(k, { got: !m.got }); setOpened({ ...opened, [k]: false }); }} title="Got it" aria-label="Got it"><IconCheck size={16} /></button>
                  <button className={`ib do ${m.did ? "on" : ""}`} onClick={() => { letsDo(s.kind!, it); mark(k, { did: true }); }} title={m.did ? "Added" : "Let's do"} aria-label={m.did ? "Added" : "Let's do"}>{m.did ? <IconClipboardCheck size={16} /> : <IconClipboard size={16} />}</button>
                  <button className={`ib hold ${m.held ? "on" : ""}`} onClick={() => { if (!m.held) { hold(k, s.kind!, plainText(it)); mark(k, { held: true }); } }} title={m.held ? "Kept" : "Keep"} aria-label={m.held ? "Kept" : "Keep"}><IconScriptPlus size={16} /></button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// Unit families: the letters after the prefix (P-B1 → B). Named by the tracker's legend when it
// has one, else by the first unit's opening words.
function families(units: Unit[], legend: Record<string, string> = {}) {
  const m = new Map<string, { key: string; title: string; done: number; total: number }>();
  for (const u of units) {
    const k = u.id.match(/^[A-Z]+-([A-Z]+|\d+)/)?.[1] ?? u.id;
    const f = m.get(k) ?? { key: k, title: legend[k] ?? u.unit.split(/[:(;]/)[0].slice(0, 60), done: 0, total: 0 };
    f.total++; if (u.mark === "✅") f.done++;
    m.set(k, f);
  }
  return [...m.values()];
}

export function Chat({ who, role, slug, start, d, resetWidth, draft, setDraft, letsDo, hold, box, color }: {
  who: string; role: string; slug: string; color?: string; start: { blurb: string; message: string };
  d: ReturnType<typeof useDialogue>; resetWidth: () => void;
  draft: string; setDraft: (s: string) => void; letsDo: (k: Kind, t: string) => void;
  hold: (key: string, k: Kind, t: string) => void; box: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const end = useRef<HTMLDivElement>(null);
  // The dock (CTO, 2026-12-21): its top sits where it lands, then sticks 12px from the top on
  // scroll; its bottom always sits 12px from the bottom of the window. So the dock grows as the
  // page scrolls, the input stays put and only the reply area gets taller.
  const dockRef = useRef<HTMLElement>(null);
  // Step through the CTO's own turns (CTO, 2026-12-21): each lands with its top about 16% down the
  // Dialogue area, so the end of the reply before it still shows. The browser clamps at either end.
  const bodyRef = useRef<HTMLDivElement>(null);
  const toTurn = (dir: 1 | -1) => {
    const b = bodyRef.current; if (!b) return;
    const lead = b.clientHeight * 0.16;
    const anchor = b.scrollTop + lead;
    const tops = Array.from(b.querySelectorAll<HTMLElement>(".say.you")).map((el) => el.offsetTop);
    const t = dir < 0 ? [...tops].reverse().find((y) => y < anchor - 4) : tops.find((y) => y > anchor + 4);
    if (t !== undefined) b.scrollTo({ top: Math.max(0, t - lead), behavior: "smooth" });
    else if (dir > 0) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" });
  };
  useEffect(() => {
    const fit = () => { const el = dockRef.current; if (!el) return;
      if (window.innerWidth <= 1000) { el.style.height = ""; return; }
      el.style.height = `${Math.max(320, window.innerHeight - el.getBoundingClientRect().top - 12)}px`; };
    fit();
    window.addEventListener("scroll", fit, { passive: true }); window.addEventListener("resize", fit);
    return () => { window.removeEventListener("scroll", fit); window.removeEventListener("resize", fit); };
  }, []);
  useEffect(() => { const b = end.current?.closest(".dlg-body"); if (b) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" }); }, [d.lines, d.busy]); // the chat box only; the page stays put (CTO, 2026-12-21)
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const markKey = `board.marks.${slug}.${d.session ?? "new"}`;
  useEffect(() => { try { setMarks(JSON.parse(localStorage.getItem(markKey) ?? "{}")); } catch { setMarks({}); } }, [markKey]);
  const mark = (k: string, m: Mark) => { const n = { ...marks, [k]: { ...marks[k], ...m } }; setMarks(n); localStorage.setItem(markKey, JSON.stringify(n)); };
  // a failed send gives the message back, so nothing typed or added is lost
  const go = async () => { const t = draft.trim(); if (t && !d.busy) { setDraft(""); if (!(await d.send(t))) setDraft(t); } };
  return (
    <aside className="dock" ref={dockRef}>
      <div className={color ? "dlg-head tinted" : "dlg-head"} style={color ? { background: color } : undefined}>
        <strong>{who}</strong><span className="meta">{role}</span>
        <span className="grow" />{/* cost display off for now (CTO, 2026-12-21); d.cost is still tracked */}
        <button className="btn icon" onClick={resetWidth} title="Default size: put the chat back to its default width" aria-label="Default size">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1.5 8h4.5M4 5.5 6.5 8 4 10.5M14.5 8H10M12 5.5 9.5 8l2.5 2.5M8 2.5v11" />
          </svg>
        </button>
      </div>
      <div className="dlg-wrap">
      <div className="dlg-body" ref={bodyRef}>
        {!d.lines.length && (
          <div className="start">
            <p className="empty">{start.blurb}</p>
            <button className="btn primary" onClick={() => d.send(start.message)}>Start with {who}</button>
          </div>
        )}
        {d.lines.map((l, i) => l.who === "you"
          ? <div key={i} className="say you">{l.text}</div>
          : <Reply key={i} id={String(i)} text={l.text} marks={marks} mark={mark} letsDo={letsDo} hold={hold} />)}
        {d.busy && <div className="say pj thinking">{who} is working…</div>}
        {d.err && <div className="say err">{d.err}</div>}
        <div ref={end} />
      </div>
      {d.lines.length > 0 && (
        <div className="turnnav">
          <button className="ib" onClick={() => bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" })} title="Top of the Dialogue" aria-label="Top of the Dialogue"><IconArrowBarToUp size={16} /></button>
          <button className="ib" onClick={() => toTurn(-1)} title="Your previous message" aria-label="Your previous message"><IconChevronUp size={16} /></button>
          <button className="ib" onClick={() => toTurn(1)} title="Your next message" aria-label="Your next message"><IconChevronDown size={16} /></button>
          <button className="ib" onClick={() => bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" })} title="Bottom of the Dialogue" aria-label="Bottom of the Dialogue"><IconArrowBarToDown size={16} /></button>
        </div>
      )}
      </div>
      <form className="dlg-send" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <textarea ref={box} value={draft} onChange={(e) => setDraft(e.target.value)} rows={6} placeholder={`Talk with ${who}…`}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } }} />
        <button className="btn primary" disabled={d.busy || !draft.trim()}>Send ⌘↵</button>
      </form>
    </aside>
  );
}

function Drawer({ u, p, onClose, discuss }: { u: Unit; p: Project; onClose: () => void; discuss: (t: string) => void }) {
  const rows = rowsNamed(`${u.unit} ${u.state}`).filter((r) => !r.startsWith(p.prefix.replace("-", "")));
  return (
    <div className="drawer" onClick={onClose}>
      <div className="drawer-in" onClick={(e) => e.stopPropagation()}>
        <div className="dlg-head"><strong>{u.id}</strong><span className="meta grow">{u.mark} {STATES.find((s) => s.mark === u.mark)?.name}</span><button className="btn" onClick={onClose}>Close</button></div>
        <div className="drawer-body">
          <p>{u.unit}</p>
          <dl>
            <dt>Agent</dt><dd>{u.agent || "—"}</dd>
            <dt>Depends on</dt><dd>{u.dependsOn || "—"}</dd>
            <dt>Claimed by</dt><dd>{u.claimedBy || "—"}</dd>
            {rows.length > 0 && <><dt>Status rows named</dt><dd>{rows.join(", ")}</dd></>}
            <dt>State</dt><dd className="statetext">{u.state}</dd>
          </dl>
          <button className="btn primary" onClick={() => { discuss(`Unit: ${u.id} — ${u.unit}\nState as tracked: ${u.state}`); onClose(); }}>Discuss with {p.orchestrator}</button>
        </div>
      </div>
    </div>
  );
}

// The glance (CTO, 2026-12-20): shapes and colours beside the state pill. Momentum compares the
// last 48 h of Project commits with the 48-h average of the 12 days before; Pace compares units
// done with days gone; Needs you counts what waits on the CTO; the dot is the Snapshot's age.
function Strip({ p, needs }: { p: Project; needs: number }) {
  const a = p.activity;
  const ratio = a.prior48avg ? a.last48 / a.prior48avg : a.last48 ? 2 : 1;
  const mom = ratio >= 1.2 ? { c: "green", s: "▲", w: "rising" } : ratio >= 0.7 ? { c: "orange", s: "►", w: "steady" } : { c: "red", s: "▼", w: "slowing" };
  const span = p.starts && p.ends ? Date.parse(p.ends) - Date.parse(p.starts) : 0;
  const timeShare = span ? Math.min(1, Math.max(0, (Date.now() - Date.parse(p.starts)) / span)) : 0;
  const doneShare = p.units.length ? p.units.filter((u) => u.mark === "✅").length / p.units.length : 0;
  const pace = doneShare >= timeShare ? { c: "green", w: "ahead of the calendar" } : doneShare >= timeShare - 0.15 ? { c: "orange", w: "a little behind the calendar" } : { c: "red", w: "behind the calendar" };
  const age = p.snapshot?.ageDays ?? 99;
  const fresh = age < 1 ? "full" : age < 3 ? "half" : "empty";
  return (
    <div className="strip">
      <span className="chip">{p.projectState}</span>
      {p.priority < 99 && <span className="sig prio" title="The CTO's priority across Projects">#{p.priority}</span>}
      <span className={`sig ${mom.c}`} title={`Momentum ${mom.w}: ${a.last48} commits in 48 h${a.likely48 ? ` (${a.likely48} likely, untagged)` : ""}, against ${a.prior48avg.toFixed(1)} usual`}>{mom.s} {mom.w}</span>
      <span className={`sig ${pace.c}`} title={`Pace: ${Math.round(doneShare * 100)}% of units done, ${Math.round(timeShare * 100)}% of the days gone`}>◆ {Math.round(doneShare * 100)}% / {Math.round(timeShare * 100)}%</span>
      <span className={`sig ${needs ? "hot" : "quiet"}`} title="Items waiting on you">● {needs} for you</span>
      <span className={`sig fresh ${fresh}`} title={p.snapshot ? `Snapshot from ${p.snapshot.date}` : "No Snapshot yet"}><i /> Snapshot {p.snapshot ? (age < 1 ? "today" : `${Math.floor(age)} d old`) : "missing"}</span>
    </div>
  );
}

function Spark({ daily }: { daily: number[] }) {
  const max = Math.max(1, ...daily);
  return (
    <div className="spark" title="Project commits per day, the last 14 days (today at the right)">
      {daily.map((n, i) => <span key={i} className={i >= 12 ? "recent" : ""} style={{ height: `${Math.max(4, (n / max) * 100)}%` }} title={`${13 - i === 0 ? "today" : `${13 - i} d ago`}: ${n}`} />)}
    </div>
  );
}

function Counter({ n, label, trend, title }: { n: number; label: string; trend?: number; title?: string }) {
  return (
    <div className="counter" title={title}>
      <span className="big2">{n}{trend !== undefined && <span className={`tr ${trend > 0.5 ? "up" : trend < -0.5 ? "down" : ""}`}>{trend > 0.5 ? "↑" : trend < -0.5 ? "↓" : "→"}</span>}</span>
      <span className="meta">{label}</span>
    </div>
  );
}

export default function Hub({ p }: { p: Project }) {
  const d = useDialogue(`project.${p.slug}.v3`, p.slug); // v3: fresh start (CTO, 2026-12-19)
  const [draft, setDraft] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const letsDo = (k: Kind, t: string) => {
    setDraft((cur) => `${cur.replace(/\s+$/, "")}${cur.trim() ? "\n\n" : ""}---\n${letsDoBlock(k, t)}`);
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus({ preventScroll: true }); el.selectionStart = el.selectionEnd = el.value.length; el.scrollTop = el.scrollHeight; } });
  };
  // Hold: a near-term list so items don't scroll away (CTO, 2026-12-19); kept in this browser
  // Discuss with … fills the message box and waits, like Let's do (CTO, 2026-12-20)
  const discuss = (t: string) => {
    setDraft((cur) => `${cur.replace(/\s+$/, "")}${cur.trim() ? "\n\n" : ""}${t}\n`);
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus({ preventScroll: true }); el.selectionStart = el.selectionEnd = el.value.length; el.scrollTop = el.scrollHeight; } });
  };
  // Needs you refreshes on demand, or every 10 s while the CTO turns it on (CTO, 2026-12-20).
  // Off by default and paused when the tab is hidden, so an open page costs nothing.
  const router = useRouter();
  const [auto, setAutoS] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState(() => new Date());
  useEffect(() => { setAutoS(localStorage.getItem("board.needsAuto") === "1"); }, []);
  const setAuto = (v: boolean) => { setAutoS(v); localStorage.setItem("board.needsAuto", v ? "1" : "0"); };
  const refresh = () => { router.refresh(); setRefreshedAt(new Date()); };
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 10_000);
    return () => clearInterval(t);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const [holds, setHolds] = useState<Held[]>([]);
  const holdKey = `board.holds.${p.slug}`;
  useEffect(() => { try { setHolds(JSON.parse(localStorage.getItem(holdKey) ?? "[]")); } catch {} }, [holdKey]);
  const saveHolds = (h: Held[]) => { setHolds(h); localStorage.setItem(holdKey, JSON.stringify(h)); };
  const hold = (key: string, kind: Kind, text: string) => { if (!holds.some((h) => h.key === key)) saveHolds([...holds, { key, kind, text, at: new Date().toISOString().slice(0, 16).replace("T", " ") }]); };
  // Any panel minimizes to a pill (CTO, 2026-12-20); kept in this browser
  const [mins, setMins] = useState<string[]>([]);
  useEffect(() => { try { setMins(JSON.parse(localStorage.getItem("board.panelsMin.v2") ?? '["overview","pins","agents","holds","gates","stats"]')); } catch {} }, []);
  const toggleMin = (k: string) => { const n = mins.includes(k) ? mins.filter((x) => x !== k) : [...mins, k]; setMins(n); localStorage.setItem("board.panelsMin.v2", JSON.stringify(n)); };
  const [unit, setUnit] = useState<Unit | null>(null);
  // Lanes collapse and expand (CTO, 2026-12-21), remembered in this browser across Projects.
  const [shut, setShut] = useState<string[]>([]);
  useEffect(() => { try { setShut(JSON.parse(localStorage.getItem("board.lanesShut") ?? "[]")); } catch {} }, []);
  const toggleLane = (m: string) => { const n = shut.includes(m) ? shut.filter((x) => x !== m) : [...shut, m]; setShut(n); localStorage.setItem("board.lanesShut", JSON.stringify(n)); };
  const [fold, setFoldS] = useState(false);
  useEffect(() => { setFoldS(localStorage.getItem("board.panelsFolded") === "1"); }, []);
  const setFold = (v: boolean) => { setFoldS(v); localStorage.setItem("board.panelsFolded", v ? "1" : "0"); };
  // the divider between board and chat drags left and right; the width stays in this browser
  const [dockW, setDockW] = useState(420);
  useEffect(() => { const w = Number(localStorage.getItem("board.dockWidth")); if (w) setDockW(w); }, []);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = dockW;
    let w = w0;
    const move = (ev: PointerEvent) => { w = Math.min(Math.max(300, w0 + (x0 - ev.clientX)), window.innerWidth - 360); setDockW(w); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.body.classList.remove("resizing"); localStorage.setItem("board.dockWidth", String(Math.round(w))); };
    document.body.classList.add("resizing");
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const allNeeds = [
    ...(p.waiting ? [{ title: p.waiting, where: `${p.tracker} (Waiting on the CTO now)` }] : []),
    ...p.pendingHandoffs.map((h) => ({ title: `Handoff awaiting your approval: ${h.title}`, where: h.where })),
    ...p.newReports.map((r) => ({ ...r, report: true })),
  ];
  // Clearing Needs you (CTO, 2026-12-21): kept in this browser, keyed by the item's text, so an
  // item whose text changes in the files comes back. Nothing in the files is changed.
  const clearKey = `board.needsCleared.${p.slug}`;
  const [cleared, setClearedS] = useState<string[]>([]);
  useEffect(() => { try { setClearedS(JSON.parse(localStorage.getItem(clearKey) ?? "[]")); } catch {} }, [clearKey]);
  const setCleared = (c: string[]) => { setClearedS(c); localStorage.setItem(clearKey, JSON.stringify(c)); };
  const needKey = (n: { title: string; where: string }) => `${n.where}\u0000${n.title}`;
  const needs = allNeeds.filter((n) => !cleared.includes(needKey(n)));
  const clearedHere = allNeeds.length - needs.length;
  return (
    <div className="hub" style={{ gridTemplateColumns: `minmax(0,1fr) 10px ${dockW}px` }}>
      <section className="project">
        <header className="phead">
          <h2>{p.title}</h2>
          <p className="intent">{p.intent}</p>
          <Strip p={p} needs={needs.length} />
        </header>

        {(() => {
          // Panels (CTO, 2026-12-19): a box with nothing in it recedes to a pill; the rest fill.
          const open = p.units.filter((u) => u.mark !== "✅");
          const done = p.units.length - open.length;
          const gatesDone = p.gates.filter((g) => g.state.includes("✅")).length;
          const span = p.starts && p.ends ? (Date.parse(p.ends) - Date.parse(p.starts)) / 864e5 : 0;
          const gone = p.starts ? Math.max(0, (Date.now() - Date.parse(p.starts)) / 864e5) : 0;
          const team = Array.from(new Set([...p.team, ...open.map((u) => u.agent.split(/[\s(→,]/)[0]).filter((n) => /^[A-Z][a-z]+$/.test(n))]));
          const agents = team.map((name) => ({ name, units: open.filter((u) => u.agent.toLowerCase().includes(name.toLowerCase())) }));
          const a = p.activity;
          const boxes = [
            { key: "snapshot", label: "Snapshot", n: p.snapshot ? 1 : 0, body: p.snapshot ? [
              <div className="snap" key="s">{md(p.snapshot.text)}</div>,
              <div className="snapfoot" key="f">
                {p.snapshot.letsDo && <button className="letsdo" onClick={() => discuss(`From the Snapshot of ${p.snapshot!.date}: ${p.snapshot!.letsDo}\nLet's discuss this.`)}>{p.snapshot.letsDo} → discuss with {p.orchestrator}</button>}
                <span className="meta">{p.snapshot.by || p.orchestrator}, {p.snapshot.date} · <code>{p.snapshot.path}</code></span>
              </div>] : [] },
            { key: "overview", label: "Overview", n: 1, body: [
              <dl className="ov" key="o">
                <dt>Priority</dt><dd>{p.priority < 99 ? `#${p.priority}` : "not ranked"}</dd>
                <dt>Orchestrator</dt><dd><strong>{p.orchestrator}</strong></dd>
                {p.team.length > 0 && <><dt>Team</dt><dd>{p.team.join(", ")}</dd></>}
                {p.client && <><dt>For</dt><dd>{p.client}</dd></>}
                {p.starts && <><dt>Dates</dt><dd>{p.starts} → {p.ends || "?"}</dd></>}
                <dt>Header</dt><dd><code>{p.path}</code></dd>
                <dt>Tracker</dt><dd><code>{p.tracker}</code></dd>
              </dl>] },
            { key: "pins", label: "Pinned", n: p.pins.length, body: [
              <ul className="pins" key="p">{p.pins.map((t, i) => <li key={i}>{md(t)}</li>)}</ul>,
              <p className="meta" key="h">Ask {p.orchestrator} to pin or unpin a note. <code>{p.pinsPath}</code></p>] },
            { key: "needs", label: "Needs you", n: needs.length, body: needs.map((n, i) => (
              <div className="askline" key={i}>
                <p>{n.title}</p><code>{n.where}</code>
                <div className="acts"><button className="btn" onClick={() => discuss("report" in n ? `Report: ${n.where}` : `Needs you: ${n.title}\n(from ${n.where})`)}>Discuss with {p.orchestrator}</button><button className="btn" onClick={() => setCleared([...cleared, needKey(n)])} title="Clear it here; it comes back if its text changes">Clear</button></div>
              </div>)).concat(needs.length > 1 ? [<div className="acts" key="all"><button className="btn" onClick={() => setCleared([...cleared, ...needs.map(needKey)])}>Clear all</button></div>] : []) },
            { key: "agents", label: "Assigned agents", n: agents.filter((a) => a.units.length).length, body: agents.filter((a) => a.units.length).map((a) => (
              <div className="agentline" key={a.name}>
                <strong>{a.name}</strong>
                <span>{a.units.map((u) => <button className="uchip" key={u.id} onClick={() => setUnit(u)} title={u.unit}>{u.mark} {u.id}</button>)}</span>
              </div>)) },
            { key: "holds", label: "Kept", n: holds.length, body: holds.map((h) => (
              <div className={`hline ${h.kind}`} key={h.key}>
                <p><span className="hk">{KINDS.find((x) => x.kind === h.kind)?.label}</span> {h.text}</p>
                <div className="acts">
                  <button className="ib do" onClick={() => letsDo(h.kind, h.text)} title="Let's do" aria-label="Let's do"><IconClipboard size={16} /></button>
                  <button className="ib" onClick={() => saveHolds(holds.filter((x) => x.key !== h.key))} title="Clear: done with it" aria-label="Clear"><IconX size={16} /></button>
                </div>
              </div>)) },
            { key: "gates", label: "Gates", n: p.gates.length, body: [
              <ul className="work" key="g">{p.gates.map((g) => <li key={g.gate}><span className="d">{g.target}</span><span>{g.gate}<span className="w">{g.signs} · {g.state}</span></span></li>)}</ul>] },
            { key: "stats", label: "Stats", n: p.units.length, body: [
              <div className="stats" key="s">
                <Spark daily={a.daily} />
                <div className="counters">
                  <Counter n={a.last48} label={a.likely48 ? `commits, 48 h (${a.likely48} likely)` : "commits, 48 h"} trend={a.last48 - a.prior48avg} title="Tagged with a Project: trailer or listed in a unit report; 'likely' are older, untagged matches" />
                  <Counter n={a.agents48.length} label="agents active, 48 h" title={a.agents48.join(", ")} />
                  <Counter n={a.reports14} label="unit reports, 14 d" />
                  <Counter n={a.decisions14} label="Decisions, 14 d" />
                </div>
                <div className="stat"><span className="big2">{done}/{p.units.length}</span><span className="meta">units done (today&apos;s list; it grows)</span></div>
                <div className="stat"><span className="big2">{gatesDone}/{p.gates.length}</span><span className="meta">gates passed</span></div>
                {span > 0 && <div className="stat"><span className="big2">{Math.round(gone)}/{Math.round(span)}</span><span className="meta">days of the plan</span></div>}
                <div className="bar2">{STATES.map((st) => { const c = p.units.filter((u) => u.mark === st.mark).length; return c ? <span key={st.mark} style={{ flex: c }} className={`seg s${STATES.indexOf(st)}`} title={`${st.name}: ${c}`}>{st.mark}{c}</span> : null; })}</div>
                <div className="fams">{families(p.units, p.families).map((f) => <span className="fam" key={f.key} title={`${f.title}: ${f.done} of ${f.total} done`}><b>{f.key}</b> {p.families[f.key] ? <span className="famname">{p.families[f.key]}</span> : null} {f.done}/{f.total}</span>)}</div>
              </div>] },
          ];
          const refreshCtl = (
            <span className="refresh">
              <button className="ib" onClick={refresh} title={`Refresh now (last ${refreshedAt.toLocaleTimeString()})`} aria-label="Refresh"><IconRefresh size={15} /></button>
              <label title="Check every 10 seconds while this tab is visible"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> 10s</label>
            </span>
          );
          const full = boxes.filter((b) => b.n > 0 && !mins.includes(b.key));
          const empty = boxes.filter((b) => b.n === 0);
          const minned = boxes.filter((b) => b.n > 0 && mins.includes(b.key));
          return (<>
            <div className="pillbar">
              {minned.map((b) => <button className="pill minned" key={b.key} onClick={() => toggleMin(b.key)} title="Show this panel">{b.label} · {b.n} ▸</button>)}
              {empty.map((b) => <span className="pill" key={b.key}>{b.label} · 0{b.key === "needs" && refreshCtl}{b.key === "needs" && clearedHere > 0 && <button className="ib txt" onClick={() => setCleared([])} title="Show the items you cleared">{clearedHere} cleared · show</button>}</span>)}
              <span className="grow" />
              <button className="btn" onClick={() => setFold(!fold)}>{fold ? `Show panels (${full.length})` : "Hide panels"}</button>
            </div>
            {!fold && <div className="plane">{full.map((b) => <div className={`panel ${b.key}`} key={b.key}><h4>{b.label} <span className="n">{b.n}</span>{b.key === "needs" && refreshCtl}{b.key === "needs" && clearedHere > 0 && <button className="ib txt" onClick={() => setCleared([])} title="Show the items you cleared">{clearedHere} cleared · show</button>}<button className="ib min" onClick={() => toggleMin(b.key)} title="Minimize this panel" aria-label="Minimize"><IconMinus size={14} /></button></h4>{b.body}</div>)}</div>}
          </>);
        })()}

        <div className="lanes" style={{ gridTemplateColumns: STATES.map((s) => shut.includes(s.mark) ? "max-content" : "minmax(180px,1fr)").join(" ") }}>
          {STATES.map((s) => {
            const rows = p.units.filter((u) => u.mark === s.mark);
            const isShut = shut.includes(s.mark);
            return (
              <div className={`lane lane-${s.mark === "✅" ? "done" : "open"}${isShut ? " shut" : ""}`} key={s.mark}>
                <h4><button className="lanehead" onClick={() => toggleLane(s.mark)} aria-expanded={!isShut} title={isShut ? `Expand ${s.name}` : `Collapse ${s.name}`}>{isShut ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />} {s.mark}{isShut ? "" : ` ${s.name}`} <span className="n">{rows.length}</span></button></h4>
                {!isShut && rows.map((u) => (
                  <button className="unit" key={u.id} onClick={() => setUnit(u)}>
                    <span className="uid">{u.id}{p.activity.perUnit[u.id] ? <span className="ucommits" title="Commits tagged for this unit, 14 d"> · {p.activity.perUnit[u.id]} commits</span> : null}{(() => { const k = u.id.match(/^[A-Z]+-([A-Z]+|\d+)/)?.[1]; return k && p.families[k] ? <span className="ufam"> · {p.families[k]}</span> : null; })()}</span>
                    <span className="utext">{u.unit.length > 140 ? `${u.unit.slice(0, 140)}…` : u.unit}</span>
                    <span className="meta">{u.agent}{u.claimedBy ? ` · claimed by ${u.claimedBy}` : ""}</span>
                    {u.dependsOn && u.dependsOn !== "—" && s.mark !== "✅" && <span className="meta">after {u.dependsOn}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </section>
      <div className="split" onPointerDown={drag} onDoubleClick={() => { setDockW(420); localStorage.removeItem("board.dockWidth"); }} title="Drag to resize the chat; double-click to reset" role="separator" aria-orientation="vertical" />
      <Chat who={p.orchestrator} role="orchestrator" slug={p.slug} color={p.color} d={d}
        start={{ blurb: `A Dialogue with ${p.orchestrator}. They start from their newest checkpoint and the tracker.`, message: "Start here: read your newest checkpoint and the tracker, then give me the Project's start-of-session picture in the four sections." }}
        draft={draft} setDraft={setDraft} letsDo={letsDo} hold={hold} box={box} resetWidth={() => { setDockW(420); localStorage.removeItem("board.dockWidth"); }} />
      {unit && <Drawer u={unit} p={p} onClose={() => setUnit(null)} discuss={discuss} />}
    </div>
  );
}
