"use client";
// apps/board/src/app/field.tsx — the board as a space (design note §1a).
// - Agents sit along the inner edges by default (top, from the top left; then
//   down the left side; then the right; then the bottom). Any agent can be
//   dragged anywhere; places are kept in this browser (localStorage).
// - Heat: an agent waiting on the CTO warms over time, faster with velocity and
//   with more asks waiting. Full red after about rate hours × 3 / asks-factor.
// - Orchestrators carry a purple hue and the ◆ emblem.
// - Coverage: how much of the field the tiles may fill (default 45%).
// - Double-click opens an agent to ~90% of the field; the others shrink to their
//   nearest inner edge (top, left or right). Click one to switch; Esc returns.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentView, Board, Item, Upcoming, Work } from "@/lib/sources";

type Rect = { x: number; y: number; w: number; h: number };
type Places = Record<string, { fx: number; fy: number }>;

const GAP = 14;
const RATE_HOURS: Record<string, number> = { fast: 8, medium: 24, slow: 72 };
const keyOf = (a: AgentView) => `${a.name}@${a.host}`;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function heatOf(asks: number, since: string | null, velocity: string, now: number) {
  if (!asks || !since) return 0;
  const hours = Math.max(0, (now - Date.parse(`${since}T12:00:00`)) / 36e5);
  const rate = RATE_HOURS[velocity] ?? RATE_HOURS.medium;
  return clamp(((hours / rate) * Math.max(1, asks / 2)) / 3, 0, 1);
}

function defaultSlots(n: number, W: number, H: number, w: number, h: number): Rect[] {
  const out: Rect[] = [];
  const push = (x: number, y: number) => out.length < n && out.push({ x, y, w, h });
  for (let x = GAP; x + w <= W - GAP; x += w + GAP) push(x, GAP); // top
  for (let y = 2 * GAP + h; y + h <= H - GAP; y += h + GAP) push(GAP, y); // left
  for (let y = 2 * GAP + h; y + h <= H - GAP; y += h + GAP) push(W - GAP - w, y); // right
  for (let x = 2 * GAP + w; x + 2 * w + GAP <= W - GAP; x += w + GAP) push(x, H - GAP - h); // bottom
  let i = 0; // fallback: stack in the middle
  while (out.length < n) { push(W / 2 - w / 2 + (i % 5) * 18, H / 2 - h / 2 + (i % 5) * 18); i++; }
  return out;
}

function Lines({ rows, empty }: { rows: (Work | Upcoming)[]; empty: string }) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="work">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="d">{r.date ? r.date.slice(5) : ""}</span>
          <span>{r.title}<span className="w">{"state" in r ? r.state : r.kind} · <code>{r.where}</code></span></span>
        </li>
      ))}
    </ul>
  );
}

