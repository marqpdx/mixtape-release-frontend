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

import { DESK_STATES, type DeskState, type Now, type Seat, type Ask, type Gap, type Desk } from "./desk-shared";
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
    const { data, content } = matter(read(file));
    const updated = str(data.updated) || statSync(file).mtime.toISOString();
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
  const seats: Seat[] = roster().filter((a) => a.status !== "retired").map((a) => {
    const dir = a.name.toLowerCase();
    return { ...a, dir, now: nowOf(dir, a) };
  });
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
  return { asOf: new Date().toISOString(), seats, asks, handoffs: ho, reports, gaps };
}
