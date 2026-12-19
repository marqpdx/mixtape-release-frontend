"use client";
// apps/board/src/app/projects/hub.tsx — a Project as the CTO's hub (CTO, 2026-12-19):
// overview, Needs you with dispatch, units by state you can click into, and a chat with the
// Project's orchestrator docked beside it. Dispatch sends the item's text to the chat.
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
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
type Kind = "orienting" | "blocker" | "letsdo" | "info";
const KINDS: { re: RegExp; kind: Kind; label: string }[] = [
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
const plainText = (md: string) => md.replace(/\*\*|__|`/g, "").replace(/\s*\n\s*/g, " ").trim();
const LETS_DO: Record<Kind, (t: string) => string> = {
  blocker: (t) => `I noted that we're blocked: ${t}\nLet's clear this first. Do you want me to create a prompt?`,
  letsdo: (t) => `I noted: ${t}\nLet's do it. Do you want me to create a prompt?`,
  info: (t) => `I noted: ${t}\nLet's act on this. Do you want me to create a prompt?`,
  orienting: (t) => `I noted: ${t}\nLet's look at this together.`,
};
const md = (t: string) => <Markdown remarkPlugins={[remarkGfm]}>{t}</Markdown>;

function Reply({ text, id, acks, ack, letsDo }: { text: string; id: string; acks: Record<string, boolean>; ack: (k: string) => void; letsDo: (k: Kind, t: string) => void }) {
  const secs = sections(text);
  if (!secs.some((s) => s.kind)) return <div className="say pj md">{md(text)}</div>;
  return (
    <div className="say pj md sorted">
      {secs.map((s, i) => (
        <div className={`sec ${s.kind ?? ""}`} key={i}>
          {s.label && <h5>{s.label}</h5>}
          {s.intro.join("\n").trim() && md(s.intro.join("\n"))}
          {s.items.map((it, j) => {
            const k = `${id}:${i}:${j}`;
            return (
              <div className={`item ${acks[k] ? "acked" : ""}`} key={j}>
                <div className="itext">{md(it)}</div>
                <div className="ibtns">
                  <button className={`ib got ${acks[k] ? "on" : ""}`} onClick={() => ack(k)} title="Got it: I've read this">✓</button>
                  <button className="ib do" onClick={() => letsDo(s.kind!, plainText(it))} title="Let's do: add this to my message">Let&apos;s do</button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Chat({ p, d, resetWidth }: { p: Project; d: ReturnType<typeof useDialogue>; resetWidth: () => void }) {
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [d.lines, d.busy]);
  const [acks, setAcks] = useState<Record<string, boolean>>({});
  const ackKey = `board.acks.${p.slug}.${d.session ?? "new"}`;
  useEffect(() => { try { setAcks(JSON.parse(localStorage.getItem(ackKey) ?? "{}")); } catch { setAcks({}); } }, [ackKey]);
  const ack = (k: string) => { const n = { ...acks, [k]: !acks[k] }; setAcks(n); localStorage.setItem(ackKey, JSON.stringify(n)); };
  const box = useRef<HTMLTextAreaElement>(null);
  const letsDo = (k: Kind, t: string) => {
    setDraft((cur) => `${cur.replace(/\s+$/, "")}${cur.trim() ? "\n\n" : ""}---\n\n${LETS_DO[k](t)}\n\n`);
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.selectionStart = el.selectionEnd = el.value.length; el.scrollTop = el.scrollHeight; } });
  };
  const go = () => { const t = draft.trim(); if (t && !d.busy) { setDraft(""); d.send(t); } };
  return (
    <aside className="dock">
      <div className="dlg-head">
        <strong>{p.orchestrator}</strong><span className="meta">orchestrator</span>
        <span className="meta grow">{d.cost ? `$${d.cost.toFixed(2)}` : ""}</span>
        <button className="btn" onClick={resetWidth} title="Put the chat back to its default width">Default size</button>
      </div>
      <div className="dlg-body">
        {!d.lines.length && (
          <div className="start">
            <p className="empty">A Dialogue with {p.orchestrator}. They start from their newest checkpoint and the tracker.</p>
            <button className="btn primary" onClick={() => d.send("Start here: read your newest checkpoint and the tracker, then give me the Project's start-of-session picture in the four sections.")}>Start with {p.orchestrator}</button>
          </div>
        )}
        {d.lines.map((l, i) => l.who === "you"
          ? <div key={i} className="say you">{l.text}</div>
          : <Reply key={i} id={String(i)} text={l.text} acks={acks} ack={ack} letsDo={letsDo} />)}
        {d.busy && <div className="say pj thinking">{p.orchestrator} is working…</div>}
        {d.err && <div className="say err">{d.err}</div>}
        <div ref={end} />
      </div>
      <form className="dlg-send" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <textarea ref={box} value={draft} onChange={(e) => setDraft(e.target.value)} rows={6} placeholder={`Talk with ${p.orchestrator}…`}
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

export default function Hub({ p }: { p: Project }) {
  const d = useDialogue(`project.${p.slug}.v2`, p.slug); // v2: fresh start with sorted replies (CTO, 2026-12-19)
  const [unit, setUnit] = useState<Unit | null>(null);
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
  const needs = [
    ...(p.waiting ? [{ title: p.waiting, where: `${p.tracker} (Waiting on the CTO now)` }] : []),
    ...p.pendingHandoffs.map((h) => ({ title: `Handoff awaiting your approval: ${h.title}`, where: h.where })),
  ];
  return (
    <div className="hub" style={{ gridTemplateColumns: `minmax(0,1fr) 10px ${dockW}px` }}>
      <section className="project">
        <header className="phead">
          <h2>{p.title}</h2>
          <p className="intent">{p.intent}</p>
          <p className="meta">
            <span className="chip">{p.projectState}</span> · Orchestrator <strong>{p.orchestrator}</strong>
            {p.team.length ? <> · Team {p.team.join(", ")}</> : null}
            {p.client ? <> · For {p.client}</> : null}
            {p.starts ? <> · {p.starts} → {p.ends || "?"}</> : null}
            {" · "}<code>{p.path}</code>
          </p>
        </header>

        <div className="plane">
          <div className="needs">
            <h4>Needs you</h4>
            {needs.length ? needs.map((n, i) => (
              <div className="askline" key={i}>
                <p>{n.title}</p><code>{n.where}</code>
                <div className="acts"><button className="btn" disabled={d.busy} onClick={() => d.send(`Needs you: ${n.title}\n(from ${n.where})`)}>Discuss with {p.orchestrator}</button></div>
              </div>
            )) : <p className="empty">Nothing waiting on you.</p>}
          </div>
          {p.gates.length > 0 && (
            <div className="gates">
              <h4>Gates</h4>
              <ul className="work">
                {p.gates.map((g) => <li key={g.gate}><span className="d">{g.target}</span><span>{g.gate}<span className="w">{g.signs} · {g.state}</span></span></li>)}
              </ul>
            </div>
          )}
        </div>

        <div className="lanes">
          {STATES.map((s) => {
            const rows = p.units.filter((u) => u.mark === s.mark);
            return (
              <div className={`lane lane-${s.mark === "✅" ? "done" : "open"}`} key={s.mark}>
                <h4>{s.mark} {s.name} <span className="n">{rows.length}</span></h4>
                {rows.map((u) => (
                  <button className="unit" key={u.id} onClick={() => setUnit(u)}>
                    <span className="uid">{u.id}</span>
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
      <Chat p={p} d={d} resetWidth={() => { setDockW(420); localStorage.removeItem("board.dockWidth"); }} />
      {unit && <Drawer u={unit} p={p} onClose={() => setUnit(null)} discuss={d.send} />}
    </div>
  );
}
