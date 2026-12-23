// apps/hildegard/src/lib/agents/types.ts — what a turn returns, whichever harness ran it.

export type Harness = "claude" | "codex";

/** A turn's result. Claude reports dollars (cost); Codex, under a ChatGPT login, reports tokens (usage). */
export type TurnOut = {
  reply: string;
  session?: string;
  cost?: number;
  usage?: { input?: number; cached?: number; output?: number };
  error?: string;
};

/** The options a board turn may set. The confined wrapper (agentrun) checks each again. */
export type TurnOpts = {
  model?: string;
  session?: string;
  budgetUsd?: string;       // claude only
  permissionMode?: "default" | "acceptEdits" | "plan"; // claude only
  allowedTools?: string[];  // claude only
  primer?: string;          // claude only; Codex reads AGENTS.md in its clone
  effort?: "minimal" | "low" | "medium" | "high" | "xhigh"; // codex only
  readOnly?: boolean;
};
