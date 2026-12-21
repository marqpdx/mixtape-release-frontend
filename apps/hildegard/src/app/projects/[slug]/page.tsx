// apps/hildegard/src/app/projects/[slug]/page.tsx — one Project's home page (CTO, 2026-12-21).
// The hub that was the Projects tab, now at /projects/<slug>; the tab lists every Project.
import { notFound } from "next/navigation";
import { loadProjects } from "@/lib/projects";
import Hub from "../hub";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = loadProjects().find((x) => x.slug === slug);
  if (!p) notFound();
  return (
    <div className="pspace">
      <header className="bar">
        <strong>Hildegard</strong>
        <nav className="tabs"><a href="/">Agents</a><a href="/projects" className="on">Projects</a><a href="/puddlejump">Puddlejump</a></nav>
        <span className="meta grow"><a href="/projects">All Projects</a> / {p.title}</span>
      </header>
      <main className="pmain"><Hub p={p} /></main>
    </div>
  );
}
