// apps/hildegard/src/app/api/dialogue/route.ts — the local runner (proof of concept, CTO 2026-12-19).
//
// A board Dialogue turn runs one headless Claude Code turn (`claude -p`) in puddlejump/,
// so it *is* a Puddlejump session: same CLAUDE.md, same one-writer rules. `--resume`
// carries the Dialogue across turns. First use: opening a Project.
//
// Guardrails:
// - Only the board's own page may call it (Host and Origin must be this loopback server;
//   another site open in the browser cannot reach it).
// - A short tool list: read only inside release/ (CTO, 2026-12-20), write only zz/projects/** and
//   zz/ariadne-notices.md, git add / commit / show / status / log. No push. Anything
//   else is refused in print mode (there is no one to ask).
// - A per-turn spending cap (BOARD_TURN_BUDGET_USD, default 2).
// On Cass this becomes the runner spike's job (see the build notes for BA2/BA3).
//
// A Codex orchestrator (P3) runs confined instead: as the agent user, in its own copy of
// puddlejump, through agentrun (lib/agents/agentrun.ts). A new Dialogue first brings the copy to
// the board's main; after each turn the board takes the agent's changed files (lib/agents/take.ts).
// The harness goes back with the session, so a Dialogue resumes only on the CLI that started it.
// Every turn, either harness, is recorded by the board in agents/<name>/events.jsonl (lib/agents/events.ts).
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PUDDLEJUMP, RELEASE_ROOT, readScope } from "@/lib/sources";
import { orchestratorProfile, puddlejumpProfile } from "@/lib/runner";
import { claudeTurn } from "@/lib/agents/claude";
import { confinedTurn, initProject, syncProject } from "@/lib/agents/agentrun";
import { takeWork, type Taken } from "@/lib/agents/take";
import { run } from "@/lib/agents/spawn";
import { recordBoardTurn } from "@/lib/agents/events";
import type { Harness, TurnOut } from "@/lib/agents/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const BUDGET = process.env.BOARD_TURN_BUDGET_USD ?? "2";

const TOOLS = [
  ...readScope(),
  "Write(./zz/projects/**)", "Edit(./zz/projects/**)", "Edit(./zz/ariadne-notices.md)",
  "Bash(git add zz/projects/:*)", "Bash(git commit:*)", "Bash(git show:*)", "Bash(git status:*)", "Bash(git log:*)",
  "Bash(uuidgen)", "Bash(ls:*)", "Bash(wc:*)", "Bash(date:*)",
];

const PRIMER = `You are Puddlejump, reached through the Dialogue panel of Hildegard (a local web app; the CTO may call it the board), not a terminal. The CTO is at the board.

Purpose of this Dialogue: opening a new Project (zz/design-note-projects.md, §4–5 and the Appendix template; first example zz/projects/commons-q1/project.md).
- Talk it through briefly with the CTO. Required to open: title, slug (kebab-case), intent (one sentence; replaces the template's goal), orchestrator (an agent name from agents/roster.md, or Puddlejump). Optional now: client, stakeholders, team, starts, ends, unit_prefix, tracker. Ask only for what is missing; suggest a slug and prefix.
- Before writing, show the header you will write and ask "Open it?". Write only after the CTO says yes.
- On yes: write zz/projects/<slug>/project.md from the template (status: draft, class: live-state, project_state: opening, a uuid from uuidgen in lower case, and a Headnote "(<date>, Puddlejump): Opened by the CTO through the board's Dialogue; <orchestrator> orchestrates."). Append one line to zz/ariadne-notices.md (date · filed · path (what) · (this commit)). Commit by pathspec, those two paths only, message "zz(projects): open <slug> (<title>) through the board (Puddlejump)" with the Co-Authored-By line, then check git show --stat HEAD. Do not push.
- You may write only those paths. If something else is needed, say so and stop.
- Replies are read in a small panel: plain short prose, no headings, no narration of tool calls. End with the commit hash and subject when you commit.`;

