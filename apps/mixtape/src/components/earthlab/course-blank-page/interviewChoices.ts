// apps/mixtape/src/components/earthlab/course-blank-page/interviewChoices.ts
//
// The Course interview's buttons. The agent ends a turn that proposes a draft with one last line:
//   [choices: Accept draft and move on to Modules | edit: Edit summary]
// The page hides that line from the text and shows each choice as a button. A plain choice is sent as the
// author's answer; one marked "edit:" puts the agent's [draft] text in the author's typing box instead.

export interface InterviewChoice {
  label: string;
  /** True for "edit:": fills the typing box with the draft rather than sending anything. */
  edit: boolean;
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
      .map((part) => {
        const edit = /^edit:/i.test(part);
        return { label: edit ? part.replace(/^edit:\s*/i, "") : part, edit };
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
