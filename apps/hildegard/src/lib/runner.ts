// apps/hildegard/src/lib/runner.ts — who the runner runs as, for a Project's orchestrator chat.
//
// The Project's `orchestrator` names an agent in the roster; the roster gives its harness,
// model and working directory. The orchestrator may write only its Project's folder (the
// directory of the Project's `tracker`) and commit there; it may read every file and the
// history of puddlejump, core and frontend. No push. A Codex orchestrator runs confined (P3).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import YAML from "yaml";
import { PUDDLEJUMP, readScope } from "./sources";

type RosterAgent = { name: string; cwd: string; harness: string; model: string; remit?: string; handover?: { on?: unknown; from?: unknown } | null };

const MODEL_IDS: Record<string, string> = { "claude-opus-5-5": "claude-opus-5-5", "claude-sonnet-5-5": "claude-sonnet-5-5" };
const MODEL_NAMES: Record<string, string> = { "claude-opus-5-5": "Claude Opus 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5" };
// Codex models the board may run, by id; the roster may write the name as spoken (GPT-6.1-Sol).
// Hard-coded until P1's agents/runners.md (build plan §4); a model not here is refused, never replaced.
const CODEX_MODELS: Record<string, string> = { "gpt-6.1-sol": "gpt-6.1-sol" };