type Profile = {
  cwd: string; tools: string[]; primer: string; model: string; logDir?: string; who?: string;
  harness?: Harness; project?: string; rosterModel?: string; commit?: string[];
};

// The Dialogue log (CTO, 2026-12-19): each turn appended, both sides, in the orchestrator's
// folder; the orchestrator authorizes it and commits it with its checkpoints.
function logTurn(p: Profile, session: string, you: string, out: TurnOut): string | undefined {
  if (!p.logDir || !session) return;
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(p.logDir, `${day}-${session.slice(0, 8)}.md`);
  if (!existsSync(p.logDir)) mkdirSync(p.logDir, { recursive: true });
  const t = new Date().toTimeString().slice(0, 5);
  const commits = p.harness === "codex" ? `the board commits it with ${p.who}'s next taken work` : `${p.who} commits it with their checkpoints`;
  const head = existsSync(file) ? "" : `# Dialogue ${day}, the CTO and ${p.who} (session ${session})\n\nAppended by the board after each turn; ${commits}.\n`;
  const k = (n?: number) => (n == null ? "?" : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  const cost = out.cost != null ? ` · $${out.cost.toFixed(2)}`
    : out.usage ? ` · ${k(out.usage.input)} in (${k(out.usage.cached)} cached), ${k(out.usage.output)} out tokens` : "";
  appendFileSync(file, `${head}\n## ${t} · CTO\n\n${you}\n\n## ${t} · ${p.who}${cost}\n\n${out.reply || "(no reply)"}\n`);
  return file;
}
const NEW_PROJECT: Profile = { cwd: PUDDLEJUMP, tools: TOOLS, primer: PRIMER, model: "claude-opus-5-5" };

// The CTO's own Claude Code, as before (lib/agents/claude.ts). The message goes in on stdin,
// never as an argument: a message starting with "---" (the board's Let's do blocks) was read
// by the CLI as an option (CTO's first reply, 2026-12-19).
const turn = (p: Profile, message: string, session?: string) =>
  claudeTurn(p.cwd, message, { model: p.model, budgetUsd: BUDGET, permissionMode: "default", allowedTools: p.tools, primer: p.primer, session });

// The board's main as a git bundle: what a confined copy is made from or moved to.
async function bundle(clone: string): Promise<Buffer> {
  const b = await run("git", ["-C", clone, "-c", "core.hooksPath=/dev/null", "bundle", "create", "-", "main"], { cwd: clone });
  if (b.code !== 0) throw new Error(`git bundle failed: ${b.stderr}`.slice(0, 2000));
  return b.stdout;
}

// A new Dialogue starts from the board's main: make the copy, or move a clean one forward. A copy
// still holding work the board has not taken keeps it (the board held it for the CTO), and says so.
async function freshCopy(p: Profile): Promise<string | undefined> {
  const project = p.project!;
  try { await initProject(project, await bundle(p.cwd)); return; } catch (e) {
    if (!/already has a working copy/.test((e as Error).message)) throw e;
  }
  try { await syncProject(project, await bundle(p.cwd)); } catch (e) {
    if (/work not taken/.test((e as Error).message)) return "Your copy still holds work the board held for the CTO, so it was not moved to main.";
    throw e;
  }
}

// Codex has no system-prompt flag through agentrun yet: the primer heads the first message only;
// Codex keeps it in the session (P0.1 found developer_instructions would also persist).
async function codexTurn(p: Profile, message: string, session?: string): Promise<TurnOut & { note?: string }> {
  let note: string | undefined;
  if (!session) note = await freshCopy(p);
  const text = session ? message : `<instructions from the board>\n${p.primer}${note ? `\n\n${note}` : ""}\n</instructions from the board>\n\n${message}`;
  const out = await confinedTurn(p.project!, "codex", text, { model: p.model, session });
  return { ...out, note };
}

// After a confined turn: commit the agent's changed files in the board's clone, with its trailers.
async function take(p: Profile, session: string, log?: string): Promise<Taken> {
  const msg = `zz(projects): ${p.project} — ${p.who}'s work from a board Dialogue\n\n`
    + `Taken by the board from ${p.who}'s confined copy (agentrun export), session ${session.slice(0, 8)}.\n\n`
    + `Agent: ${p.who}\nModel: ${p.rosterModel}\n`;
  return takeWork(p.project!, p.cwd, msg, { commit: p.commit ?? [], board: log ? [path.relative(p.cwd, log)] : [] });
}

function takenLine(t: Taken | { error: string }): string {
  if ("error" in t) return `Board: taking this turn's work failed, and it stays in the agent's copy. ${t.error}`;
  if ("nothing" in t) return "";
  if ("held" in t) return `Board: held for the CTO, not taken (outside this Project's scope): ${t.held.join(", ")}`;
  return `Board: committed ${t.commit} (${t.files.join(", ")})`;
}

export async function POST(req: Request) {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  if (!LOOPBACK.test(host) || !origin || new URL(origin).host !== host) {
    return Response.json({ error: "The runner answers only the board on this machine." }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { message?: string; session?: string; project?: string; as?: string; harness?: string };
  const message = String(body.message ?? "").trim();
  if (!message || message.length > 8000) return Response.json({ error: "Say something (under 8000 characters)." }, { status: 400 });
  const session = body.session && /^[0-9a-f-]{36}$/.test(body.session) ? body.session : undefined;
  try {
    let profile: Profile = NEW_PROJECT;
    if (body.as === "puddlejump") profile = puddlejumpProfile();
    else if (body.project) {
      const op = orchestratorProfile(String(body.project), RELEASE_ROOT);
      if ("error" in op) return Response.json({ error: op.error }, { status: 400 });
      profile = op;
    }
    const harness: Harness = profile.harness ?? "claude";
    const began = new Date();
    // A session resumes only on the CLI that started it (a Dialogue from before P3 sent none: Claude).
    if (session && (body.harness ?? "claude") !== harness) {
      return Response.json({ error: `This Dialogue ran on ${body.harness ?? "claude"}; ${profile.who} now runs on ${harness}. Send /clear to start a new one.` }, { status: 409 });
    }
    if (harness === "codex") {
      // exec has no /clear: the next turn simply starts a new session.
      if (message === "/clear") return Response.json({ reply: "", cleared: true, harness });
      const out = await codexTurn(profile, message, session);
      const s = out.session ?? session ?? "";
      const said = [out.reply, out.note ? `Board: ${out.note}` : ""].filter(Boolean).join("\n\n");
      // Log the turn first, so the take commits the log with the work; the take's own line is
      // appended after and goes in with the next one.
      let log: string | undefined;
      try { log = logTurn(profile, s, message, { ...out, reply: said }); } catch {}
      let line = "";
      if (s && !out.error) line = takenLine(await take(profile, s, log).catch((e: Error) => ({ error: e.message })));
      if (line && log) { try { appendFileSync(log, `\n${line}\n`); } catch {} }
      const reply = [said, line].filter(Boolean).join("\n\n");
      await recordBoardTurn({ who: profile.who, harness, session: s, began, ask: message, reply: out.reply, error: out.error });
      return Response.json({ reply, session: out.session, usage: out.usage, harness, error: out.error });
    }
    const out = await turn(profile, message, session);
    // A bare /clear only starts a new session; it gets no log file of its own (CTO, 2026-12-21).
    if (message !== "/clear") {
      try { logTurn(profile, out.session ?? session ?? "", message, out); } catch {}
      await recordBoardTurn({ who: profile.who, harness, session: out.session ?? session, began, ask: message, reply: out.reply, error: out.error });
    }
    return Response.json({ reply: out.reply, session: out.session, cost: out.cost, harness, error: out.error });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
