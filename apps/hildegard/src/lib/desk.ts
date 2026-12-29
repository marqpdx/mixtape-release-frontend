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
import { recapsOf } from "./recaps";
import { PUDDLEJUMP, commits, handoffs, hasResolution, inbox, roster, type Agent } from "./sources";

import { DESK_STATES, TURN_KINDS, type DeskState, type Now, type Seat, type Ask, type Gap, type Desk, type Edge, type Report,
  type Turn, type FlowAsk } from "./desk-shared";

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
  const empty: Now = { state: a.status === "inactive" ? "idle" : "unreported", on: a.current ?? "", doing: "", asks: [], intent: "", blockedBy: "", waitingOn: "",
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
      state, on: str(data.on), doing: str(data.doing), intent: str(data.intent),
      asks: Array.isArray(data.asks) ? data.asks.map(str).filter(Boolean) : [],
      blockedBy: str(data.blocked_by), waitingOn: str(data.waiting_on), lastCommit: str(data.last_commit),
      model: str(data.model) || a.model, updated, ageMin,
      stale: state !== "idle" && ageMin != null && ageMin > STALE_MIN,
      answersPending, proposed: Array.isArray(data.proposed_decisions) ? data.proposed_decisions.map(str) : [],
      body: content.trim(),
    };
  } catch { return empty; }
}

// The agent-flow view's turns (CTO, 2026-12-28): the turn-end events the hook writes to
// agents/<name>/events.jsonl (puddlejump tools/turn-events/). Read only; a bad line is skipped.
const TURNS_SHOWN = Number(process.env.BOARD_TURNS_SHOWN ?? 12);
const dayOf = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-CA"); };

function turnsOf(dir: string): Turn[] {
  const file = path.join(PUDDLEJUMP, "agents", dir, "events.jsonl");
  if (!existsSync(file)) return [];
  const turns: Turn[] = [];
  for (const raw of read(file).split("\n")) {
    if (!raw.trim()) continue;
    let e: Record<string, unknown>;
    try { e = JSON.parse(raw); } catch { continue; }
    if (e.event !== "turn-end") continue;
    const line = (["ok", "missing", "malformed"] as const).find((x) => x === e.line) ?? "none";
    const kind = TURN_KINDS.find((k) => k.key === e.kind)?.key ?? null;
    turns.push({
      at: str(e.at), day: dayOf(str(e.at)), line, kind: line === "ok" ? kind : null,
      signals: Array.isArray(e.signals) ? e.signals.map(str) : [], summary: line === "ok" ? str(e.summary) : "",
      digest: str(e.digest), asked: e.asked === true, long: e.long === true, via: str(e.via) || "terminal", reply: str(e.reply), session: str(e.session), ask: str(e.ask).slice(0, 2000),
      ageMin: Number.isNaN(Date.parse(str(e.at))) ? null : Math.max(0, Math.round((Date.now() - Date.parse(str(e.at))) / 60_000)),
    });
  }
  return turns;
}

// Strike asks the records already answer (/sts rules, zz/agent-workflow-findings.md §5, step 2): an ask
// naming a handoff now approved or resolved, a report now resolved, a Decision record now committed,
// or a batch whose Headnote says the CTO ran it. Anything else stays open: when unsure, show it.
function strikeOf(ask: string): string | null {
  const here = (rel: string) => { const p = path.join(PUDDLEJUMP, rel); return existsSync(p) ? read(p) : null; };
  for (const m of ask.matchAll(/(?:zz\/_handoffs\/)?(handoff-\d{4}-\d{2}-\d{2}-[\w.-]+?\.md)/g)) {
    const t = here(`zz/_handoffs/${m[1]}`);
    if (t == null) continue;
    if (hasResolution(t)) return "handoff resolved";
    const ok = t.match(/Approved to send:\s*\**\s*CTO,?\s*([^*\n]+)/)?.[1]?.trim();
    if (ok && /approv|send/i.test(ask)) return `handoff approved ${ok}`;
  }
  for (const m of ask.matchAll(/agents\/([\w-]+)\/reports\/([\w.-]+\.md)/g)) {
    const t = here(`agents/${m[1]}/reports/${m[2]}`);
    if (t != null && hasResolution(t)) return "report filed";
  }
  for (const m of ask.matchAll(/decisions\/records\/([\w.-]+?)(?:\.md)?\b/g)) {
    if (here(`decisions/records/${m[1]}.md`) != null) return "Decision committed";
  }
  for (const m of ask.matchAll(/zz\/(batch-[\w.-]+?\.md)/g)) {
    const t = here(`zz/${m[1]}`);
    if (t != null && /Headnote[^\n]*\bCTO ran\b/i.test(t)) return "batch run";
  }
  return null;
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
    const events = turnsOf(dir);
    const sessions = [...new Set(events.map((t) => t.session).filter(Boolean))];
    const { recaps, covered } = recapsOf(sessions, TURNS_SHOWN);
    // More turns than boxes: the view groups them into stretches (20 minutes apart starts a new one).
    const turns = events.filter((t) => !covered.includes(t.session)).slice(-TURNS_SHOWN * 2);
    const flowAsks: FlowAsk[] = now.asks.map((text) => ({ text, struck: strikeOf(text) }));
    const lastActivity = [turns.at(-1)?.at ?? "", recaps.at(-1)?.at ?? "", now.updated].filter(Boolean).sort().at(-1) ?? "";
    const quietMs = lastActivity ? Date.now() - Date.parse(lastActivity) : NaN;
    const quietDays = Number.isNaN(quietMs) ? null : Math.max(0, quietMs / 86_400_000);
    const named = (t: string) => names.filter((n) => n !== a.name && new RegExp(`\\b${n}\\b`).test(t));
    return {
      ...a, dir, now, featured: FEATURED.includes(a.name), turns, recaps, flowAsks, lastActivity, quietDays,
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
