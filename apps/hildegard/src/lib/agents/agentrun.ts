// apps/hildegard/src/lib/agents/agentrun.ts — runs an agent as the agent user, inside board.sb.
//
// The board, as the CTO, calls only `sudo -n -u agentrunner <agentrun> …` (the sudo rule names
// that one root-owned script; apps/hildegard/agentrun/). It never reads, copies or runs git in the
// agent's clone itself: the agent's work comes out through `export`, run as the agent inside the
// profile (puddlejump zz/finding-agent-confinement-escape-routes-2026-12.md §9.5–9.6).
import { run } from "./spawn";
import { parseClaude } from "./claude";
import { parseCodex } from "./codex";
import type { Harness, TurnOpts, TurnOut } from "./types";

export const AGENTRUN = process.env.AGENTRUN_BIN ?? "/usr/local/libexec/agentrun/bin/agentrun";
// sudo keeps the caller's folder; one in the CTO's home is closed to the agent user (Run B, step 6).
const AREA = "/Users/Shared/agentrun";
const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;

function asAgent(args: string[], input?: string | Buffer, timeoutMs?: number) {
  if (!NAME.test(args[1] ?? "")) throw new Error("A Project name is lower-case letters, digits and hyphens.");
  return run("sudo", ["-n", "-u", "agentrunner", AGENTRUN, ...args], { cwd: AREA, input, timeoutMs });
}

async function step(args: string[], input?: Buffer): Promise<Buffer> {
  const p = await asAgent(args, input);
  if (p.code !== 0) throw new Error(`agentrun ${args[0]} failed (exit ${p.code}). ${p.stderr}`.slice(0, 2000));
  return p.stdout;
}

/** Give a Project's agent its working copy: a git bundle of the board's clone (main). */
export const initProject = (project: string, bundle: Buffer) => step(["init", project], bundle);
/** Move a clean working copy to the board's main; refused while it holds work not taken. */
export const syncProject = (project: string, bundle: Buffer) => step(["sync", project], bundle);
/** The agent's uncommitted work as a binary patch, exported as the agent inside the profile. */
export const exportPatch = (project: string) => step(["export", project, "patch"]);
/** After the board has committed the patch, mark it taken in the agent's copy. */
export const acceptWork = (project: string) => step(["accept", project]);

export async function confinedTurn(project: string, harness: Harness, message: string, o: TurnOpts): Promise<TurnOut> {
  const a: string[] = ["turn", project, harness];
  if (o.model) a.push("--model", o.model);
  if (o.session) a.push("--resume", o.session);
  if (o.readOnly) a.push("--read-only");
  if (harness === "claude") {
    a.push("--budget", o.budgetUsd ?? "2", "--permission-mode", o.permissionMode ?? "default");
    for (const t of o.allowedTools ?? []) a.push("--allowed-tool", t);
    if (o.primer) a.push("--append-system-prompt", o.primer);
  } else if (o.effort) a.push("--effort", o.effort);
  const p = await asAgent(a, message, 10 * 60_000);
  if (p.code === 2 || p.code === 3) throw new Error(p.stderr.trim() || `agentrun refused (exit ${p.code}).`);
  const out = p.stdout.toString("utf8");
  return harness === "claude" ? parseClaude(out, p.code, p.stderr) : parseCodex(out, p.code, p.stderr);
}
