// apps/hildegard/src/lib/agents/events.ts — the board records its own Dialogue turns (CTO, 2026-12-29).
//
// A turn the board runs writes the same turn-end event as the terminal hooks (puddlejump
// tools/turn-events/), to puddlejump/agents/<name>/events.jsonl, marked via "board". The board
// writes it, not the agent: a confined agent can't reach the real events.jsonl, and this stays one
// place to record a turn whatever harness ran it (Claude, Codex, or a later cloud AI), behind the
// same TurnOut. The turn line is read by the one parser, turn_line.py, so every route parses alike.
// Recording never fails a turn: any error is swallowed.
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { PUDDLEJUMP } from "@/lib/sources";
import { run } from "./spawn";
import type { Harness } from "./types";

const PARSER = path.join(PUDDLEJUMP, "tools", "turn-events", "turn_line.py");
const REPLY_MAX = 8000, ASK_MAX = 2000; // as turn_line.py and codex-notify.py
const utc = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** The env a board-run CLI gets: without MIXTAPE_AGENT, so the CTO's own hooks don't record (or gate) the turn too. */
export function boardEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.MIXTAPE_AGENT;
  delete env.MIXTAPE_VIA;
  return env;
}

async function parseLine(reply: string): Promise<Record<string, unknown>> {
  try {
    const p = await run("python3", ["-I", PARSER, "--text"], { cwd: PUDDLEJUMP, input: reply, timeoutMs: 10_000, env: boardEnv() });
    const o = JSON.parse(p.stdout.toString("utf8")) as Record<string, unknown>;
    delete o.reply; // the event keeps its own copy, capped below
    return o;
  } catch { return { line: "unparsed" }; }
}

export type BoardTurn = { who?: string; harness: Harness; session?: string; began: Date; ask: string; reply: string; error?: string };

export async function recordBoardTurn(t: BoardTurn): Promise<void> {
  try {
    const agent = (t.who ?? "Puddlejump").toLowerCase().replace(/[^a-z0-9-]/g, "");
    const folder = path.join(PUDDLEJUMP, "agents", agent);
    if (!agent || !existsSync(folder)) return;
    const event = {
      at: utc(new Date()), agent, event: "turn-end", session: t.session ?? "", via: "board", harness: t.harness,
      began: t.began.toISOString(),
      ...(t.error ? { error: t.error.slice(0, 500) } : {}),
      ...(await parseLine(t.reply)),
      reply: t.reply.slice(0, REPLY_MAX),
      ask: t.ask.slice(0, ASK_MAX),
    };
    appendFileSync(path.join(folder, "events.jsonl"), JSON.stringify(event) + "\n");
  } catch {}
}
