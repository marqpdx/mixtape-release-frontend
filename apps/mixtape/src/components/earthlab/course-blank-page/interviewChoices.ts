// apps/mixtape/src/components/earthlab/course-blank-page/interviewChoices.ts
//
// The Course interview's buttons. The agent ends a turn that proposes a draft with one last line:
//   [choices: Accept draft and move on to Modules | edit: Edit summary]   or   [choices: Yes | reply: No (type your reply below)]
// The page hides that line from the text and shows each choice as a button. A plain choice is sent as the
// author's answer. One marked "edit:" puts the agent's [draft] text in the author's typing box instead, and
// one marked "reply:" just moves the cursor to the empty typing box ("No (type your reply below)").

export interface InterviewChoice {
  label: string;
  /** send: the label is sent as the answer. edit: the draft goes in the typing box. reply: the typing box is focused. */
  kind: "send" | "edit" | "reply";
}

const MAX_CHOICES = 3;
const COMPLETE = /\n*\[choices:([^\]]*)\]\s*$/i;
// A line still arriving ("[choices: Acc"), hidden too so it does not flash on screen while streaming.
const PARTIAL = /\n*\[choices:[^\]]*$/i;

/** The text without its choices line, and the choices it offered (none while the line is still arriving). */
export function splitChoices(content: string): { text: string; choices: InterviewChoice[] } {
  const done = COMPLETE.exec(content);
  if (done) {
    const choices = done[1]
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, MAX_CHOICES)
      .map((part): InterviewChoice => {
        const marked = /^(edit|reply):\s*/i.exec(part);
        if (!marked) return { label: part, kind: "send" };
        return { label: part.slice(marked[0].length), kind: marked[1].toLowerCase() === "edit" ? "edit" : "reply" };
      })
      .filter((c) => c.label.length > 0);
    return { text: content.slice(0, done.index).trimEnd(), choices };
  }
  const partial = PARTIAL.exec(content);
  if (partial) return { text: content.slice(0, partial.index).trimEnd(), choices: [] };
  return { text: content, choices: [] };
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
