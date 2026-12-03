// Command grammar for the Course Blank Page surface (plan: puddlejump
// zz/plan-course-blank-page-surface-2026-12-01.md, forks 4 and 5).
//
//   /cou                     list every course
//   /cou <text>              filter by title, summary or description
//   /cou new <title>         create a draft course ("new" is a verb)
//   /cou new "<title>"       same, quotes stripped
//   /cou "new"               filter by the literal word (quotes escape the verb)
//   /import                  open the import panel (3 or more characters of "import")
//
// The prefix rule: 3 or more characters of "course" ("/cou", "/cour", "/course").
// "/co" is deliberately not accepted: it is ambiguous with /commons.

export type CourseCommand =
  | { kind: "none" }
  | { kind: "list" }
  | { kind: "import" }
  | { kind: "filter"; text: string }
  | { kind: "new"; title: string }
  | { kind: "new-missing-title" };

const COMMAND_RE = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i;

function unquote(text: string): { text: string; quoted: boolean } {
  const m = /^"(.*)"$/s.exec(text) ?? /^“(.*)”$/s.exec(text);
  return m ? { text: m[1].trim(), quoted: true } : { text, quoted: false };
}

export function parseCourseCommand(input: string): CourseCommand {
  const trimmed = input.trim();
  const m = COMMAND_RE.exec(trimmed);
  if (!m) return { kind: "none" };
  const word = m[1].toLowerCase();
  if (word.length >= 3 && "import".startsWith(word)) return { kind: "import" };
  if (word.length < 3 || !"course".startsWith(word)) return { kind: "none" };

  const rest = (m[2] ?? "").trim();
  if (!rest) return { kind: "list" };

  const verb = /^new(?:\s+([\s\S]*))?$/i.exec(rest);
  if (verb) {
    const title = unquote((verb[1] ?? "").trim()).text;
    return title ? { kind: "new", title } : { kind: "new-missing-title" };
  }
  const { text } = unquote(rest);
  return text ? { kind: "filter", text } : { kind: "list" };
}
