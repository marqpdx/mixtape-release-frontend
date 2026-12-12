import { useCallback, useEffect, useMemo, useState } from "react";
import type * as Y from "yjs";

/**
 * Words the writer chose to "Skip this document" in the spell check.
 * Stored in the document's own Yjs map ("spellSkips"), so the choice is saved with
 * the document and shared with its collaborators. Without a Y.Doc (solo editors)
 * the list lasts until the editor closes.
 */
export function useDocumentSpellSkips(ydoc: Y.Doc | null | undefined) {
  const [words, setWords] = useState<string[]>([]);

  useEffect(() => {
    if (!ydoc) { setWords([]); return; }
    const map = ydoc.getMap<boolean>("spellSkips");
    const read = () => setWords(Array.from(map.keys()));
    read();
    map.observe(read);
    return () => map.unobserve(read);
  }, [ydoc]);

  const skipDocument = useCallback((word: string) => {
    const key = word.toLocaleLowerCase("en-US");
    if (ydoc) ydoc.getMap<boolean>("spellSkips").set(key, true);
    else setWords((previous) => previous.includes(key) ? previous : [...previous, key]);
  }, [ydoc]);

  return useMemo(() => ({ words, skipDocument }), [words, skipDocument]);
}
