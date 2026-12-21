// apps/hildegard/src/app/projects/page.tsx — the Projects tab: every Project, one card each,
// in the CTO's order (CTO, 2026-12-21). Each card opens the Project's home page, /projects/<slug>.
// Read from files; nothing is written here.
import { loadProjects, STATES } from "@/lib/projects";
import NewProject from "./new-project";

export const dynamic = "force-dynamic";

export default function Page() {
  const projects = [...loadProjects()].sort((a, b) => a.priority - b.priority);
  return (
    <div className="pspace">
      <header className="bar">
        <strong>Hildegard</strong>
        <nav className="tabs"><a href="/">Agents</a><a href="/projects" className="on">Projects</a><a href="/puddlejump">Puddlejump</a></nav>
        <span className="meta grow">{projects.length} Project{projects.length === 1 ? "" : "s"} · chat runs on this machine</span>
        <NewProject />
      </header>
      <main className="pmain">
        {projects.length ? (
          <ul className="plist">
            {projects.map((p) => (
              <li key={p.slug}>
                <a className="pcard" href={`/projects/${p.slug}`}>
                  <span className="pcard-head"><strong>{p.title}</strong><span className="meta">{p.projectState}</span></span>
                  {p.intent && <span className="intent">{p.intent}</span>}
                  <span className="meta">
                    Orchestrator {p.orchestrator}{p.team.length ? ` · team ${p.team.join(", ")}` : ""}
                    {p.starts || p.ends ? ` · ${p.starts}${p.ends ? ` to ${p.ends}` : ""}` : ""}
                  </span>
                  <span className="pcard-units">
                    {STATES.map((s) => {
                      const n = p.units.filter((u) => u.mark === s.mark).length;
                      return n ? <span key={s.mark} title={s.name}>{s.mark} {n}</span> : null;
                    })}
                  </span>
                  {p.waiting && <span className="pcard-wait">Waiting on you: {p.waiting}</span>}
                </a>
              </li>
            ))}
          </ul>
        ) : <p className="empty">No Projects yet. A Project is <code>zz/projects/&lt;slug&gt;/project.md</code>.</p>}
      </main>
    </div>
  );
}
