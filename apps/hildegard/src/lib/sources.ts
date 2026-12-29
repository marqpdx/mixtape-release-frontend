// apps/hildegard/src/lib/sources.ts
//
// The board's read model, built on each request from files on the host.
// Nothing is typed twice: agents come from the roster's YAML block, recent
// work from agent-inbox entries and commits' `Agent:` trailers, upcoming
// work from handoffs, board items and the roster's `current` field.
// Read-only: no file is written and no git command changes anything.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import YAML from "yaml";

export const RELEASE_ROOT =
  process.env.RELEASE_ROOT ?? path.resolve(process.cwd(), "../../..");
// Reads by the board's runners stay inside the release tree (CTO, 2026-12-20): Read, Glob and
// Grep are granted for this path only, so ~/.ssh, .env files elsewhere and the locker are out of reach.
export const readScope = () => {
  const r = RELEASE_ROOT.replace(/\/+$/, "");
  return [`Read(/${r}/**)`, `Glob(/${r}/**)`, `Grep(/${r}/**)`];
};
export const PUDDLEJUMP =
  process.env.PUDDLEJUMP_PATH ?? path.join(RELEASE_ROOT, "puddlejump");

const REPOS = [
  "puddlejump",
  "mixtape-release-core",
  "mixtape-release-frontend",
  "mixtape-release-livewire",
  "mixtape-release-stackroom",
  "mixtape-release-switchboard",
  "mixtape-release-daedalus",
  "mixtape-release-inkwell",
  "mixtape-infra",
];
const RECENT_DAYS = Number(process.env.BOARD_RECENT_DAYS ?? 21);

export type TileDefaults = { anchor?: "top-right"; scale?: number; bg?: string; fg?: string; emblem?: string };
export type Agent = {
  name: string;
  host: string;
  cwd: string;
  harness: string;
  model: string;
  remit: string;
  tile?: TileDefaults;
  pair?: string;
  status: string;
  current: string | null;
  flow: string;
  bundle: number;
  velocity: string;
  roles: string[];
  dials_set_by: string;
  since: string;
  seat?: "terminal" | "board";                      // where the CTO talks to the agent (roster, 2026-12-20)
  handover?: { on: string; from: string } | null;   // date and checkpoint a board seat started from
};
export type Work = { date: string; title: string; where: string; kind: "update" | "commit" };
export type Upcoming = { date: string; title: string; where: string; state: string };
export type Item = {
  id: string; to: string; from: string; kind: string; needs: string;
  status: string; asks: number; risk: string; re: string; created: string;
  title: string; body: string; path: string;
};
export type AgentView = Agent & { recent: Work[]; upcoming: Upcoming[]; lastSeen: string | null };
export type Board = {
  asOf: string;
  agents: AgentView[];
  needsYou: Item[];
  stale: { handoffs: Upcoming[]; updates: Work[] };
};

const read = (p: string) => readFileSync(p, "utf8");
const list = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const dateOf = (s: string) => s.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
const named = (text: string, name: string) =>
  new RegExp(`(^|[^A-Za-z0-9])${name}([^A-Za-z0-9]|$)`, "i").test(text);

export function roster(): Agent[] {
  const text = read(path.join(PUDDLEJUMP, "agents/roster.md"));
  const block = text.match(/```yaml\n([\s\S]*?)```/)?.[1] ?? "agents: []";
  const data = YAML.parse(block) as { agents: Agent[] };
  return data.agents.map((a) => ({ ...a, roles: a.roles ?? [], since: String(a.since ?? "") }));
}

function titleOf(file: string, fallback: string): string {
  try {
    const { data, content } = matter(read(file));
    if (typeof data.title === "string") return data.title;
    return content.match(/^# (.+)$/m)?.[1]?.trim() ?? fallback;
  } catch {
    return fallback;
  }
}

// A Resolution counts only when it has text (Opie, 2026-12-28): handoffs and reports carry an empty
// "## Resolution" heading for Puddlejump to fill, and reports mention "Resolution" in their own words.
// Filled forms: text under a "## Resolution" heading, or a line that opens "**Resolution".
export function hasResolution(text: string): boolean {
  if (/^\*\*Resolution\b/m.test(text)) return true;
  const parts = text.split(/^#+\s*Resolution\b[^\n]*$/m);
  return parts.length > 1 && parts.slice(1).some((after) => after.split(/^#+\s/m)[0].trim().length > 0);
}

// Unit reports (agents/<name>/reports/, CTO 2026-12-20) and the archived agent-inbox before them.
export function inbox(): (Work & { agent: string; resolved: boolean })[] {
  const archive = path.join(PUDDLEJUMP, "agents/_archive/agent-inbox");
  const old = list(archive)
    .filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f))
    .map((f) => {
      const p = path.join(archive, f);
      const agent = f.slice(11).split("-")[0];
      return {
        date: dateOf(f), agent, kind: "update" as const,
        title: titleOf(p, f.slice(11 + agent.length + 1, -3).replace(/-/g, " ")),
        where: `agents/_archive/agent-inbox/${f}`,
        resolved: /Resolution/.test(read(p)),
      };
    });
  const root = path.join(PUDDLEJUMP, "agents");
  const reports = list(root).filter((a) => !a.startsWith("_") && existsSync(path.join(root, a, "reports"))).flatMap((a) =>
    list(path.join(root, a, "reports")).filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f)).map((f) => {
      const p = path.join(root, a, "reports", f);
      return {
        date: dateOf(f), agent: a, kind: "update" as const,
        title: titleOf(p, f.slice(11, -3).replace(/-/g, " ")),
        where: `agents/${a}/reports/${f}`,
        resolved: hasResolution(read(p)),
      };
    }));
  return [...old, ...reports];
}

