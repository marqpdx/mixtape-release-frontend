"use client";
// apps/hildegard/src/app/projects/twin.tsx — twin panes for a Project (CTO, 2026-12-24): the focused
// side takes 85%, the other 15%; clicking the small side swaps them. Both stay mounted, so the
// Workflow's dialogue keeps its state across swaps. zz/agent-workflow-findings.md, F12.
import { useState, type ReactNode } from "react";

type Side = "project" | "workflow";

export default function Twin({ project, workflow }: { project: ReactNode; workflow: ReactNode }) {
  const [focus, setFocus] = useState<Side>("project");
  const pane = (side: Side, label: string, body: ReactNode) => {
    const big = focus === side;
    return (
      <section className={`twin-pane ${big ? "t-big" : "t-small"}`} style={{ order: big ? 0 : 1 }} aria-label={label}>
        {!big && (
          <button className="twin-swap" onClick={() => setFocus(side)} title={`Open the ${label}`}>
            <span>{label} ⇄</span>
          </button>
        )}
        <div className="twin-body" inert={!big}>{body}</div>
      </section>
    );
  };
  return (
    <div className="twin">
      {pane("project", "Project", project)}
      {pane("workflow", "Workflow", workflow)}
    </div>
  );
}
