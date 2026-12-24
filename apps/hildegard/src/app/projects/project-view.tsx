// apps/hildegard/src/app/projects/project-view.tsx — the Project side of a Project (CTO, 2026-12-24):
// PM mode. Intent, dates, gates, a rollup of units by state, the orchestrator's snapshot and pace.
// No agent detail: that lives in the Workflow side (hub.tsx). zz/agent-workflow-findings.md, F12.
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Project } from "@/lib/projects";

const DAY = 86_400_000;
const STATE_ORDER = ["⏳", "📝", "📤", "🔍", "✅"];
const STATE_NAME: Record<string, string> = { "⏳": "Pending", "📝": "Handoff drafted", "📤": "With agent", "🔍": "Reviewing", "✅": "Done" };

function timeline(starts: string, ends: string) {
  const s = Date.parse(starts), e = Date.parse(ends), now = Date.now();
  if (isNaN(s) || isNaN(e) || e <= s) return null;
  const pct = Math.min(100, Math.max(0, ((now - s) / (e - s)) * 100));
  return { pct, daysLeft: Math.ceil((e - now) / DAY), week: Math.max(1, Math.ceil((now - s) / (7 * DAY))), weeks: Math.ceil((e - s) / (7 * DAY)) };
}

export default function ProjectView({ p }: { p: Project }) {
  const t = timeline(p.starts, p.ends);
  const counts = STATE_ORDER.map((m) => ({ m, n: p.units.filter((u) => u.mark === m).length }));
  const other = p.units.length - counts.reduce((a, c) => a + c.n, 0);
  const done = counts.find((c) => c.m === "✅")?.n ?? 0;
  const a = p.activity;
  return (
    <div className="pview">
      <section className="pv-head" style={p.color ? { borderLeftColor: p.color } : undefined}>
        <h1>{p.title}</h1>
        <p className="pv-intent">{p.intent}</p>
        <dl className="ov">
          {p.client && <><dt>Client</dt><dd>{p.client}</dd></>}
          <dt>Orchestrator</dt><dd>{p.orchestrator || "none named"}</dd>
          <dt>State</dt><dd>{p.projectState || "—"}</dd>
        </dl>
      </section>

      {t && (
        <section className="panel">
          <h2>Dates</h2>
          <div className="pv-track"><div className="pv-fill" style={{ width: `${t.pct}%`, background: p.color || undefined }} /></div>
          <div className="pv-dates"><span>{p.starts}</span><span>week {t.week} of {t.weeks} · {t.daysLeft >= 0 ? `${t.daysLeft} days left` : `${-t.daysLeft} days over`}</span><span>{p.ends}</span></div>
        </section>
      )}

      <div className="pv-cols">
        <section className="panel">
          <h2>Gates</h2>
          {p.gates.length ? (
            <table className="pv-table"><thead><tr><th>Gate</th><th>Signs</th><th>Target</th><th>State</th></tr></thead>
              <tbody>{p.gates.map((g) => <tr key={g.gate}><td>{g.gate}</td><td>{g.signs}</td><td>{g.target}</td><td>{g.state}</td></tr>)}</tbody></table>
          ) : <p className="meta">No gates in the tracker.</p>}
        </section>

        <section className="panel">
          <h2>Units <span className="meta">{done} of {p.units.length} done</span></h2>
          <div className="pv-bar">
            {counts.filter((c) => c.n).map((c) => <span key={c.m} className={`pv-seg s${STATE_ORDER.indexOf(c.m)}`} style={{ flexGrow: c.n }} title={`${STATE_NAME[c.m]}: ${c.n}`} />)}
          </div>
          <ul className="pv-legend">
            {counts.map((c) => <li key={c.m}>{c.m} {STATE_NAME[c.m]} <b>{c.n}</b></li>)}
            {other > 0 && <li>Other <b>{other}</b></li>}
          </ul>
          <dl className="counters">
            <dt>Commits, 48 h</dt><dd>{a.last48}{a.likely48 ? ` (+${a.likely48} likely)` : ""}</dd>
            <dt>Decisions, 14 d</dt><dd>{a.decisions14}</dd>
            <dt>Reports, 14 d</dt><dd>{a.reports14}</dd>
          </dl>
        </section>
      </div>

      {p.waiting && <section className="panel pv-wait"><h2>Waiting on you</h2><p>{p.waiting}</p></section>}

      {p.snapshot && (
        <section className="panel">
          <h2>Snapshot <span className="meta">{p.snapshot.by}, {p.snapshot.date}{p.snapshot.ageDays > 2 ? ` · ${p.snapshot.ageDays} days old` : ""}</span></h2>
          <div className="pv-md"><Markdown remarkPlugins={[remarkGfm]}>{p.snapshot.text}</Markdown></div>
          {p.snapshot.letsDo && <p><b>Next:</b> {p.snapshot.letsDo}</p>}
        </section>
      )}
    </div>
  );
}
