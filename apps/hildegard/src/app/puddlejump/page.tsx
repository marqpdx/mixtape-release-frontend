// apps/hildegard/src/app/puddlejump/page.tsx — Puddlejump's desk (CTO, 2026-12-20): every agent,
// what it is on, whether it is blocked or needs the CTO, read from agents/<name>/now.md;
// the gaps; and a Dialogue with Puddlejump. puddlejump agents/README.md is the spec.
import { loadDesk } from "@/lib/desk";
import Desk from "./desk";

export const dynamic = "force-dynamic";

export default function Page() {
  const desk = loadDesk();
  return (
    <div className="pspace">
      <header className="bar">
        <strong>Hildegard</strong>
        <nav className="tabs"><a href="/">Agents</a><a href="/projects">Projects</a><a href="/puddlejump" className="on">Puddlejump</a></nav>
        <span className="meta grow">{desk.seats.length} seats · live state from agents/&lt;name&gt;/now.md · chat runs on this machine</span>
      </header>
      <main className="pmain twin-main"><Desk desk={desk} /></main>
    </div>
  );
}
