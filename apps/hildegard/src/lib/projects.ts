// apps/hildegard/src/lib/projects.ts
//
// The Projects tab's read model (puddlejump zz/design-note-projects.md §4–5).
// A Project is `zz/projects/<slug>/project.md`: its YAML header says who and why.
// Gates and units are read from the orchestrator's tracker (the header's `tracker:`,
// else the project.md itself), never typed in twice. Read-only, rebuilt per request.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { execFileSync } from "node:child_process";
import { PUDDLEJUMP, RELEASE_ROOT } from "./sources";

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
  color: string;        // the Project's colour, project.md `color:` (CTO, 2026-12-21); "" when unset
  path: string; tracker: string;
  gates: Gate[]; units: Unit[];
  waiting: string;
  families: Record<string, string>; // the tracker's "**Unit families:**" legend, e.g. { B: "Bazaar build" }          // the tracker's "Waiting on the CTO now" line, as written
  pendingHandoffs: { title: string; where: string }[];
  newReports: { title: string; where: string }[]; // unit reports naming this Project that the tracker doesn't cite yet
  pins: string[];       // the orchestrator's pinned notes, <tracker folder>/pins.md (CTO, 2026-12-20)
  pinsPath: string;
  priority: number;     // the CTO's order across Projects (1 = first); 99 when unset
  snapshot: Snapshot | null; // the orchestrator's narrative, zz/projects/<slug>/snapshot.md
  activity: Activity;
};
export type Snapshot = { date: string; by: string; text: string; letsDo: string; path: string; ageDays: number };
// Velocity read from git and files (CTO, 2026-12-20; decisions/records/2026-12-20-project-commit-trailer.md).
// A commit counts for a Project when it has a `Project: <slug>` trailer or a team unit report lists it;
// before 2026-12-20 a team Agent: trailer or a Project keyword makes it "likely", counted apart.
export type Activity = { daily: number[]; last48: number; likely48: number; perUnit: Record<string, number>; prior48avg: number; agents48: string[]; decisions14: number; reports14: number };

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
      prefix: String(data.unit_prefix ?? ""), color: /^#[0-9a-fA-F]{6}$/.test(String(data.color ?? "")) ? String(data.color) : "", path: `zz/projects/${slug}/project.md`, tracker: trackerRel,
      gates, units, waiting, families,
      pendingHandoffs: pending.filter((h) => h.text.includes(String(data.slug ?? slug)) || (data.unit_prefix && h.text.includes(`unit ${data.unit_prefix}`)))
        .map(({ title, where }) => ({ title, where })),
      newReports: reportsNotTakenIn(String(data.slug ?? slug), String(data.orchestrator ?? ""), md),
      ...pinsOf(path.join(path.dirname(trackerRel), "pins.md")),
      priority: Number(data.priority ?? 99),
      snapshot: snapshotOf(slug),
      activity: activityOf(String(data.slug ?? slug), Array.isArray(data.team) ? data.team.map(String) : [],
        Array.isArray(data.keywords) ? data.keywords.map(String) : [], String(data.unit_prefix ?? "")),
    }];
  }).sort((a, b) => a.priority - b.priority);
}

