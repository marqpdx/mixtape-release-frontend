// apps/hildegard/src/app/page.tsx
// Phase 2: the board as a space (puddlejump zz/design-note-board-dialogues-and-decisions.md §1a).
// The server reads the files; the field (client) places, heats and expands the agents.
// The phase 1 list view is kept at /list.
import { loadBoard } from "@/lib/sources";
import Field from "./field";

export const dynamic = "force-dynamic";

export default function Page() {
  const b = loadBoard();
  return <Field board={b} />;
}
