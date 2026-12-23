// apps/hildegard/src/lib/agents/codex.ts — parse a `codex exec --json` turn (JSONL on stdout).
//
// The session is thread.started's thread_id; the reply is the last agent_message with
// phase "final_answer" (interim narration is phase "commentary" and is dropped; core's parser
// joins them all, which the plan's reconnaissance flagged); usage comes from turn.completed.
// Codex runs only as the agent user, through agentrun.ts (Decision 2026-12-20, F1).
import type { TurnOut } from "./types";

type Ev = {
  type: string;
  thread_id?: string;
  item?: { type?: string; text?: string; phase?: string };
  usage?: { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number };
  error?: { message?: string } | string;
  message?: string;
};

export function parseCodex(stdout: string, code: number | null, stderr: string): TurnOut {
  let session: string | undefined, final: string | undefined, last: string | undefined, error: string | undefined;
  let usage: TurnOut["usage"];
  for (const line of stdout.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    let e: Ev;
    try { e = JSON.parse(line) as Ev; } catch { continue; }
    if (e.type === "thread.started" && e.thread_id) session = e.thread_id;
    else if (e.type === "item.completed" && e.item?.type === "agent_message" && typeof e.item.text === "string") {
      last = e.item.text;
      if (e.item.phase === "final_answer") final = e.item.text;
    } else if (e.type === "turn.completed" && e.usage) {
      usage = { input: e.usage.input_tokens, cached: e.usage.cached_input_tokens, output: e.usage.output_tokens };
    } else if (e.type === "turn.failed" || e.type === "error") {
      error = typeof e.error === "string" ? e.error : e.error?.message ?? e.message ?? "The turn failed.";
    }
  }
  if (!session && !error) throw new Error(`The runner stopped (exit ${code}). ${stderr}`.slice(0, 2000));
  if (code !== 0 && !error) error = `Codex exited ${code}.`;
  return { reply: final ?? last ?? "", session, usage, error };
}
