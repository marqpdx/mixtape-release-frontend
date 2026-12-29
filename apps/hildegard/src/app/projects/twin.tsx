"use client";
// apps/hildegard/src/app/projects/twin.tsx — twin panes for a Project (CTO, 2026-12-24): the focused
// side is big, the other a strip; clicking the strip swaps them. Both stay mounted, so the
// Workflow's dialogue keeps its state across swaps. zz/agent-workflow-findings.md, F12.
// Sizes (CTO, 2026-12-28): 92.5% / 7.5%, enough to get purchase on the strip and still leave room
// to work. The strip holds two buttons: open it to 35% (live, side by side), and swap. At 35% a
// "Default size" button puts it back to 7.5%. The strip's buttons sit right-justified at any width.
// Also used by /puddlejump (the desk and Puddlejump's chat), with its own labels.
import { useState, type ReactNode } from "react";

type Side = "project" | "workflow";

const IconWide = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M9.5 2.5v11" />
  </svg>
);
const IconDefault = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.5 8h4.5M4 5.5 6.5 8 4 10.5M14.5 8H10M12 5.5 9.5 8l2.5 2.5M8 2.5v11" />
  </svg>
);
const IconSwap = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13" />
  </svg>
);

export default function Twin({ project, workflow, labels = { project: "Project", workflow: "Workflow" } }: {
  project: ReactNode; workflow: ReactNode; labels?: { project: string; workflow: string };
}) {
  const [focus, setFocus] = useState<Side>("project");
  const [wide, setWide] = useState(false); // the other side open to 35%
  const swap = (side: Side) => { setFocus(side); setWide(false); };
  const pane = (side: Side, label: string, body: ReactNode) => {
    const big = focus === side;
    const cls = big ? (wide ? "t-big t-shared" : "t-big") : (wide ? "t-small t-wide" : "t-small");
    return (
      <section className={`twin-pane ${cls}`} style={{ order: big ? 0 : 1 }} aria-label={label}>
        {!big && !wide && <button className="twin-swap" onClick={() => swap(side)} title={`Open the ${label}`} aria-label={`Open the ${label}`} />}
        {!big && (
          <div className="twin-tools">
            {wide
              ? <button className="btn icon" onClick={() => setWide(false)} title={`Default size: the ${label} back to a strip`} aria-label="Default size"><IconDefault /></button>
              : <button className="btn icon" onClick={() => setWide(true)} title={`Open the ${label} to 35%, beside this`} aria-label="Open to 35%"><IconWide /></button>}
            <button className="btn icon" onClick={() => swap(side)} title={`Swap: the ${label} big`} aria-label={`Swap to the ${label}`}><IconSwap /></button>
          </div>
        )}
        <div className="twin-body" inert={!big && !wide}>{body}</div>
      </section>
    );
  };
  return (
    <div className="twin">
      {pane("project", labels.project, project)}
      {pane("workflow", labels.workflow, workflow)}
    </div>
  );
}
