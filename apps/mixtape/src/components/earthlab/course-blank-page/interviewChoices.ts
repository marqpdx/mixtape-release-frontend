// apps/mixtape/src/components/earthlab/course-blank-page/interviewChoices.ts
//
// The Course interview's hidden last lines. The agent ends a reply with up to three, each on its own line:
//   [at: Modules]                                   which piece the question is about (the Outline marks it)
//   [settled: Course summary: the agreed wording]   one thing the author has just settled ("Settled so far")
//   [choices: Accept draft | edit: Edit summary | skip: Skip this for now]   the buttons
// The page hides these lines from the text and uses them. For the choices: a plain choice is sent as the
// author's answer; "edit:" puts the agent's [draft] text in the author's typing box; "reply:" moves the
// cursor to the empty typing box ("No (type your reply below)"); "skip:" sends a fixed skip answer
// (SKIP_MESSAGE), which the agent's instruction knows. The lines may come in any order; none may hold a "]".

export interface InterviewChoice {
  label: string;
  /** send: the label is sent as the answer. edit: the draft goes in the typing box. reply: the typing box is focused. skip: SKIP_MESSAGE is sent. */
  kind: "send" | "edit" | "reply" | "skip";
}

/** One thing the author has settled: the piece's name and the agreed wording (label is empty if the agent gave no name). */
export interface SettledItem {
  label: string;
  text: string;
}

export interface SplitReply {
  text: string;
  choices: InterviewChoice[];
  at: string | null;
  settled: SettledItem[];
}

/** What a skip button sends as the author's answer. The agent's instruction says what to do with it. */
export const SKIP_MESSAGE = "Skip this for now.";

const MAX_CHOICES = 3;
const COMPLETE = /\n*\[(choices|at|settled):([^\]]*)\]\s*$/i;
// A line still arriving ("[choices: Acc"), hidden too so it does not flash on screen while streaming.
const PARTIAL = /\n*\[(?:choices|at|settled):[^\]]*$/i;

function parseChoices(raw: string): InterviewChoice[] {
  return raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, MAX_CHOICES)
    .map((part): InterviewChoice => {
      const marked = /^(edit|reply|skip):\s*/i.exec(part);
      if (!marked) return { label: part, kind: "send" };
      return { label: part.slice(marked[0].length), kind: marked[1].toLowerCase() as "edit" | "reply" | "skip" };
    })
    .filter((c) => c.label.length > 0);
}

function parseSettled(raw: string): SettledItem | null {
  const value = raw.trim();
  if (!value) return null;
  const cut = value.indexOf(": ");
  if (cut <= 0) return { label: "", text: value };
  return { label: value.slice(0, cut).trim(), text: value.slice(cut + 2).trim() };
}

/** The text without its hidden lines, and what they said (nothing for a line still arriving). */
export function splitReply(content: string): SplitReply {
  let rest = content;
  let choices: InterviewChoice[] = [];
  let at: string | null = null;
  const settled: SettledItem[] = [];
  for (;;) {
    // A line still arriving is dropped first; the finished lines before it are then read as usual.
    const partial = PARTIAL.exec(rest);
    if (partial) {
      rest = rest.slice(0, partial.index);
      continue;
    }
    const done = COMPLETE.exec(rest);
    if (!done) break;
    const kind = done[1].toLowerCase();
    if (kind === "choices") choices = parseChoices(done[2]);
    else if (kind === "at") at = at ?? (done[2].trim() || null);
    else {
      const item = parseSettled(done[2]);
      if (item) settled.unshift(item);
    }
    rest = rest.slice(0, done.index);
  }
  return { text: rest.trimEnd(), choices, at, settled };
}

/** The text of the last [draft] paragraph, marker and any block-quote mark removed; null when there is none. */
export function draftText(content: string): string | null {
  const paragraphs = content.split(/\n{2,}/);
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const plain = paragraphs[i]
      .split("\n")
      .map((line) => line.replace(/^\s*>\s?/, ""))
      .join("\n")
      .trim();
    if (plain.startsWith("[draft]")) return plain.replace(/^\[draft\]\s*/, "").trim();
  }
  return null;
}

/** Where the interview is, read from the whole Dialogue: the piece the latest question is about, and everything settled so far (a later line with the same name replaces the earlier wording). */
export interface InterviewProgress {
  at: string | null;
  /** Every piece the agent has pointed at so far, in the order first named (so the Outline can show what has been touched). */
  visited: string[];
  settled: SettledItem[];
}

export const NO_PROGRESS: InterviewProgress = { at: null, visited: [], settled: [] };

export function interviewProgress(entries: { role: string; content?: string | null }[]): InterviewProgress {
  let at: string | null = null;
  const visited: string[] = [];
  const byLabel = new Map<string, SettledItem>();
  for (const entry of entries) {
    if (entry.role === "user" || !entry.content) continue;
    const reply = splitReply(entry.content);
    if (reply.at) {
      at = reply.at;
      if (!visited.includes(reply.at)) visited.push(reply.at);
    }
    for (const item of reply.settled) {
      const key = item.label.toLowerCase() || `~${byLabel.size}`;
      byLabel.set(key, item); // Map keeps the first-seen position when a key is set again
    }
  }
  return { at, visited, settled: [...byLabel.values()] };
}

/** True when two progresses say the same thing (so a streaming reply does not re-render the Outline for nothing). */
export function sameProgress(a: InterviewProgress, b: InterviewProgress): boolean {
  return (
    a.at === b.at &&
    a.visited.length === b.visited.length &&
    a.visited.every((v, i) => v === b.visited[i]) &&
    a.settled.length === b.settled.length &&
    a.settled.every((s, i) => s.label === b.settled[i].label && s.text === b.settled[i].text)
  );
}
