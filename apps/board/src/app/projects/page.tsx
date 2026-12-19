// apps/board/src/app/projects/page.tsx — the Projects tab (CTO, 2026-12-19).
// Each Project: intent, orchestrator and team, gates, what needs the CTO, and its
// units by execution state (⏳ 📝 📤 🔍 ✅). Read from files; nothing is written here.
import { loadProjects, STATES, type Project } from "@/lib/projects";
import NewProject from "./new-project";

export const dynamic = "force-dynamic";

function ProjectView({ p }: { p: Project }) {
  const needs = [
    ...(p.waiting ? [{ title: p.waiting, where: `${p.tracker} (Waiting on the CTO now)` }] : []),
    ...p.pendingHandoffs.map((h) => ({ title: `Handoff awaiting your approval: ${h.title}`, where: h.where })),
  ];
  return (
    <section className="project">
      <header className="phead">
        <div>
          <h2>{p.title}</h2>
          <p className="intent">{p.intent}</p>
          <p className="meta">
            <span className="chip">{p.projectState}</span> · Orchestrator <strong>{p.orchestrator}</strong>
            {p.team.length ? <> · Team {p.team.join(", ")}</> : null}
            {p.client ? <> · For {p.client}</> : null}
            {p.starts ? <> · {p.starts} → {p.ends || "?"}</> : null}
            {" · "}<code>{p.path}</code>
          </p>
        </div>
      </header>

      <div className="plane">
        <div className="needs">
          <h4>Needs you</h4>
          {needs.length ? needs.map((n, i) => (
            <div className="askline" key={i}><p>{n.title}</p><code>{n.where}</code></div>
          )) : <p className="empty">Nothing waiting on you.</p>}
        </div>
        {p.gates.length > 0 && (
          <div className="gates">
            <h4>Gates</h4>
            <ul className="work">
              {p.gates.map((g) => (
                <li key={g.gate}><span className="d">{g.target}</span><span>{g.gate}<span className="w">{g.signs} · {g.state}</span></span></li>
              ))}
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
                <article className="unit" key={u.id} title={u.state}>
                  <div className="uid">{u.id}</div>
                  <div className="utext">{u.unit.length > 140 ? `${u.unit.slice(0, 140)}…` : u.unit}</div>
                  <div className="meta">{u.agent}{u.claimedBy ? ` · claimed by ${u.claimedBy}` : ""}</div>
                  {u.dependsOn && u.dependsOn !== "—" && s.mark !== "✅" && <div className="meta">after {u.dependsOn}</div>}
                </article>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Page() {
  const projects = loadProjects();
  return (
    <div className="pspace">
      <header className="bar">
        <strong>Puddlejump board</strong>
        <nav className="tabs"><a href="/">Agents</a><a href="/projects" className="on">Projects</a></nav>
        <span className="meta grow">{projects.length} Project{projects.length === 1 ? "" : "s"} · read-only</span>
      </header>
      <main className="pmain">
        <NewProject />
        {projects.length ? projects.map((p) => <ProjectView p={p} key={p.slug} />)
          : <p className="empty">No Projects yet. A Project is <code>zz/projects/&lt;slug&gt;/project.md</code>.</p>}
      </main>
    </div>
  );
}
