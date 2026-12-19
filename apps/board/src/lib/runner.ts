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
  const roster = readFileSync(path.join(PUDDLEJUMP, "zz/agent-roster.md"), "utf8");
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
- Replies are read in a narrow panel: short plain prose, no headings, no narration of tool calls. Give commit hashes with their subjects.`;

  return { cwd, tools, primer, model: MODEL_IDS[a.model] ?? "claude-opus-5-5" };
}
