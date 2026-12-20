"use client";
// apps/board/src/app/field.tsx — the board as a space (design note §1a), blank board forward.
// - Every roster agent is a tile: name and remit. Tiles sit along the inner edges
//   (top from the top left, then left, right, bottom); an agent whose roster `tile`
//   says `anchor: top-right` (Puddlejump, our Hildegard) holds the top right corner.
// - Drag to place, drag the corner to resize (both through @dnd-kit/core, already used by
//   apps/crossroads and apps/mixtape); per tile: − / + in 10% steps, background and text colour.
//   These stay in this browser (localStorage) over the roster's `tile` defaults.
// - Density: how much of the field the tiles may fill (default 45%).
// - Light / dark / auto.
// - Double-click opens an agent to ~90% of the field; the others shrink to their
//   nearest of the left, bottom and right edges, and the panel takes the top. Click one
//   to switch; Esc returns.
// - Bundles: a labelled frame (a fieldset) per roster `pair` (first case: Max2 and Max, a
//   Claude Code / Codex relay pair on server hardening; CTO, 2026-12-19). Members keep their
//   own tiles and looks inside it; the frame moves and resizes, and its tiles resize with it.
//   Double-click its label to rename it. Drag a tile into or out of a frame at will:
//   membership is this browser's, over the roster's `pair` (a convenience for the CTO only).
// Heat and role colours (phase 2) are held back until the CTO sets colours.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DndContext, PointerSensor, useDraggable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from "@dnd-kit/core";
import { IconGlobe } from "@tabler/icons-react";
import type { AgentView, Board, TileDefaults, Upcoming, Work } from "@/lib/sources";

type Rect = { x: number; y: number; w: number; h: number };
type Places = Record<string, { fx: number; fy: number }>;
type Look = { bg?: string; fg?: string; scale?: number; aspect?: number };
type Theme = "auto" | "light" | "dark";
type Group = { key: string; label: string };
const LEGEND = 26, PAD = 10, INNER = 8; // frame label height, frame padding, gap between members

const GAP = 16; // 14 + 15% (CTO, 2026-12-18)
const ASPECT = 2.4;
const EMBLEMS: Record<string, typeof IconGlobe> = { globe: IconGlobe };
const keyOf = (a: AgentView) => `${a.name}@${a.host}`;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

function useStored<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s !== null) setV(JSON.parse(s)); } catch {}
  }, [key]);
  const set = (n: T) => { setV(n); localStorage.setItem(key, JSON.stringify(n)); };
  return [v, set] as const;
}

// Walk the inner edges, top → left → right → bottom, skipping the anchored corner.
function layout(sizes: { w: number; h: number; anchored: boolean }[], W: number, H: number): Rect[] {
  const out: Rect[] = new Array(sizes.length);
  let anchorW = 0, anchorH = 0;
  sizes.forEach((s, i) => {
    if (!s.anchored) return;
    out[i] = { x: W - GAP - s.w, y: GAP, w: s.w, h: s.h };
    anchorW = s.w; anchorH = s.h;
  });
  const topLimit = W - GAP - (anchorW ? anchorW + GAP : 0);
  let edge = 0, tx = GAP, topH = 0, ly = 0, lw = 0, ry = 0, bx = 0, mid = 0;
  sizes.forEach((s, i) => {
    if (s.anchored) return;
    const { w, h } = s;
    for (;;) {
      if (edge === 0) {
        if (tx + w <= topLimit) { out[i] = { x: tx, y: GAP, w, h }; tx += w + GAP; topH = Math.max(topH, h); break; }
        edge = 1; ly = GAP + (topH ? topH + GAP : 0); continue;
      }
      if (edge === 1) {
        if (ly + h <= H - GAP) { out[i] = { x: GAP, y: ly, w, h }; ly += h + GAP; lw = Math.max(lw, w); break; }
        edge = 2; ry = GAP + Math.max(topH, anchorH) + GAP; continue;
      }
      if (edge === 2) {
        if (ry + h <= H - GAP) { out[i] = { x: W - GAP - w, y: ry, w, h }; ry += h + GAP; break; }
        edge = 3; bx = GAP + lw + GAP; continue;
      }
      if (edge === 3) {
        if (bx + w <= W - 2 * GAP - w) { out[i] = { x: bx, y: H - GAP - h, w, h }; bx += w + GAP; break; }
        edge = 4; continue;
      }
      out[i] = { x: W / 2 - w / 2 + (mid % 5) * 18, y: H / 2 - h / 2 + (mid % 5) * 18, w, h }; mid++; break;
    }
  });
  return out;
}

