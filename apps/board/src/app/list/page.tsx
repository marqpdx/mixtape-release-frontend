// apps/board/src/app/list/page.tsx (phase 1 view, kept at /list)
// Phase 1: every agent on the roster, with its recent and upcoming work, and
// what needs the CTO. Read-only; rebuilt from files on each request.
import { loadBoard, type Upcoming, type Work } from "@/lib/sources";

export const dynamic = "force-dynamic";

const day = (d: string) => (d ? d.slice(5) : "");
const age = (d: string | null) => {
  if (!d) return "no recent work";
  const n = Math.round((Date.now() - Date.parse(`${d}T12:00:00`)) / 864e5);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};

function WorkList({ rows, empty }: { rows: (Work | Upcoming)[]; empty: string }) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="work">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="d">{day(r.date)}</span>
          <span>
            {r.title}
            <span className="w">
              {"state" in r ? `${r.state} · ` : `${r.kind} · `}
              <code>{r.where}</code>
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Page() {
  const b = loadBoard();
  const asks = b.needsYou.reduce((n, i) => n + i.asks, 0);
  const active = b.agents.filter((a) => a.status === "active");
  return (
    <main>
      <header className="band">
        <div className="wrap">
          <div className="head">
            <h1>Puddlejump board</h1>
            <span className="meta">
              {active.length} active agents · read-only · built {new Date(b.asOf).toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      <section className="band dark">
        <div className="wrap">
          <div className="head">
            <h2>Needs you</h2>
            <span className="meta">{b.needsYou.length} items · {asks} asks</span>
          </div>
          <div className="grid">
            {b.needsYou.map((i) => (
              <div className="ask" key={i.id}>
                <div className="row between">
                  <span className="row">
                    {i.risk ? <span className={`dot ${i.risk}`} /> : null}
                    <span className="chip">{i.kind}</span>
                    <span className="chip">from {i.from}</span>
                  </span>
                  <span className="big">{i.asks}</span>
                </div>
                <h3>{i.title}</h3>
                <p>{i.body}</p>
                <p style={{ opacity: 0.75, fontSize: 13 }}><code>{i.re}</code></p>
              </div>
            ))}
            {!b.needsYou.length && <p className="meta">Nothing needs you.</p>}
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="head">
            <h2>Agents</h2>
            <span className="meta">Recent: unit reports (and archived agent-inbox updates) and commits with an Agent trailer, last 21 days. Upcoming: current work, open handoffs, board items.</span>
          </div>
          <div className="grid">
            {b.agents.map((a) => {
              const waiting = b.needsYou.filter((i) => i.from === a.name).reduce((n, i) => n + i.asks, 0);
              return (
                <article className={`agent ${a.status !== "active" ? "inactive" : ""}`} key={`${a.name}-${a.host}`}>
                  <div className="row between">
                    <h3>{a.name}</h3>
                    <span className={`state ${waiting ? "wait" : ""}`}>
                      {a.status !== "active" ? "Inactive" : waiting ? `Waiting on you · ${waiting} asks` : `Last seen ${age(a.lastSeen)}`}
                    </span>
                  </div>
                  <div className="meta">
                    {a.model} · {a.harness} · {a.host} · <code>{a.cwd}</code>
                  </div>
                  <div>{a.remit}</div>
                  <div className="dials">
                    <span className="chip on">{a.flow}</span>
                    <span className="chip">bundle {a.bundle}</span>
                    <span className="chip" style={a.flow === "every-step" ? { opacity: 0.5 } : undefined}>{a.velocity}</span>
                    {a.roles.map((r) => <span className="chip" key={r}>{r}</span>)}
                    <span className="meta">{a.dials_set_by === "proposed" ? "dials proposed" : `set by ${a.dials_set_by}`}</span>
                  </div>
                  <h4>Upcoming</h4>
                  <WorkList rows={a.upcoming} empty="Nothing queued in the files." />
                  <h4>Recent</h4>
                  <WorkList rows={a.recent} empty="No updates or trailed commits in 21 days." />
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Stale in the files</h2>
          <div className="cols">
            <div className="col">
              <h3>Handoffs still pending approval</h3>
              <WorkList rows={b.stale.handoffs} empty="None." />
            </div>
            <div className="col">
              <h3>Agent updates with no Resolution</h3>
              <WorkList rows={b.stale.updates} empty="None." />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