// The newest Snapshot: snapshot.md, YAML (date, by, lets_do) over a few paragraphs in the
// orchestrator's own voice. Older ones stay in its git history.
function snapshotOf(slug: string): Snapshot | null {
  const rel = `zz/projects/${slug}/snapshot.md`;
  const abs = path.join(PUDDLEJUMP, rel);
  if (!existsSync(abs)) return null;
  const { data, content } = matter(read(abs));
  const date = day(data.date ?? data.last_updated);
  const text = content.replace(/^#\s.*$/m, "").replace(/^>\s.*$/gm, "").trim();
  return { date, by: String(data.by ?? ""), text, letsDo: String(data.lets_do ?? ""), path: rel,
    ageDays: date ? Math.max(0, (Date.now() - Date.parse(date)) / 864e5) : 99 };
}

const REPOS = ["puddlejump", "mixtape-release-core", "mixtape-release-frontend"];
function activityOf(slug: string, team: string[], keywords: string[], prefix: string): Activity {
  const now = Date.now() / 1000;
  const daily = Array(14).fill(0) as number[];
  const agents = new Set<string>();
  const perUnit: Record<string, number> = {};
  let last48 = 0, likely48 = 0, prior = 0;
  const words = [slug, ...keywords].filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const about = new RegExp(`(${[...words, prefix ? `\\b${prefix}[A-Z]*\\d` : ""].filter(Boolean).join("|")})`, "i");
  const CUTOVER = Date.parse("2026-12-20") / 1000;
  const listed = reportedHashes(slug, team);
  for (const repo of REPOS) {
    let out = "";
    try { out = execFileSync("git", ["-C", path.join(RELEASE_ROOT, repo), "log", "--since=14.days", "--format=%H%x1f%ct%x1f%(trailers:key=Agent,valueonly,separator=%x2C)%x1f%(trailers:key=Project,valueonly,separator=%x1d)%x1f%B%x1e"], { encoding: "utf8", maxBuffer: 8 << 20 }); } catch { continue; }
    for (const rec of out.split("\x1e")) {
      const [hash, ts, agent = "", proj = "", body = ""] = rec.trim().split("\x1f");
      if (!ts) continue;
      const mine = proj.split("\x1d").filter((l) => l.trim().startsWith(slug));
      const who = team.filter((t) => new RegExp(`\\b${t}\\b`).test(agent));
      const sure = mine.length > 0 || listed.some((h) => hash.startsWith(h));
      const likely = !sure && Number(ts) < CUTOVER && (who.length > 0 || about.test(body));
      if (!sure && !likely) continue;
      const age = now - Number(ts);
      const d = Math.floor(age / 86400);
      if (d < 14) daily[13 - d]++;
      for (const l of mine) { const u = l.match(/unit\s+([A-Z]+-[A-Z]*\d+)/)?.[1]; if (u) perUnit[u] = (perUnit[u] ?? 0) + 1; }
      if (age < 172800) { last48++; if (likely) likely48++; who.forEach((w) => agents.add(w)); } else prior++;
    }
  }
  const recent = (dir: string, test: (t: string) => boolean) => {
    const abs = path.join(PUDDLEJUMP, dir);
    if (!existsSync(abs)) return 0;
    return readdirSync(abs).filter((f) => f.endsWith(".md")).filter((f) => {
      const d = f.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
      return d && now - Date.parse(d) / 1000 < 14 * 86400 && test(read(path.join(abs, f)));
    }).length;
  };
  const decisions14 = recent("decisions/records", (t) => about.test(t));
  const reports14 = team.reduce((n, t) => n + recent(`agents/${t.toLowerCase()}/reports`, () => true), 0);
  return { daily, last48, likely48, perUnit, prior48avg: prior / 6, agents48: [...agents], decisions14, reports14 };
}

// Commit hashes (7+ hex) named in the team's unit reports that name this Project.
function reportedHashes(slug: string, team: string[]): string[] {
  const out: string[] = [];
  for (const t of team) {
    const dir = path.join(PUDDLEJUMP, "agents", t.toLowerCase(), "reports");
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const text = read(path.join(dir, f));
      if (!text.includes(slug)) continue;
      out.push(...(text.match(/\b[0-9a-f]{7,40}\b/g) ?? []));
    }
  }
  return out;
}

// New unit reports (CTO, 2026-12-21, option A): any agent's report whose work_effort names
// "Project <slug>", other than the orchestrator's own, is new until the tracker cites its path
// (the orchestrator lists it under "Reports taken in" when they review it).
function reportsNotTakenIn(slug: string, orchestrator: string, tracker: string) {
  const root = path.join(PUDDLEJUMP, "agents");
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((a) => !a.startsWith("_") && a !== orchestrator.toLowerCase()).flatMap((a) => {
    const dir = path.join(root, a, "reports");
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((f) => f.endsWith(".md")).flatMap((f) => {
      const rel = `agents/${a}/reports/${f}`;
      if (tracker.includes(rel)) return [];
      try {
        const { data } = matter(read(path.join(dir, f)));
        const effort = String(data.work_effort ?? "");
        if (!new RegExp(`Project ${slug}\\b`).test(effort)) return [];
        const unit = effort.match(/unit\s+([A-Za-z0-9-]+)/)?.[1];
        return [{ title: `New report · ${String(data.agent ?? a)}${unit ? ` · [${unit}]` : ""} · ${String(data.title ?? f)}`, where: rel }];
      } catch { return []; }
    });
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