export default function Field({ board }: { board: Board }) {
  const agents = useMemo(() => board.agents.filter((a) => a.status === "active"), [board]);
  const inactive = board.agents.length - agents.length;
  const fieldRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 1200, H: 700 });
  const [now, setNow] = useState(() => Date.parse(board.asOf));
  const [coverage, setCoverage] = useState(45);
  const [places, setPlaces] = useState<Places>({});
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null);

  // measure, tick, restore settings
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    const t = setInterval(() => setNow(Date.now()), 60_000);
    setNow(Date.now());
    try {
      setPlaces(JSON.parse(localStorage.getItem("board.places") ?? "{}"));
      const c = Number(localStorage.getItem("board.coverage"));
      if (c) setCoverage(c);
    } catch {}
    return () => { ro.disconnect(); clearInterval(t); };
  }, []);
  useEffect(() => { localStorage.setItem("board.coverage", String(coverage)); }, [coverage]);
  const savePlaces = (p: Places) => { setPlaces(p); localStorage.setItem("board.places", JSON.stringify(p)); };

  // asks and heat per agent
  const waiting = useMemo(() => {
    const m = new Map<string, { items: Item[]; asks: number; since: string | null }>();
    for (const a of agents) {
      const items = board.needsYou.filter((i) => i.from === a.name);
      const since = items.map((i) => i.created).filter(Boolean).sort()[0] ?? null;
      m.set(keyOf(a), { items, asks: items.reduce((n, i) => n + i.asks, 0), since });
    }
    return m;
  }, [agents, board]);
  const heat = (a: AgentView) => { const w = waiting.get(keyOf(a))!; return heatOf(w.asks, w.since, a.velocity, now); };
  const orphanAsks = board.needsYou.filter((i) => !agents.some((a) => a.name === i.from));

  // tile size from coverage, and each agent's resting rect
  const { W, H } = size;
  const area = (W * H * coverage) / 100 / Math.max(1, agents.length);
  const tw = clamp(Math.sqrt(area * 1.5), 150, 440);
  const th = tw / 1.5;
  const order = useMemo(
    () => [...agents].sort((a, b) => heat(b) - heat(a) || (waiting.get(keyOf(b))!.asks - waiting.get(keyOf(a))!.asks) || String(b.lastSeen).localeCompare(String(a.lastSeen))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agents, waiting, now],
  );
  const slots = defaultSlots(order.length, W, H, tw, th);
  const rest = new Map<string, Rect>();
  order.forEach((a, i) => {
    const p = places[keyOf(a)];
    rest.set(keyOf(a), p ? { x: clamp(p.fx * W, 0, W - tw), y: clamp(p.fy * H, 0, H - th), w: tw, h: th } : slots[i]);
  });

  // expanded layout: panel at ~90%; the others to their nearest inner edge
  const panel: Rect = { x: W * 0.07, y: H * 0.08, w: W * 0.86, h: H * 0.9 };
  const minis = new Map<string, Rect>();
  if (open) {
    const edges: Record<"top" | "left" | "right", { k: string; along: number }[]> = { top: [], left: [], right: [] };
    for (const a of order) {
      const k = keyOf(a);
      if (k === open) continue;
      const r = rest.get(k)!;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const d = { top: cy, left: cx, right: W - cx };
      const e = (Object.keys(d) as (keyof typeof d)[]).reduce((m, k2) => (d[k2] < d[m] ? k2 : m), "top");
      edges[e].push({ k, along: e === "top" ? cx : cy });
    }
    const topH = panel.y - 10, sideW = panel.x - 10;
    edges.top.sort((p, q) => p.along - q.along).forEach(({ k }, i, arr) => {
      const span = (W - 2 * panel.x) / Math.max(1, arr.length);
      minis.set(k, { x: panel.x + i * span + 3, y: 5, w: Math.min(span - 6, 170), h: topH });
    });
    for (const side of ["left", "right"] as const) {
      edges[side].sort((p, q) => p.along - q.along).forEach(({ k }, i, arr) => {
        const span = (H - panel.y) / Math.max(1, arr.length);
        minis.set(k, { x: side === "left" ? 5 : W - 5 - sideW, y: panel.y + i * span + 3, w: sideW, h: Math.min(span - 6, 90) });
      });
    }
  }

  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // dragging (only on the resting field)
  const onDown = (e: React.PointerEvent, a: AgentView) => {
    if (open || e.button !== 0) return;
    const r = rest.get(keyOf(a))!;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ key: keyOf(a), dx: e.clientX - r.x, dy: e.clientY - r.y, x: r.x, y: r.y, moved: false });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    if (open || e.buttons === 0) { setDrag(null); return; } // no stuck drags
    const x = clamp(e.clientX - drag.dx, 0, W - tw), y = clamp(e.clientY - drag.dy, 0, H - th);
    setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - drag.x, y - drag.y) > 4 });
  };
  const onUp = () => {
    if (drag?.moved) savePlaces({ ...places, [drag.key]: { fx: drag.x / W, fy: drag.y / H } });
    setDrag(null);
  };

  const current = open ? agents.find((a) => keyOf(a) === open) : undefined;

  return (
    <div className="space">
      <header className="bar">
        <strong>Puddlejump board</strong>
        <label className="meta">
          Coverage {coverage}%
          <input type="range" min={20} max={80} step={5} value={coverage} onChange={(e) => setCoverage(Number(e.target.value))} />
        </label>
        <button className="btn" onClick={() => savePlaces({})} disabled={!Object.keys(places).length}>Reset places</button>
        <span className="meta">
          {agents.length} agents{inactive ? ` · ${inactive} inactive` : ""} · {board.needsYou.length} items need you
          {orphanAsks.length ? ` (${orphanAsks.length} from outside the roster)` : ""}
        </span>
        <span className="meta grow">read-only · built {board.asOf.slice(11, 16)} UTC</span>
        <a className="meta" href="/list">List view</a>
      </header>

      <div className={`field ${open ? "opened" : ""}`} ref={fieldRef} onPointerMove={onMove} onPointerUp={onUp}>
        {!open && <p className="hint">Double-click an agent to open it · drag to move · Esc returns</p>}
        {order.map((a) => {
          const k = keyOf(a);
          const w = waiting.get(k)!;
          const h = heat(a);
          const isOpen = k === open;
          const dragging = drag?.key === k;
          const r = isOpen ? panel : open ? minis.get(k)! : dragging ? { x: drag.x, y: drag.y, w: tw, h: th } : rest.get(k)!;
          const orch = a.roles.includes("orchestrator");
          const mini = !!open && !isOpen;
          return (
            <section
              key={k}
              className={`tile ${orch ? "orch" : ""} ${isOpen ? "open" : ""} ${mini ? "mini" : ""} ${dragging ? "dragging" : ""} ${h > 0.55 ? "hot" : ""}`}
              style={{ left: r.x, top: r.y, width: r.w, height: r.h, ["--heat" as string]: `${Math.round(h * 85)}%` }}
              onPointerDown={(e) => onDown(e, a)}
              onDoubleClick={() => { if (!open) { setDrag(null); setOpen(k); } }}
              onClick={() => mini && setOpen(k)}
              title={mini ? `${a.name}: click to switch` : undefined}
            >
              <div className="row between">
                <h3>{orch && <span className="emblem" title="orchestrator">◆ </span>}{a.name}</h3>
                {w.asks > 0 && <span className="asks" title={`${w.items.length} items, waiting since ${w.since}`}>{w.asks}</span>}
              </div>
              {!mini && (
                <>
                  <div className="meta">{a.focus}</div>
                  <div className="dials">
                    <span className="chip">{a.flow}</span>
                    <span className="chip">bundle {a.bundle}</span>
                    <span className="chip">{a.velocity}</span>
                    <span className="meta">{a.host}</span>
                  </div>
                  {!isOpen && (
                    <div className="meta small">
                      {w.asks ? `Waiting on you since ${w.since?.slice(5)} · ${w.items[0]?.title ?? ""}` : a.lastSeen ? `Last seen ${a.lastSeen.slice(5)}` : "No recent work"}
                    </div>
                  )}
                </>
              )}
              {isOpen && current && (
                <div className="detail">
                  <div className="cols3">
                    <div>
                      <h4>Waiting on you</h4>
                      {w.items.length ? w.items.map((i) => (
                        <div className="askline" key={i.id}>
                          <strong>{i.title}</strong> <span className="chip">{i.kind}</span>
                          <p>{i.body}</p>
                          <code>{i.re}</code>
                        </div>
                      )) : <p className="empty">Nothing.</p>}
                    </div>
                    <div><h4>Upcoming</h4><Lines rows={a.upcoming} empty="Nothing queued in the files." /></div>
                    <div><h4>Recent</h4><Lines rows={a.recent} empty="No updates or trailed commits in 21 days." /></div>
                  </div>
                  <div className="dialogue">
                    <h4>Dialogue</h4>
                    <p className="empty">
                      Not wired yet. Dialogue threads come after spike 1 (the runner on Cass); until then, answer in the agent&apos;s own session.
                    </p>
                    <textarea disabled placeholder={`Speak with ${a.name}…`} />
                  </div>
                  <button className="btn close" onClick={close}>Back to the board (Esc)</button>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