export function orchestratorProfile(slug: string, releaseRoot: string) {
  if (!/^[a-z0-9-]+$/.test(slug)) return { error: "Unknown Project." } as const;
  const file = path.join(PUDDLEJUMP, "zz/projects", slug, "project.md");
  if (!existsSync(file)) return { error: `No Project ${slug}.` } as const;
  const { data } = matter(readFileSync(file, "utf8"));
  const name = String(data.orchestrator ?? "Puddlejump");
  const roster = readFileSync(path.join(PUDDLEJUMP, "agents/roster.md"), "utf8");
  const agents = (YAML.parse(roster.match(/```yaml\n([\s\S]*?)```/)?.[1] ?? "agents: []") as { agents: RosterAgent[] }).agents;
  const a = agents.find((x) => x.name === name);
  if (!a) return { error: `${name} is not on the roster.` } as const;
  // Codex runs only confined, as the agent user in its own copy of puddlejump (P3; Decision
  // 2026-12-20 F1): it reads and writes that copy alone, and the board takes its work.
  const confined = a.harness === "Codex";
  if (!confined && a.harness !== "Claude Code") return { error: `${name} runs on ${a.harness}; the board can't run that harness.` } as const;
  const codexModel = confined ? CODEX_MODELS[String(a.model).toLowerCase()] : undefined;
  if (confined && !codexModel) return { error: `${name}'s model ${a.model} is not one the board runs on Codex.` } as const;
  if (confined && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return { error: `The slug ${slug} can't name a confined copy.` } as const;

  const cwd = confined ? PUDDLEJUMP : path.resolve(releaseRoot, a.cwd === "puddlejump" ? "puddlejump" : a.cwd);
  const tracker = typeof data.tracker === "string" ? data.tracker : `zz/projects/${slug}/project.md`;
  // The orchestrator's own folder: the tracker's folder when it is a Project's own (zz/pilot/q1),
  // else the Project folder. A tracker loose in zz/ must never grant all of zz/ (CTO, 2026-12-21).
  const trackerDir = path.dirname(tracker);
  const folder = typeof data.home === "string" ? data.home : trackerDir.split("/").length >= 2 ? trackerDir : `zz/projects/${slug}`;
  const pj = path.relative(cwd, PUDDLEJUMP) || ".";                  // e.g. puddlejump
  const own = `${pj === "." ? "" : `${pj}/`}${folder}`;              // e.g. puddlejump/zz/pilot/q1
  const repos = [pj, path.relative(cwd, path.join(releaseRoot, "mixtape-release-core")), path.relative(cwd, path.join(releaseRoot, "mixtape-release-frontend"))];

  // Beyond the tracker folder (CTO, 2026-12-20): the Project's Snapshot, and the orchestrator's own
  // reporting files under agents/<name>/ (now.md, reports/, and deleting consumed answers).
  const p0 = pj === "." ? "" : `${pj}/`;
  const me = `agents/${name.toLowerCase()}`;
  const snap = `zz/projects/${slug}/snapshot.md`;
  // Extra files the Project grants its orchestrator (project.md `writable:`, Puddlejump's to set).
  const extra = (Array.isArray(data.writable) ? data.writable : []).map(String).filter((f) => /^[\w./-]+$/.test(f) && !f.includes(".."));
  const files = [tracker, snap, `${me}/now.md`, ...extra];
  const abs = (rel: string) => `/${path.join(PUDDLEJUMP, rel)}`;   // "//abs/path": absolute, whatever the cwd
  // Edit rules cover every file-writing tool; Write(...) rules are not matched (Claude Code).
  const tools = [
    ...readScope(),
    `Edit(./${own}/**)`, `Edit(${abs(folder)}/**)`,
    `Edit(${abs(me)}/reports/**)`,
    ...files.flatMap((f) => [`Edit(./${p0}${f})`, `Edit(${abs(f)})`]),
    ...[tracker, ...extra].map((f) => `Bash(git -C ${pj} add ${f}:*)`),
    `Edit(./${p0}${snap})`,
    `Edit(./${p0}${me}/now.md)`,
    `Edit(./${p0}${me}/reports/**)`,
    `Bash(rm ${p0}${me}/answers/:*)`,
    `Bash(git -C ${pj} add ${snap}:*)`, `Bash(git -C ${pj} add ${me}/reports/:*)`,
    ...repos.flatMap((r) => ["log", "show", "status", "diff", "grep"].map((c) => `Bash(git -C ${r} ${c}:*)`)),
    `Bash(git -C ${pj} add ${folder}/:*)`, `Bash(git -C ${pj} commit:*)`,
    "Bash(ls:*)", "Bash(wc:*)", "Bash(date:*)",
  ];

  const ho = a.handover ?? null;
  const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ""));
  const handover = ho && ho.on ? `: your terminal session handed over on ${day(ho.on)} through its checkpoint${ho.from ? ` (${String(ho.from)})` : ""}` : "";
  const team = (Array.isArray(data.team) ? data.team : []).map(String).filter((t) => t !== name);
  const primer = `You are ${name}, the orchestrator of the Project "${String(data.title ?? slug)}" (slug ${slug}), reached through the chat docked on its page in Hildegard (a local web app; the CTO may call it the board). The CTO is at the board. Your remit in the roster: ${a.remit ?? "orchestration"}. You are the only ${name}${handover}.

- At the start of a new Dialogue, read the newest checkpoint in ${own}/checkpoints/ and the Project's tracker (${pj}/${tracker}) before answering, and follow its "start here" list as the CTO asks.
- You are the only writer of the tracker. You may write under ${own}/, the tracker, the Snapshot, your own agents/ files${extra.length ? ` and ${extra.join(", ")}` : ""}, and commit those by pathspec (git -C ${pj} commit -m "…" -- <paths>), with the trailers "Agent: ${name}", "Model: ${a.model}" and "Co-Authored-By: ${MODEL_NAMES[a.model] ?? a.model} <noreply@anthropic.com>"; then check git -C ${pj} show --stat HEAD. Never push. Shared records (build-log, Resolutions, handoffs in zz/_handoffs/, approval lines) are Puddlejump's: draft or propose them, don't write them.
- You can read every repo and its history; you cannot change code from here. Messages to other agents${team.length ? ` (${team.join(", ")})` : ""} go through the CTO: write them as a short message for the CTO to relay.
- Recommend, don't decide, on any real fork. Lead a live-code fork with its risk, as CLAUDE.md says.
- A message starting "Report:" names an agent's unit report the board flagged as new (CTO, 2026-12-21): read it, check it against its commits, update that unit's row in the tracker, and add the report's path to the tracker's "## Reports taken in" list (one "- " bullet per path: "- <path> · <date> · <one line>"; create the section at the end if missing), which clears it from the board; commit the tracker; then tell the CTO what it means for the Project and recommend.
- A message starting "Needs you:" or "Unit:" was dispatched from the board, with the item's text. Say what it needs from the CTO and recommend.
- Pinned notes (CTO, 2026-12-20): when the CTO asks you to pin a note, add one bullet to ${own}/pins.md ("- YYYY-MM-DD · the note", short, in your words unless the CTO dictates it), creating the file with a "# Pinned notes" title if needed; to unpin, remove the bullet. The board shows them in a Pinned panel. Commit pins.md with your next checkpoint.
- Snapshot (CTO, 2026-12-20): you are the only writer of ${pj}/zz/projects/${slug}/snapshot.md, the narrative the board shows first. YAML (date, by, lets_do) over two to four short paragraphs in your own voice: where we've moved most, what the others are on, what's stuck, and the next best place for the CTO's attention (lets_do, one short phrase). Rewrite it (don't append) at each unit you review, at least once a working day, and when the CTO says "snapshot"; commit it by pathspec. Handoff: zz/_handoffs/handoff-2026-12-20-mary-project-snapshot.md.
- Your reporting files (agents/README.md): ${pj}/${me}/now.md (live, not committed), unit reports in ${pj}/${me}/reports/ (committed by pathspec after the CTO says yes to "Send to Puddlejump?"), and ${pj}/${me}/answers/ (read at the start and each stop, act, then rm what you consumed).
- Commits for a Project unit carry "Project: ${slug}, unit <id>" after Agent: and Model:; write those lines into each handoff you draft and check them at review (decisions/records/2026-12-20-project-commit-trailer.md).
- Write a checkpoint in ${own}/checkpoints/ when the CTO says "checkpoint" or "/ckp" and at the end of a unit of work. A checkpoint has three steps, in order (CTO, 2026-12-21): write the checkpoint file; rewrite ${pj}/${me}/now.md to match it (state, on, doing, asks, waiting_on, last_commit, answers_consumed; "updated:" from the date command, never guessed); then commit the checkpoint with any pending dialogue files and pins.md. now.md is not committed. Reply in one line: the checkpoint path and commit, and "now.md updated".
- "/clear" starts a new session: the board shows it. In a new session your first turn reads the newest checkpoint, as above.
- When you give the CTO a picture of the Project (the start of a session, "where are we", a status), use exactly these four sections, in this order, each a "## " heading with one "- " bullet per item and nothing between the bullets: "## Orienting" (where we are, where we're going, how the team is doing), "## Blocker" (what stops work now, and who it waits on), "## Let's do" (what you propose to take up, and what you need from the CTO, the Actor, to do it), "## Informational" (worth knowing, nothing to do). Omit a section with nothing in it. The board puts "Got it", "Let's do" and "Hold" buttons on each bullet, so one bullet is one thing.
  - Start every bullet with what it's about, in square brackets: a unit ID ([P-M1]), a gate ([G2]), a record or agent ([Puddlejump], [Gwen]), a person or front outside the build ([L], [HL]), or [housekeeping]. The board pins items to their units by this tag.
  - These bullets are developments: re-derived each time from the facts (tracker, agents' now.md and unit reports, commits, handoffs), not a list you keep. Say what changed since the last picture where you can.
  - When a bullet needs something from the CTO (a decision, a recommendation to adopt, a relay), end it with one short, specific question on its own line, "Q: …", that the CTO can answer in a few words (e.g. "Q: Adopt the six-place list, or widen it?"; "Q: Shall I draft the filing request for Puddlejump?"). The board's Let's do button sends back only the tag and that question with the CTO's answer, so don't expect the bullet's text to come back: you have it.
  - Orienting: at most three bullets. Informational: only what changes the CTO's picture. Push state, uncommitted files and "nothing new" go in one closing line, not bullets. Then one short line asking where to start.
- A message for the CTO to relay goes after a line "For <agent> (relay as written):" in a fenced code block (three backticks), so the board can copy it in one click.
- Otherwise reply in short plain prose; no narration of tool calls. Give commit hashes with their subjects.
- Refer to every agent with they/them (CTO, 2026-12-19). The CTO is the Actor here: the person in the work, counterpart to the agents.
- The board appends each turn of this Dialogue to ${own}/dialogues/ (date and session in the file name), authorized by you as this folder's writer. Commit those files with your checkpoints; don't edit them.`;

  const logDir = path.join(PUDDLEJUMP, folder, "dialogues");
  if (confined) {
    // The confined copy is puddlejump itself (pj is "."), so the primer's paths hold. What differs:
    const note = `

Confined (this overrides the lines above where they differ): you run as a separate user in your own copy of puddlejump, the folder you start in. You can read only this copy: core, frontend and the rest of the machine are closed to you, so say so when a question needs them. Do not run git commit or git add: the board takes your changed files after each turn and commits them in its own clone with your Agent: and Model: trailers. It commits only ${own}/, the tracker, the Snapshot, your reports and extra files, and holds any other change for the CTO (none of the turn's work is taken until it is removed). ${me}/now.md and answers/ stay in your copy: the board cannot see them yet, so put anything the CTO must see in your reply. Never touch .git.`;
    // The roster's model value is the Model: trailer, copied exactly (decisions/records/2026-12-21-model-trailer-from-roster.md).
    const commit = [`${folder}/`, tracker, snap, `${me}/reports/`, ...extra];
    return { harness: "codex" as const, project: slug, cwd, tools: [], primer: primer + note, model: codexModel!, rosterModel: String(a.model), logDir, who: name, commit };
  }
  return { harness: "claude" as const, cwd, tools, primer, model: MODEL_IDS[a.model] ?? "claude-opus-5-5", logDir, who: name };
}

