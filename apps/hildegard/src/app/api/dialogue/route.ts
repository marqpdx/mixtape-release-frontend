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
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PUDDLEJUMP, RELEASE_ROOT, readScope } from "@/lib/sources";
import { orchestratorProfile, puddlejumpProfile } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const CLAUDE = process.env.CLAUDE_BIN ?? "claude";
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

type Out = { result?: string; session_id?: string; total_cost_usd?: number; is_error?: boolean; num_turns?: number };

type Profile = { cwd: string; tools: string[]; primer: string; model: string; logDir?: string; who?: string };

// The Dialogue log (CTO, 2026-12-19): each turn appended, both sides, in the orchestrator's
// folder; the orchestrator authorizes it and commits it with its checkpoints.
function logTurn(p: Profile, session: string, you: string, out: Out) {
  if (!p.logDir || !session) return;
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(p.logDir, `${day}-${session.slice(0, 8)}.md`);
  if (!existsSync(p.logDir)) mkdirSync(p.logDir, { recursive: true });
  const t = new Date().toTimeString().slice(0, 5);
  const head = existsSync(file) ? "" : `# Dialogue ${day}, the CTO and ${p.who} (session ${session})\n\nAppended by the board after each turn; ${p.who} commits it with their checkpoints.\n`;
  const cost = out.total_cost_usd != null ? ` · $${out.total_cost_usd.toFixed(2)}` : "";
  appendFileSync(file, `${head}\n## ${t} · CTO\n\n${you}\n\n## ${t} · ${p.who}${cost}\n\n${out.result ?? "(no reply)"}\n`);
}
const NEW_PROJECT: Profile = { cwd: PUDDLEJUMP, tools: TOOLS, primer: PRIMER, model: "claude-opus-5-5" };

// The message goes in on stdin, never as an argument: a message starting with "---" (the
// board's Let's do blocks) was read by the CLI as an option (CTO's first reply, 2026-12-19).
function turn(p: Profile, message: string, session?: string): Promise<Out> {
  const args = [
    "-p", "--output-format", "json", "--model", p.model,
    "--max-budget-usd", BUDGET, "--permission-mode", "default",
    "--allowedTools", ...p.tools, "--append-system-prompt", p.primer,
    ...(session ? ["--resume", session] : []),
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE, args, { cwd: p.cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), 5 * 60_000);
    child.stdout.on("data", (b) => { stdout += b; });
    child.stderr.on("data", (b) => { stderr += b; });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      try { resolve(JSON.parse(stdout) as Out); }
      catch { reject(new Error(`The runner stopped (exit ${code}). ${stderr}`.slice(0, 2000))); }
    });
    child.stdin.end(message);
  });
}

export async function POST(req: Request) {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  if (!LOOPBACK.test(host) || !origin || new URL(origin).host !== host) {
    return Response.json({ error: "The runner answers only the board on this machine." }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { message?: string; session?: string; project?: string; as?: string };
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
    const out = await turn(profile, message, session);
    // A bare /clear only starts a new session; it gets no log file of its own (CTO, 2026-12-21).
    if (message !== "/clear") { try { logTurn(profile, out.session_id ?? session ?? "", message, out); } catch {} }
    return Response.json({ reply: out.result ?? "", session: out.session_id, cost: out.total_cost_usd, error: out.is_error ? out.result : undefined });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
