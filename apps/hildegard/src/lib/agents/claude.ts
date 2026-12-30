// apps/hildegard/src/lib/agents/claude.ts — a headless Claude Code turn (`claude -p`), argv and parse.
//
// Two ways to run it: `claudeTurn` starts the CTO's own `claude` in a folder (the board's
// orchestrators today, unchanged from route.ts), and agentrun.ts runs it as the agent user.
import { run } from "./spawn";
import { boardEnv } from "./events";
import type { TurnOpts, TurnOut } from "./types";

const CLAUDE = process.env.CLAUDE_BIN ?? "claude";

type ClaudeJson = { result?: string; session_id?: string; total_cost_usd?: number; is_error?: boolean };

export function parseClaude(stdout: string, code: number | null, stderr: string): TurnOut {
  try {
    const o = JSON.parse(stdout) as ClaudeJson;
    return { reply: o.result ?? "", session: o.session_id, cost: o.total_cost_usd, error: o.is_error ? o.result ?? "The turn failed." : undefined };
  } catch {
    throw new Error(`The runner stopped (exit ${code}). ${stderr}`.slice(0, 2000));
  }
}

/** The CTO's own Claude Code, run in `cwd`: today's board runner, moved here unchanged. */
export async function claudeTurn(cwd: string, message: string, o: TurnOpts): Promise<TurnOut> {
  const args = [
    "-p", "--output-format", "json", "--model", o.model ?? "claude-opus-5-5",
    "--max-budget-usd", o.budgetUsd ?? "2", "--permission-mode", o.permissionMode ?? "default",
    ...(o.allowedTools?.length ? ["--allowedTools", ...o.allowedTools] : []),
    ...(o.primer ? ["--append-system-prompt", o.primer] : []),
    ...(o.session ? ["--resume", o.session] : []),
  ];
  const p = await run(CLAUDE, args, { cwd, input: message, env: boardEnv() }); // the board records the turn (events.ts)
  return parseClaude(p.stdout.toString("utf8"), p.code, p.stderr);
}
