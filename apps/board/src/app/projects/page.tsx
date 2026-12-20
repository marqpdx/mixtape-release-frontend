// apps/board/src/app/projects/page.tsx — the Projects tab (CTO, 2026-12-19).
// Each Project: intent, orchestrator and team, gates, what needs the CTO, and its
// units by execution state (⏳ 📝 📤 🔍 ✅). Read from files; nothing is written here.
import { loadProjects } from "@/lib/projects";
import Hub from "./hub";
import NewProject from "./new-project";

export const dynamic = "force-dynamic";

export default function Page() {
  const projects = loadProjects();
  return (
    <div className="pspace">
      <header className="bar">
        <strong>Puddlejump board</strong>
        <nav className="tabs"><a href="/">Agents</a><a href="/projects" className="on">Projects</a><a href="/puddlejump">Puddlejump</a></nav>
        <span className="meta grow">{projects.length} Project{projects.length === 1 ? "" : "s"} · chat runs on this machine</span>
        <NewProject />
      </header>
      <main className="pmain">
        {projects.length ? projects.map((p) => <Hub p={p} key={p.slug} />)
          : <p className="empty">No Projects yet. A Project is <code>zz/projects/&lt;slug&gt;/project.md</code>.</p>}
      </main>
    </div>
  );
}
