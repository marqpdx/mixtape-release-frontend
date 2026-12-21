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
  lastCommit: string; model: string; updated: string; ageMin: number | null; stale: boolean;
  answersPending: number; proposed: string[]; body: string;
};
export type Report = { title: string; where: string; date: string };
export type Seat = Agent & {
  dir: string; now: Now;
  featured: boolean;              // one of the first agents Hildegard serves (CTO, 2026-12-20)
  waitsOn: string[];              // other agents named in waiting_on / blocked_by
  reports: Report[];              // newest first, up to 3
  commits: { title: string; where: string; date: string }[]; // newest first, up to 5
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