let commitCache: { at: number; rows: (Work & { agents: string })[] } | null = null;
export function commits(): (Work & { agents: string })[] {
  if (commitCache && Date.now() - commitCache.at < 60_000) return commitCache.rows;
  const rows: (Work & { agents: string })[] = [];
  for (const repo of REPOS) {
    const dir = path.join(RELEASE_ROOT, repo);
    if (!existsSync(path.join(dir, ".git"))) continue;
    let out = "";
    try {
      out = execFileSync(
        "git",
        ["-C", dir, "log", `--since=${RECENT_DAYS}.days`, "--date=short",
         "--format=%h%x1f%ad%x1f%s%x1f%(trailers:key=Agent,valueonly,separator=%x2C)%x1e"],
        { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 10_000 },
      );
    } catch {
      continue;
    }
    for (const rec of out.split("\x1e")) {
      const [hash, date, subject, agents] = rec.trim().split("\x1f");
      if (!hash || !agents?.trim()) continue;
      rows.push({ date, title: subject, where: `${repo.replace("mixtape-release-", "")} ${hash}`, kind: "commit", agents });
    }
  }
  commitCache = { at: Date.now(), rows };
  return rows;
}

export function handoffs(): (Upcoming & { agent: string; resolved: boolean })[] {
  const dir = path.join(PUDDLEJUMP, "zz/_handoffs");
  return list(dir)
    .filter((f) => f.startsWith("handoff-") && f.endsWith(".md"))
    .map((f) => {
      const p = path.join(dir, f);
      const text = read(p);
      const approval = text.match(/Approved to send:\s*\**\s*([^*\n]+)/)?.[1]?.trim() ?? "no approval line";
      return {
        date: dateOf(f), agent: f.slice(19).split("-")[0],
        title: titleOf(p, f), where: `zz/_handoffs/${f}`,
        state: /pending/i.test(approval) ? "pending approval" : approval.replace(/^CTO,?\s*/, "approved "),
        resolved: hasResolution(text),
      };
    });
}

function items(): Item[] {
  const dir = path.join(PUDDLEJUMP, "zz/board-prototype/items");
  return list(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const { data, content } = matter(read(path.join(dir, f)));
      const title = content.match(/^# (.+)$/m)?.[1] ?? f;
      return {
        ...(data as Omit<Item, "title" | "body" | "path">),
        asks: Number(data.asks ?? 0),
        created: data.created instanceof Date ? data.created.toISOString().slice(0, 10) : dateOf(String(data.created ?? "")),
        title,
        body: content.replace(/^\s*# .+\n+/, "").trim(),
        path: `zz/board-prototype/items/${f}`,
      } as Item;
    });
}

const open = (i: Item) => !["answered", "closed"].includes(i.status);
const toList = (to: string) => String(to).split(/,\s*/);

export function loadBoard(): Board {
  const agents = roster();
  const ib = inbox();
  const cm = commits();
  const ho = handoffs();
  const it = items();

  const views: AgentView[] = agents.map((a) => {
    const lower = a.name.toLowerCase();
    const recent = [
      ...ib.filter((u) => u.agent === lower),
      ...cm.filter((c) => named(c.agents, a.name)),
    ]
      .sort((x, y) => (x.date < y.date ? 1 : -1))
      .slice(0, 6)
      .map(({ date, title, where, kind }) => ({ date, title, where, kind }));
    const upcoming: Upcoming[] = [
      ...(a.current ? [{ date: a.since, title: a.current, where: "roster: current", state: "current" }] : []),
      ...ho.filter((h) => h.agent === lower && !h.resolved).map(({ date, title, where, state }) => ({ date, title, where, state })),
      ...it.filter((i) => open(i) && toList(i.to).includes(a.name))
        .map((i) => ({ date: i.created, title: i.title, where: i.path, state: `${i.kind}${i.needs !== "none" ? `, needs ${i.needs}` : ""}` })),
    ];
    return { ...a, recent, upcoming, lastSeen: recent[0]?.date ?? null };
  });

  return {
    asOf: new Date().toISOString(),
    agents: views,
    needsYou: it.filter((i) => open(i) && i.needs === "cto-decision"),
    stale: {
      handoffs: ho.filter((h) => !h.resolved && h.state === "pending approval"),
      updates: ib.filter((u) => !u.resolved).map(({ date, title, where, kind, agent }) => ({ date, title: `${agent}: ${title}`, where, kind })),
    },
  };
}