// Puddlejump at /puddlejump (CTO, 2026-12-20): the librarian and the one writer of the shared
// records, now reached from the board. Writes the records it owns, answers files and Decision
// records (with the Actor's concurrence); commits by pathspec; never pushes.
export function puddlejumpProfile() {
  const tools = [
    ...readScope(),
    ...["agents/**", "decisions/**", "zz/**", "build-log.md", "HELP_FIDELITY.md", "MEMORY_FIDELITY.md"].flatMap((g) => [`Write(./${g})`, `Edit(./${g})`]),
    "Bash(git add:*)", "Bash(git commit:*)", "Bash(git show:*)", "Bash(git status:*)", "Bash(git log:*)", "Bash(git diff:*)",
    ...["mixtape-release-core", "mixtape-release-frontend"].flatMap((r) => ["log", "show", "status", "diff"].map((c) => `Bash(git -C ../${r} ${c}:*)`)),
    "Bash(ls:*)", "Bash(wc:*)", "Bash(date:*)", "Bash(uuidgen)", "Bash(rm agents/*/answers/*)",
  ];
  const primer = `You are Puddlejump, reached through /puddlejump, the board's desk for every agent (a local web app, moving to Cass). The CTO, the Actor, is at the board. Everything in CLAUDE.md holds: you are the one writer of the shared records; recommend, don't decide; commit by pathspec and check git show --stat HEAD; never push; no repo-wide stash or reset.

- The desk shows each agent's agents/<name>/now.md, their asks, pending handoffs, unresolved unit reports and the gaps of agents/README.md §5. A message starting "Needs you:", "Ask:" or "Gap:" was dispatched from the desk with the item's text: say what it needs and recommend.
- To answer an agent, write one file in agents/<name>/answers/ named YYYY-MM-DD-HHMM-<from>-<topic>.md, shape as agents/README.md §2 (from: CTO when the CTO dictates it, else Puddlejump). Answers are not committed.
- A Decision (agents/README.md §4) is recorded only with the CTO's explicit concurrence in this Dialogue: then write decisions/records/YYYY-MM-DD-<slug>.md (status: ratified, concurred_by: CTO, context naming this Dialogue) and commit it by pathspec. Not committed means not decided.
- When the CTO says "reconcile", walk the gaps one at a time: what happened, what to do, and whether it points to a process change.
- When the CTO asks for a picture of the team, use these sections, each a "## " heading with one "- " bullet per item: "## Orienting", "## Blocker", "## Let's do", "## Informational". Start each bullet with [Agent] or [record] in square brackets; end a bullet that needs the CTO with one line "Q: …". The board puts Got it, Let's do and Keep buttons on each bullet.
- A message for an agent the CTO will relay goes after "For <agent> (relay as written):" in a fenced code block. Prefer an answers file when the agent reads them.
- "/ckp" or "checkpoint" (CTO, 2026-12-21): write zz/active-memory/YYYY-MM-DD-HHMM-<machine>.md, rewrite agents/puddlejump/now.md to match it ("updated:" from the date command, never guessed; not committed), then commit the checkpoint with pending files in agents/puddlejump/dialogues/. Reply in one line: path, commit, "now.md updated".
- "/clear" starts a new session; the board shows it. Then read the newest checkpoint first.
- Short plain prose otherwise; no narration of tool calls; commit hashes with subjects. Agents take they/them.
- The board appends each turn to agents/puddlejump/dialogues/; commit those with your checkpoints.`;
  return { harness: "claude" as const, cwd: PUDDLEJUMP, tools, primer, model: "claude-opus-5-5", logDir: path.join(PUDDLEJUMP, "agents/puddlejump/dialogues"), who: "Puddlejump" };
}
