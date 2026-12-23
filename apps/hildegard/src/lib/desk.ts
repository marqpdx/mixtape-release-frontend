// apps/hildegard/src/lib/desk.ts — /puddlejump's read model (CTO, 2026-12-20).
//
// Every agent, what it is on and whether it needs the CTO, read from each agent's own
// agents/<name>/now.md (puddlejump agents/README.md §1), with the roster as the list of
// seats. Plus the checks of §5: commits no report lists, Decisions proposed but not
// committed, stale live state, and the handoffs and reports waiting on the CTO or Puddlejump.
// Read-only, rebuilt per request.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { PUDDLEJUMP, commits, handoffs, inbox, roster, type Agent } from "./sources";

import { DESK_STATES, type DeskState, type Now, type Seat, type Ask, type Gap, type Desk, type Edge, type Report } from "./desk-shared";

// The first agents Hildegard serves as tiles (CTO, 2026-12-20): Mary and Gwen on the Pilot, Opie and
// BA2 outside any Project. The rest stay in the lanes below until their turn.
const FEATURED = ["Mary", "Gwen", "Opie", "BA2"];
export { DESK_STATES };
export type { DeskState, Now, Seat, Ask, Gap, Desk };

// Reporting regime starts here; older commits were reported through agent-inbox.
const REGIME = "2026-12-20";
const STALE_MIN = Number(process.env.BOARD_STALE_MINUTES ?? 240);
const read = (p: string) => readFileSync(p, "utf8");
const str = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v));

function nowOf(dir: string, a: Agent): Now {
  const file = path.join(PUDDLEJUMP, "agents", dir, "now.md");
  const ans = path.join(PUDDLEJUMP, "agents", dir, "answers");
  const answersPending = existsSync(ans) ? readdirSync(ans).filter((f) => f.endsWith(".md")).length : 0;
  const empty: Now = { state: a.status === "inactive" ? "idle" : "unreported", on: a.current ?? "", doing: "", asks: [], blockedBy: "", waitingOn: "",
    lastCommit: "", model: a.model, updated: "", ageMin: null, stale: false, answersPending, proposed: [], body: "" };
  if (!existsSync(file)) return empty;
  try {
    const raw = read(file);
    const { data, content } = matter(raw);
    // YAML reads a timestamp with no zone ("2026-12-23T10:13", "2026-12-23 09:40") as UTC, but
    // agents write the laptop's local clock: read a zoneless value as local time instead.
    const rawUpdated = raw.match(/^updated:\s*["']?([^"'\n]+?)["']?\s*$/m)?.[1] ?? "";
    const zoneless = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(rawUpdated);
    const updated = (zoneless ? new Date(rawUpdated.replace(" ", "T")).toISOString() : str(data.updated))
      || statSync(file).mtime.toISOString();
    const t = Date.parse(updated);
    const ageMin = Number.isNaN(t) ? null : Math.round((Date.now() - t) / 60_000);
    const state = (DESK_STATES.find((s) => s.key === data.state)?.key ?? "working") as DeskState;
    return {
      state, on: str(data.on), doing: str(data.doing),
      asks: Array.isArray(data.asks) ? data.asks.map(str).filter(Boolean) : [],
      blockedBy: str(data.blocked_by), waitingOn: str(data.waiting_on), lastCommit: str(data.last_commit),
      model: str(data.model) || a.model, updated, ageMin,
      stale: state !== "idle" && ageMin != null && ageMin > STALE_MIN,
      answersPending, proposed: Array.isArray(data.proposed_decisions) ? data.proposed_decisions.map(str) : [],
      body: content.trim(),
    };
  } catch { return empty; }
}

function reportsOf(dir: string): Report[] {
  const d = path.join(PUDDLEJUMP, "agents", dir, "reports");
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith(".md")).sort().reverse().slice(0, 3).map((f) => {
    let title = f;
    try { const { data, content } = matter(read(path.join(d, f))); title = str(data.title) || content.match(/^# (.+)$/m)?.[1] || f; } catch {}
    return { title, where: `agents/${dir}/reports/${f}`, date: f.slice(0, 10) };
  });
}

function reportsText(): string {
  const root = path.join(PUDDLEJUMP, "agents");
  if (!existsSync(root)) return "";
  // Archived agent-inbox entries count too: they were the reports before 2026-12-20.
  const arch = path.join(root, "_archive/agent-inbox");
  const old = existsSync(arch) ? readdirSync(arch).filter((f) => f.endsWith(".md")).map((f) => read(path.join(arch, f))) : [];
  return old.concat(readdirSync(root).filter((a) => !a.startsWith("_")).flatMap((a) => {
    const d = path.join(root, a, "reports");
    return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".md")).map((f) => read(path.join(d, f))) : [];
  })).join("\n");
}

export function loadDesk(): Desk {
  const all = roster().filter((a) => a.status !== "retired");
  const names = all.map((a) => a.name);
  const allCommits = commits();
  const seats: Seat[] = all.map((a) => {
    const dir = a.name.toLowerCase();
    const now = nowOf(dir, a);
    const named = (t: string) => names.filter((n) => n !== a.name && new RegExp(`\\b${n}\\b`).test(t));
    return {
      ...a, dir, now, featured: FEATURED.includes(a.name),
      waitsOn: [...new Set([...named(now.waitingOn), ...named(now.blockedBy)])],
      reports: reportsOf(dir),
      commits: allCommits.filter((c) => new RegExp(`\\b${a.name}\\b`).test(c.agents)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 5)
        .map(({ title, where, date }) => ({ title, where, date })),
    };
  }).sort((x, y) => (FEATURED.indexOf(x.name) + 1 || 99) - (FEATURED.indexOf(y.name) + 1 || 99));
  const edges: Edge[] = seats.flatMap((s) => s.waitsOn.map((to) => ({
    from: s.name, to, kind: (s.now.blockedBy && new RegExp(`\\b${to}\\b`).test(s.now.blockedBy) ? "blocked" : "waiting") as Edge["kind"],
    why: s.now.blockedBy || s.now.waitingOn })));
  const asks: Ask[] = seats.flatMap((s) => s.now.asks.map((text) => ({ agent: s.name, text, updated: s.now.updated, ageMin: s.now.ageMin })));
  const ho = handoffs().filter((h) => !h.resolved && h.state === "pending approval").map(({ title, where }) => ({ title, where }));
  const reports = inbox().filter((u) => !u.resolved && u.where.startsWith("agents/") && !u.where.startsWith("agents/_archive"))
    .map(({ agent, title, where }) => ({ title: `${agent}: ${title}`, where }));

  const gaps: Gap[] = [];
  const rep = reportsText();
  for (const c of commits()) {
    if (c.date < REGIME) continue;
    const hash = c.where.split(" ").pop() ?? "";
    if (hash && !rep.includes(hash.slice(0, 7))) gaps.push({ kind: "Unreported commit", title: `${c.agents}: ${c.title}`, where: c.where });
  }
  for (const s of seats) {
    if (s.now.stale) gaps.push({ kind: "Stale live status", title: `${s.name}: ${s.now.state}, last written ${s.now.updated}`, where: `agents/${s.dir}/now.md` });
    for (const slug of s.now.proposed) {
      if (!existsSync(path.join(PUDDLEJUMP, "decisions/records", `${slug}.md`)))
        gaps.push({ kind: "Decision not committed", title: `${s.name}: ${slug}`, where: `decisions/records/${slug}.md` });
    }
  }
  return { asOf: new Date().toISOString(), seats, asks, handoffs: ho, reports, gaps, edges };
}
