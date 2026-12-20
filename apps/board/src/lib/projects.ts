// apps/board/src/lib/projects.ts
//
// The Projects tab's read model (puddlejump zz/design-note-projects.md §4–5).
// A Project is `zz/projects/<slug>/project.md`: its YAML header says who and why.
// Gates and units are read from the orchestrator's tracker (the header's `tracker:`,
// else the project.md itself), never typed in twice. Read-only, rebuilt per request.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { PUDDLEJUMP } from "./sources";

export const STATES = [
  { mark: "⏳", name: "Pending" },
  { mark: "📝", name: "Handoff drafted" },
  { mark: "📤", name: "With agent" },
  { mark: "🔍", name: "Orchestrator reviewing" },
  { mark: "✅", name: "Done" },
] as const;

export type Unit = { id: string; unit: string; agent: string; dependsOn: string; claimedBy: string; state: string; mark: string };
export type Gate = { gate: string; signs: string; target: string; state: string };
export type Project = {
  slug: string; title: string; intent: string; client: string; orchestrator: string; team: string[];
  starts: string; ends: string; projectState: string; prefix: string;
  path: string; tracker: string;
  gates: Gate[]; units: Unit[];
  waiting: string;
  families: Record<string, string>; // the tracker's "**Unit families:**" legend, e.g. { B: "Bazaar build" }          // the tracker's "Waiting on the CTO now" line, as written
  pendingHandoffs: { title: string; where: string }[];
  pins: string[];       // the orchestrator's pinned notes, <tracker folder>/pins.md (CTO, 2026-12-20)
  pinsPath: string;
};

const read = (p: string) => readFileSync(p, "utf8");
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ""));
const plain = (s: string) => s.replace(/\*\*/g, "").replace(/`/g, "").trim();

// Rows of the first markdown table under a `## …<heading>` line.
function table(md: string, heading: RegExp): Record<string, string>[] {
  const lines = md.split("\n");
  const at = lines.findIndex((l) => /^##\s/.test(l) && heading.test(l));
  if (at < 0) return [];
  const rows: string[] = [];
  for (let i = at + 1; i < lines.length && !/^##\s/.test(lines[i]); i++) {
    if (lines[i].startsWith("|")) rows.push(lines[i]);
    else if (rows.length) break;
  }
  if (rows.length < 2) return [];
  const cells = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const head = cells(rows[0]).map((h) => h.toLowerCase());
  return rows.slice(2).map((r) => Object.fromEntries(cells(r).map((c, i) => [head[i] ?? String(i), c])));
}

// Pinned notes: one "- " bullet each in the orchestrator's pins.md (CTO, 2026-12-20).
function pinsOf(rel: string) {
  const abs = path.join(PUDDLEJUMP, rel);
  const pins = existsSync(abs) ? read(abs).split("\n").filter((l) => /^[-*]\s+/.test(l)).map((l) => l.replace(/^[-*]\s+/, "").trim()) : [];
  return { pins, pinsPath: rel };
}

export function loadProjects(): Project[] {
  const dir = path.join(PUDDLEJUMP, "zz/projects");
  if (!existsSync(dir)) return [];
  const pending = handoffsPending();
  return readdirSync(dir).sort().flatMap((slug) => {
    const file = path.join(dir, slug, "project.md");
    if (!existsSync(file)) return [];
    const { data, content } = matter(read(file));
    const trackerRel = typeof data.tracker === "string" ? data.tracker : `zz/projects/${slug}/project.md`;
    const trackerAbs = path.join(PUDDLEJUMP, trackerRel);
    const md = existsSync(trackerAbs) ? matter(read(trackerAbs)).content : content;
    const units: Unit[] = table(md, /Units/i).map((r) => {
      const state = r.status ?? r.state ?? "";
      const mark = STATES.find((s) => state.includes(s.mark))?.mark ?? "⏳";
      return {
        id: plain(r.id ?? ""), unit: plain(r.unit ?? ""), agent: plain(r["agent (model)"] ?? r.agent ?? ""),
        dependsOn: plain(r["depends on"] ?? ""), claimedBy: plain(r["claimed by"] ?? ""), state: plain(state), mark,
      };
    });
    const gates: Gate[] = table(md, /Gates/i).map((r) => ({
      gate: plain(r.gate ?? ""), signs: plain(r["who signs"] ?? ""), target: plain(r.target ?? ""), state: plain(r.state ?? ""),
    }));
    // "**Waiting on the CTO now:**" or "**Waiting on the CTO now (date):**"; only the current part
    const waiting = plain(md.match(/\*\*Waiting on the CTO now[^*]*\*\*:?([^\n]*)/)?.[1] ?? "").split(/\s\*?\*?Waiting on L|\sSettled|\sEarlier:/)[0];
    const legend = md.match(/\*\*Unit families:\*\*([^\n]*)/)?.[1] ?? "";
    const families: Record<string, string> = {};
    for (const part of legend.split(/\s·\s|\.\s/)) {
      const m = part.trim().match(/^([A-Z]+|\d+)\s+(.+)$/);
      if (m) families[m[1]] = m[2].trim();
    }
    return [{
      slug: String(data.slug ?? slug), title: String(data.title ?? slug), intent: String(data.intent ?? data.goal ?? ""),
      client: String(data.client ?? ""), orchestrator: String(data.orchestrator ?? "Puddlejump"),
      team: Array.isArray(data.team) ? data.team.map(String) : [],
      starts: day(data.starts), ends: day(data.ends), projectState: String(data.project_state ?? "opening"),
      prefix: String(data.unit_prefix ?? ""), path: `zz/projects/${slug}/project.md`, tracker: trackerRel,
      gates, units, waiting, families,
      pendingHandoffs: pending.filter((h) => h.text.includes(String(data.slug ?? slug)) || (data.unit_prefix && h.text.includes(`unit ${data.unit_prefix}`)))
        .map(({ title, where }) => ({ title, where })),
      ...pinsOf(path.join(path.dirname(trackerRel), "pins.md")),
    }];
  });
}

function handoffsPending() {
  const dir = path.join(PUDDLEJUMP, "zz/_handoffs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.startsWith("handoff-") && f.endsWith(".md")).flatMap((f) => {
    const text = read(path.join(dir, f));
    const approval = text.match(/Approved to send:\s*\**\s*([^*\n]+)/)?.[1] ?? "";
    if (!/pending/i.test(approval)) return [];
    return [{ title: text.match(/^# (.+)$/m)?.[1] ?? f, where: `zz/_handoffs/${f}`, text }];
  });
}
