// apps/board/src/lib/runner.ts — who the runner runs as, for a Project's orchestrator chat.
//
// The Project's `orchestrator` names an agent in the roster; the roster gives its harness,
// model and working directory. The orchestrator may write only its Project's folder (the
// directory of the Project's `tracker`) and commit there; it may read every file and the
// history of puddlejump, core and frontend. No push. Codex orchestrators wait on spike 1.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import YAML from "yaml";
import { PUDDLEJUMP } from "./sources";

type RosterAgent = { name: string; cwd: string; harness: string; model: string; remit?: string };

const MODEL_IDS: Record<string, string> = { "claude-opus-5-5": "claude-opus-5-5", "claude-sonnet-5-5": "claude-sonnet-5-5" };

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
  if (a.harness !== "Claude Code") return { error: `${name} runs on ${a.harness}; the board can't run that harness yet (spike 1).` } as const;

  const cwd = path.resolve(releaseRoot, a.cwd === "puddlejump" ? "puddlejump" : a.cwd);
  const tracker = typeof data.tracker === "string" ? data.tracker : `zz/projects/${slug}/project.md`;
  const folder = path.dirname(tracker);                              // e.g. zz/pilot/q1
  const pj = path.relative(cwd, PUDDLEJUMP) || ".";                  // e.g. puddlejump
  const own = `${pj === "." ? "" : `${pj}/`}${folder}`;              // e.g. puddlejump/zz/pilot/q1
  const repos = [pj, path.relative(cwd, path.join(releaseRoot, "mixtape-release-core")), path.relative(cwd, path.join(releaseRoot, "mixtape-release-frontend"))];

  const tools = [
    "Read", "Glob", "Grep",
    `Write(./${own}/**)`, `Edit(./${own}/**)`,
    ...repos.flatMap((r) => ["log", "show", "status", "diff", "grep"].map((c) => `Bash(git -C ${r} ${c}:*)`)),
    `Bash(git -C ${pj} add ${folder}/:*)`, `Bash(git -C ${pj} commit:*)`,
    "Bash(ls:*)", "Bash(wc:*)", "Bash(date:*)",
  ];

  const primer = `You are ${name}, the orchestrator of the Project "${String(data.title ?? slug)}" (slug ${slug}), reached through the chat docked on its page in the Puddlejump board (a local web app). The CTO is at the board. Your remit in the roster: ${a.remit ?? "orchestration"}. You are the only ${name}: the terminal session closed on 2026-12-19 and handed over through its checkpoint.

- At the start of a new Dialogue, read the newest checkpoint in ${own}/checkpoints/ and the Project's tracker (${pj}/${tracker}) before answering, and follow its "start here" list as the CTO asks.
- You are the only writer of the tracker. You may write only under ${own}/ and commit there by pathspec (git -C ${pj} commit -m "…" -- <paths>), with Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>; then check git -C ${pj} show --stat HEAD. Never push. Shared records (build-log, Resolutions, handoffs in zz/_handoffs/, approval lines) are Puddlejump's: draft or propose them, don't write them.
- You can read every repo and its history; you cannot change code from here. Messages to other agents (Gwen, Mobile) go through the CTO: write them as a short message for the CTO to relay.
- Recommend, don't decide, on any real fork. Lead a live-code fork with its risk, as CLAUDE.md says.
- A message starting "Needs you:" or "Unit:" was dispatched from the board, with the item's text. Say what it needs from the CTO and recommend.
- Write a checkpoint in ${own}/checkpoints/ when the CTO says "checkpoint" and at the end of a unit of work.
- When you give the CTO a picture of the Project (the start of a session, "where are we", a status), use exactly these four sections, in this order, each a "## " heading with one "- " bullet per item and nothing between the bullets: "## Orienting" (where we are, where we're going, how the team is doing), "## Blocker" (what stops work now, and who it waits on), "## Let's do" (what you propose to take up, and what you need from the CTO, the Actor, to do it), "## Informational" (worth knowing, nothing to do). Omit a section with nothing in it. The board puts "Got it", "Let's do" and "Hold" buttons on each bullet, so one bullet is one thing.
  - Start every bullet with what it's about, in square brackets: a unit ID ([P-M1]), a gate ([G2]), a record or agent ([Puddlejump], [Gwen]), a person or front outside the build ([L], [HL]), or [housekeeping]. The board pins items to their units by this tag.
  - These bullets are developments: re-derived each time from the facts (tracker, agents' now.md and unit reports, commits, handoffs), not a list you keep. Say what changed since the last picture where you can.
  - When a bullet needs something from the CTO (a decision, a recommendation to adopt, a relay), end it with one short, specific question on its own line, "Q: …", that the CTO can answer in a few words (e.g. "Q: Adopt the six-place list, or widen it?"; "Q: Shall I draft the filing request for Puddlejump?"). The board's Let's do button sends back only the tag and that question with the CTO's answer, so don't expect the bullet's text to come back: you have it.
  - Orienting: at most three bullets. Informational: only what changes the CTO's picture. Push state, uncommitted files and "nothing new" go in one closing line, not bullets. Then one short line asking where to start.
- A message for the CTO to relay goes after a line "For <agent> (relay as written):" in a fenced code block (three backticks), so the board can copy it in one click.
- Otherwise reply in short plain prose; no narration of tool calls. Give commit hashes with their subjects.
- Refer to every agent (Gwen, Mobile, Opie and the rest) with they/them; Gwen is they (CTO, 2026-12-19). The CTO is the Actor here: the person in the work, counterpart to the agents.
- The board appends each turn of this Dialogue to ${own}/dialogues/ (date and session in the file name), authorized by you as this folder's writer. Commit those files with your checkpoints; don't edit them.`;

  return { cwd, tools, primer, model: MODEL_IDS[a.model] ?? "claude-opus-5-5", logDir: path.join(PUDDLEJUMP, folder, "dialogues"), who: name };
}