// A tile moves with its body and resizes with its corner handle; both are dnd-kit draggables.
function Tile({ id, disabled, className, style, children, onDoubleClick, onClick, title }: {
  id: string; disabled: boolean; className: string; style: React.CSSProperties; children: ReactNode;
  onDoubleClick: () => void; onClick: () => void; title?: string;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id, disabled });
  return (
    <section ref={setNodeRef} {...listeners} {...attributes} role="group" tabIndex={-1}
      className={className} style={style} onDoubleClick={onDoubleClick} onClick={onClick} title={title}>
      {children}
    </section>
  );
}
function ResizeHandle({ id }: { id: string }) {
  const { setNodeRef, listeners } = useDraggable({ id: `resize:${id}` });
  return (
    <span ref={setNodeRef} className="resize" title="Drag to resize"
      onPointerDown={(e) => { listeners?.onPointerDown?.(e); e.stopPropagation(); }}
      onDoubleClick={(e) => e.stopPropagation()} />
  );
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
  const agents = board.agents;
  const inactive = agents.filter((a) => a.status !== "active").length;
  const groups: Group[] = [];
  for (const a of agents) if (a.pair && !groups.some((g) => g.key === `pair:${a.pair}`)) groups.push({ key: `pair:${a.pair}`, label: a.pair });

  const fieldRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 1200, H: 700 });
  const [measured, setMeasured] = useState(false);
  const [density, setDensity] = useStored("board.coverage", 45);
  const [places, setPlaces] = useStored<Places>("board.places", {});
  const [looks, setLooks] = useStored<Record<string, Look>>("board.looks", {});
  const [memberOf, setMemberOf] = useStored<Record<string, string | null>>("board.memberOf", {});
  const [labels, setLabels] = useStored<Record<string, string>>("board.labels", {});
  const [theme, setTheme] = useStored<Theme>("board.theme", "auto");
  const [open, setOpen] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { setSize({ W: el.clientWidth, H: el.clientHeight }); requestAnimationFrame(() => setMeasured(true)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    document.documentElement.style.colorScheme = theme === "auto" ? "light dark" : theme;
  }, [theme]);

  // which frame an agent sits in: this browser's choice, else the roster's `pair`
  const groupOf = (a: AgentView): string | null => {
    const m = memberOf[keyOf(a)];
    if (m !== undefined) return m && groups.some((g) => g.key === m) ? m : null;
    return a.pair ? `pair:${a.pair}` : null;
  };
  const membersOf = (gk: string) => agents.filter((a) => groupOf(a) === gk);
  const labelOf = (g: Group) => labels[g.key] ?? g.label;

  // each tile's look: roster defaults, then this browser's changes
  const lookOf = (k: string, d: TileDefaults = {}) => {
    const l = looks[k] ?? {};
    return { bg: l.bg ?? d.bg, fg: l.fg ?? d.fg, scale: l.scale ?? d.scale ?? 1, aspect: l.aspect ?? ASPECT };
  };
  const setLook = (k: string, patch: Look | null) => {
    const next = { ...looks };
    if (patch === null) delete next[k]; else next[k] = { ...next[k], ...patch };
    setLooks(next);
  };

  // what sits on the field directly: free agents and frames, in roster order
  type Item = { key: string; d: TileDefaults; group?: Group };
  const items: Item[] = [];
  for (const a of agents) {
    const gk = groupOf(a);
    if (!gk) items.push({ key: keyOf(a), d: a.tile ?? {} });
    else if (!items.some((i) => i.key === gk)) items.push({ key: gk, d: { scale: 1.5 }, group: groups.find((g) => g.key === gk)! });
  }
  for (const g of groups) if (!items.some((i) => i.key === g.key)) items.push({ key: g.key, d: { scale: 1.5 }, group: g });

  // sizes from density: the items together fill `density`% of the field
  const { W, H } = size;
  const area = items.reduce((n, i) => n + lookOf(i.key, i.d).scale ** 2, 0) || 1;
  const baseW = clamp(Math.sqrt(((W * H * density) / 100 / area) * ASPECT), 120, 460);
  const sized = items.map((i) => {
    const { scale: s, aspect } = lookOf(i.key, i.d);
    return { w: Math.min(baseW * s, W - 2 * GAP), h: Math.min((baseW * s) / aspect, H - 2 * GAP), anchored: i.d.anchor === "top-right" };
  });
  const slots = layout(sized, W, H);
  const rest = new Map<string, Rect>();
  items.forEach((i, n) => {
    const p = places[i.key];
    const { w, h } = sized[n];
    rest.set(i.key, p ? { x: clamp(p.fx * W, 0, W - w), y: clamp(p.fy * H, 0, H - h), w, h } : slots[n]);
  });

  // a frame's members share its inside, side by side along its longer axis
  const inside = (R: Rect, n: number): Rect[] => {
    const x = R.x + PAD, y = R.y + LEGEND, w = Math.max(0, R.w - 2 * PAD), h = Math.max(0, R.h - LEGEND - PAD);
    const across = w >= h;
    const step = ((across ? w : h) - INNER * (n - 1)) / Math.max(1, n);
    return Array.from({ length: n }, (_, i) => across
      ? { x: x + i * (step + INNER), y, w: step, h }
      : { x, y: y + i * (step + INNER), w, h: step });
  };
  const moved = (base: Rect, k: string): Rect => {
    if (live?.id === k) return { ...base, x: clamp(base.x + live.dx, 0, W - base.w), y: clamp(base.y + live.dy, 0, H - base.h) };
    if (live?.id === `resize:${k}`) return { ...base, w: clamp(base.w + live.dx, 100, W - base.x), h: clamp(base.h + live.dy, 44, H - base.y) };
    return base;
  };
  // every agent's place at rest, and as drawn now (frames carry their members while moving)
  const restOf = new Map<string, Rect>(), shown = new Map<string, Rect>(), frames = new Map<string, Rect>();
  for (const g of groups) {
    const R = rest.get(g.key)!, D = moved(R, g.key);
    frames.set(g.key, D);
    const ms = membersOf(g.key), a0 = inside(R, ms.length), a1 = inside(D, ms.length);
    ms.forEach((m, i) => { restOf.set(keyOf(m), a0[i]); shown.set(keyOf(m), a1[i]); });
  }
  for (const a of agents) {
    const k = keyOf(a);
    if (!restOf.has(k)) { const r = rest.get(k)!; restOf.set(k, r); shown.set(k, moved(r, k)); }
    else if (live?.id === k) shown.set(k, moved(restOf.get(k)!, k));
  }
  const centre = (r: Rect) => ({ cx: r.x + r.w / 2, cy: r.y + r.h / 2 });
  const frameAt = (r: Rect) => {
    const { cx, cy } = centre(r);
    return groups.find((g) => { const f = rest.get(g.key)!; return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h; });
  };
  const dragged = live && agents.find((a) => keyOf(a) === live.id);
  const target = dragged ? frameAt(shown.get(keyOf(dragged))!)?.key : undefined;

  // expanded: the panel takes the top of the field; the others shrink to their
  // nearest of the left, bottom and right edges (CTO, 2026-12-19)
  const side = Math.max(70, W * 0.07), foot = Math.max(44, H * 0.08);
  const panel: Rect = { x: side, y: 8, w: W - 2 * side, h: H - foot - 16 };
  const minis = new Map<string, Rect>();
  if (open) {
    const edges: Record<"left" | "bottom" | "right", { k: string; along: number }[]> = { left: [], bottom: [], right: [] };
    for (const a of agents) {
      const k = keyOf(a);
      if (k === open) continue;
      const { cx, cy } = centre(restOf.get(k)!);
      const d = { left: cx, bottom: H - cy, right: W - cx };
      const e = (Object.keys(d) as (keyof typeof d)[]).reduce((m, k2) => (d[k2] < d[m] ? k2 : m), "left");
      edges[e].push({ k, along: e === "bottom" ? cx : cy });
    }
    const footY = panel.y + panel.h + 6, footH = H - footY - 6;
    edges.bottom.sort((p, q) => p.along - q.along).forEach(({ k }, i, arr) => {
      const span = panel.w / Math.max(1, arr.length);
      minis.set(k, { x: panel.x + i * span + 3, y: footY, w: Math.min(span - 6, 170), h: footH });
    });
    for (const s2 of ["left", "right"] as const) {
      edges[s2].sort((p, q) => p.along - q.along).forEach(({ k }, i, arr) => {
        const span = (H - 16) / Math.max(1, arr.length);
        minis.set(k, { x: s2 === "left" ? 5 : W - side + 5, y: 8 + i * span, w: side - 10, h: Math.min(span - 6, 90) });
      });
    }
  }

  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const onDragMove = (e: DragMoveEvent) => setLive({ id: String(e.active.id), dx: e.delta.x, dy: e.delta.y });
  const onDragEnd = (e: DragEndEvent) => {
    setLive(null);
    const id = String(e.active.id);
    const isResize = id.startsWith("resize:");
    const k = isResize ? id.slice(7) : id;
    const item = items.find((i) => i.key === k);
    const agent = agents.find((a) => keyOf(a) === k);
    if (isResize) {
      const r = rest.get(k);
      if (!r) return;
      const w = clamp(r.w + e.delta.x, 100, W - r.x), h = clamp(r.h + e.delta.y, 44, H - r.y);
      setLook(k, { scale: Math.round((w / baseW) * 100) / 100, aspect: w / h });
      return;
    }
    if (Math.hypot(e.delta.x, e.delta.y) === 0) return;
    const r = agent ? restOf.get(k) : item ? rest.get(k) : undefined;
    if (!r) return;
    const x = clamp(r.x + e.delta.x, 0, W - r.w), y = clamp(r.y + e.delta.y, 0, H - r.h);
    if (agent) {
      // dropped into a frame joins it; dropped on open field stands alone there
      const into = frameAt({ ...r, x, y });
      const was = groupOf(agent);
      if (into) { if (into.key !== was) setMemberOf({ ...memberOf, [k]: into.key }); return; }
      if (was) setMemberOf({ ...memberOf, [k]: null });
    }
    setPlaces({ ...places, [k]: { fx: x / W, fy: y / H } });
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const nextTheme: Record<Theme, Theme> = { auto: "light", light: "dark", dark: "auto" };
  const changed = Object.keys(places).length + Object.keys(looks).length + Object.keys(memberOf).length + Object.keys(labels).length > 0;
  const scaleTools = (k: string, d: TileDefaults) => {
    const s = lookOf(k, d).scale;
    return (<>
      <button onClick={() => setLook(k, { scale: round1(clamp(s - 0.1, 0.5, 3)) })} title="Smaller by 10%">−</button>
      <span>{Math.round(s * 100)}%</span>
      <button onClick={() => setLook(k, { scale: round1(clamp(s + 0.1, 0.5, 3)) })} title="Larger by 10%">+</button>
    </>);
  };

  return (
    <div className="space">
      <header className="bar">
        <strong>Puddlejump board</strong>
        <nav className="tabs"><a href="/" className="on">Agents</a><a href="/projects">Projects</a><a href="/puddlejump">Puddlejump</a></nav>
        <label className="meta">
          Density {density}%
          <input type="range" min={20} max={80} step={5} value={density} onChange={(e) => setDensity(Number(e.target.value))} />
        </label>
        <button className="btn" onClick={() => setTheme(nextTheme[theme])} title="Light, dark, or follow the system">
          {theme === "auto" ? "Auto" : theme === "light" ? "Light" : "Dark"}
        </button>
        <button className="btn" onClick={() => { setPlaces({}); setLooks({}); setMemberOf({}); setLabels({}); }} disabled={!changed} title="Put every tile and bundle back to the roster's defaults">
          Reset tiles
        </button>
        <span className="meta grow">{agents.length} agents{inactive ? ` (${inactive} inactive)` : ""} · read-only</span>
        <a className="meta" href="/list">List view</a>
      </header>

      <DndContext sensors={sensors} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setLive(null)} autoScroll={false}>
      <div className={`field ${open ? "opened" : ""} ${measured ? "measured" : "unmeasured"}`} ref={fieldRef}>
        {!open && <p className="hint">Drag to place · drag into or out of a bundle · hover for size and colour · double-click to open · Esc returns</p>}

        {groups.map((g) => {
          const r = frames.get(g.key)!;
          const dragging = live?.id === g.key || live?.id === `resize:${g.key}`;
          const empty = membersOf(g.key).length === 0;
          return (
            <Tile key={g.key} id={g.key} disabled={!!open}
              className={`frame ${open ? "hidden" : ""} ${dragging ? "dragging" : ""} ${target === g.key ? "target" : ""}`}
              style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
              onDoubleClick={() => setNaming(g.key)} onClick={() => {}}>
              {naming === g.key ? (
                <input className="legend" autoFocus defaultValue={labelOf(g)} onPointerDown={stop}
                  onBlur={(e) => { const v = e.target.value.trim(); const next = { ...labels }; if (v && v !== g.label) next[g.key] = v; else delete next[g.key]; setLabels(next); setNaming(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setNaming(null); }} />
              ) : (
                <span className="legend" title="Double-click to rename">{labelOf(g)}</span>
              )}
              {empty && <p className="empty drop">Drag agents here</p>}
              {!open && (
                <div className="tools" onPointerDown={stop} onDoubleClick={stop}>
                  {scaleTools(g.key, { scale: 1.5 })}
                  {looks[g.key] && <button onClick={() => setLook(g.key, null)} title="Back to the default size">↺</button>}
                </div>
              )}
              {!open && <ResizeHandle id={g.key} />}
            </Tile>
          );
        })}

        {agents.map((a) => {
          const k = keyOf(a);
          const inFrame = !!groupOf(a);
          const look = lookOf(k, a.tile);
          const isOpen = k === open;
          const dragging = live?.id === k || live?.id === `resize:${k}`;
          const r = isOpen ? panel : open ? minis.get(k)! : shown.get(k)!;
          const mini = !!open && !isOpen;
          const Emblem = a.tile?.emblem ? EMBLEMS[a.tile.emblem] : undefined;
          const colour = isOpen ? {} : { background: look.bg, color: look.fg };
          const items = board.needsYou.filter((i) => i.from === a.name);
          return (
            <Tile
              key={k}
              id={k}
              disabled={!!open}
              className={`tile ${isOpen ? "open" : ""} ${mini ? "mini" : ""} ${dragging ? "dragging" : ""} ${inFrame ? "inframe" : ""} ${a.status !== "active" ? "inactive" : ""} ${look.fg ? "inked" : ""}`}
              style={{ left: r.x, top: r.y, width: r.w, height: r.h, ...colour }}
              onDoubleClick={() => { if (!open) { setLive(null); setOpen(k); } }}
              onClick={() => mini && setOpen(k)}
              title={mini ? `${a.name}: click to switch` : undefined}
            >
              <h3 className="name">
                {Emblem && <Emblem size={mini ? 14 : 18} stroke={1.75} aria-label={a.tile?.emblem} />}
                {a.name}
              </h3>
              {!mini && <div className="remit">{a.remit}</div>}

              {!open && (
                <div className="tools" onPointerDown={stop} onDoubleClick={stop}>
                  {!inFrame && scaleTools(k, a.tile ?? {})}
                  <label title="Background colour">bg<input type="color" value={look.bg ?? "#ffffff"} onChange={(e) => setLook(k, { bg: e.target.value })} /></label>
                  <label title="Text colour">Aa<input type="color" value={look.fg ?? "#1b2324"} onChange={(e) => setLook(k, { fg: e.target.value })} /></label>
                  {looks[k] && <button onClick={() => setLook(k, null)} title="Back to the roster's look">↺</button>}
                </div>
              )}
              {!open && !inFrame && <ResizeHandle id={k} />}

              {isOpen && (
                <div className="detail">
                  <div className="meta">{a.model} · {a.harness} · {a.host} · <code>{a.cwd}</code></div>
                  <div className="cols3">
                    <div>
                      <h4>Waiting on you</h4>
                      {items.length ? items.map((i) => (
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
                    <p className="empty">Not wired yet. Dialogue threads come after spike 1 (the runner on Cass); until then, answer in the agent&apos;s own session.</p>
                    <textarea disabled placeholder={`Speak with ${a.name}…`} />
                  </div>
                  <button className="btn close" onClick={close}>Back to the board (Esc)</button>
                </div>
              )}
            </Tile>
          );
        })}
      </div>
      </DndContext>
    </div>
  );
}
