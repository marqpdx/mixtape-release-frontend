// Types and states shared by the desk's server loader and its client page (no node imports).
import type { Agent } from "./sources";

export const DESK_STATES = [
  { key: "needs-you", mark: "🙋", name: "Needs you" },
  { key: "blocked", mark: "⛔", name: "Blocked" },
  { key: "working", mark: "🟢", name: "Working" },
  { key: "waiting", mark: "⏸", name: "Waiting" },
  { key: "idle", mark: "💤", name: "Idle" },
  { key: "unreported", mark: "·", name: "No live status" },
] as const;
export type DeskState = (typeof DESK_STATES)[number]["key"];

export type Now = {
  state: DeskState; on: string; doing: string; asks: string[]; blockedBy: string; waitingOn: string;
  intent: string;                // now.md's intent: what the agent means to do now, temporal (CTO, 2026-12-28); "" if unset
  lastCommit: string; model: string; updated: string; ageMin: number | null; stale: boolean;
  answersPending: number; proposed: string[]; body: string;
};
export type Report = { title: string; where: string; date: string };

// The agent-flow view (CTO, 2026-12-28; handoff-2026-12-28-opie-turn-line-hook-and-agent-flow-view.md):
// one box per turn, from agents/<name>/events.jsonl. The turn line (puddlejump agents/README.md §1a)
// gives kind, signals and summary; a turn with no line shows the rules digest, marked so.
export const TURN_KINDS = [
  { key: "working", mark: "🔵", name: "Working" },
  { key: "done", mark: "🟢", name: "Done" },
  { key: "idle", mark: "⚪", name: "Idle" },
  { key: "file", mark: "🟣", name: "To file" },
  { key: "ask", mark: "🟡", name: "Ask" },
  { key: "approve", mark: "🟠", name: "Approve" },
] as const;
export type TurnKind = (typeof TURN_KINDS)[number]["key"];
export type Turn = {
  at: string;                    // turn end, ISO (used for day markers and order, never shown as a clock time)
  day: string;                   // YYYY-MM-DD, local
  line: "ok" | "missing" | "malformed" | "none"; // none: written before the hook read turn lines
  kind: TurnKind | null; signals: string[]; summary: string;
  digest: string;                // the rules digest (zz/agent-workflow-findings.md §3)
  asked: boolean; long: boolean; via: string;
  reply: string;                 // the whole reply, up to 8000 characters, for the hover ("" for older events)
  session: string;               // the session id the hook recorded ("" if none)
  ask: string;                   // what the CTO wrote that turn, when the hook kept it (Codex only; "" otherwise)
  ageMin: number | null;         // minutes before the desk was read, worked out on the server
};
// A recap (CTO, 2026-12-28): Claude Code's one- or two-sentence "where we are" in a session's
// transcript, with the conversation turns since the recap before. text "" marks the turns after the
// newest recap, which has none yet. The turns themselves are fetched on click (/api/recap), not sent
// with the desk: `n` counts them and `lead` is the last reply's first line, for the box with no recap.
export type Exchange = { at: string; ask: string; reply: string };
export type Recap = { at: string; day: string; text: string; session: string; n: number; lead: string; ageMin: number | null };
// An ask in now.md, struck when the records show it answered (/sts rules, zz/agent-workflow-findings.md §5).
export type FlowAsk = { text: string; struck: string | null };
export type Seat = Agent & {
  dir: string; now: Now;
  featured: boolean;              // one of the first agents Hildegard serves (CTO, 2026-12-20)
  waitsOn: string[];              // other agents named in waiting_on / blocked_by
  reports: Report[];              // newest first, up to 3
  commits: { title: string; where: string; date: string }[]; // newest first, up to 5
  turns: Turn[];                  // oldest first, the last TURNS_KEPT, less those of sessions with recaps
  recaps: Recap[];                // oldest first, from the transcripts of the sessions in events.jsonl
  flowAsks: FlowAsk[];            // now.md's asks, each struck if already answered
  lastActivity: string;           // the later of the last turn and now.md's updated, ISO ("" if neither)
  quietDays: number | null;       // days since lastActivity, worked out on the server (null if none)
};
// Who waits on whom (CTO, 2026-12-20): from each agent's now.md, a first step toward a dependency view.
export type Edge = { from: string; to: string; why: string; kind: "waiting" | "blocked" };
export type Ask = { agent: string; text: string; updated: string; ageMin: number | null };
export type Gap = { kind: string; title: string; where: string };
export type Desk = {
  asOf: string; seats: Seat[]; asks: Ask[];
  handoffs: { title: string; where: string }[]; reports: { title: string; where: string }[];
  gaps: Gap[]; edges: Edge[];
};

