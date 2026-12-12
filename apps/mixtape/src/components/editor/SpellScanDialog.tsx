// apps/mixtape/src/components/editor/SpellScanDialog.tsx
//
// Sequential spell-check dialog over the current dictionary-backed scan.
//
// "Fix & Remember" adds the pair to the user's personal corrections (persisted
// to the backend), so inline autocorrect will catch it on future keystrokes.

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, HStack, IconButton, Input, Spinner, Text, VStack } from "@chakra-ui/react";
import { IconTextSpellcheck, IconX } from "@tabler/icons-react";
import { Editor } from "@tiptap/react";
import { useColorModeValue } from "@components/ui/color-mode";
import type { SpellFinding } from "@/lib/spell/scan";
import { SpellBulkDialog } from "./SpellBulkDialog";

// ─── scan utilities ──────────────────────────────────────────────────────────

// ─── component ───────────────────────────────────────────────────────────────

interface SpellScanDialogProps {
  editor: Editor;
  addReplacement: (wrong: string, correct: string) => void;
  addIgnore: (word: string) => void;
  /** Stop flagging this word anywhere in this document (saved with the document). */
  onSkipDocument: (word: string) => void;
  findings: SpellFinding[];
  scanStatus: "loading" | "ready" | "error";
  onRescan: () => void;
  onClose: () => void;
}

export function SpellScanDialog({ editor, addReplacement, addIgnore, onSkipDocument, findings, scanStatus, onRescan, onClose }: SpellScanDialogProps) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const [idx, setIdx] = useState(0);
  const [suggestion, setSuggestion] = useState("");
  // "Skip this once" is remembered for the whole session by word + surrounding text,
  // so it holds across rescans even though positions shift.
  const [bulkOpen, setBulkOpen] = useState(false);
  const [skippedOnce, setSkippedOnce] = useState<ReadonlySet<string>>(() => new Set());
  const occurrenceKey = useCallback((finding: SpellFinding) => {
    const doc = editor.state.doc;
    const size = doc.content.size;
    const before = doc.textBetween(Math.max(0, finding.from - 20), Math.min(finding.from, size), " ");
    const after = doc.textBetween(Math.min(finding.to, size), Math.min(size, finding.to + 20), " ");
    return `${before}\u0000${finding.text}\u0000${after}`;
  }, [editor]);
  const matches = useMemo(
    () => findings.filter((finding) => !skipped.has(finding.text.toLowerCase()) && !skippedOnce.has(occurrenceKey(finding))),
    [findings, skipped, skippedOnce, occurrenceKey],
  );
  const isDone = scanStatus === "ready" && idx >= matches.length;

  const panelBg = useColorModeValue("white", "gray.800");
  const contextBg = useColorModeValue("gray.50", "gray.700");
  const mutedColor = useColorModeValue("gray.500", "gray.400");

  useEffect(() => {
    if (scanStatus !== "ready") return;
    setIdx(0);
  }, [findings, scanStatus]);

  const current = scanStatus === "ready" && !isDone ? matches[idx] : null;
  useEffect(() => {
    if (!current) return; // searching: leave the box as it was
    setSuggestion(current.suggestions[0] ?? "");
    editor.commands.setTextSelection({ from: current.from, to: current.to });
  }, [current, editor]);

  // While a rescan runs, keep showing the last word (controls off) so the panel
  // never changes size; a small spinner in the header says we are searching.
  const lastShown = useRef<SpellFinding | null>(null);
  if (current) lastShown.current = current;
  if (scanStatus === "ready" && isDone) lastShown.current = null;
  const searching = scanStatus === "loading";
  const shown = current ?? (searching ? lastShown.current : null);

  const context = useMemo(() => {
    if (!shown) return null;
    const doc = editor.state.doc;
    const from = Math.min(shown.from, doc.content.size);
    const to = Math.min(shown.to, doc.content.size);
    const before = doc.textBetween(Math.max(0, from - 50), from, " ").trimStart();
    const after = doc.textBetween(to, Math.min(doc.content.size, to + 50), " ").trimEnd();
    return { before, after };
  }, [shown, editor]);

  const handleFix = useCallback(() => {
    if (!current || !suggestion.trim()) return;
    editor.chain().focus()
      .setTextSelection({ from: current.from, to: current.to })
      .insertContent(suggestion.trim())
      .run();
    onRescan();
  }, [current, suggestion, editor, onRescan]);

  const handleFixAndRemember = useCallback(() => {
    if (!current) return;
    if (!suggestion.trim()) return;
    addReplacement(current.text, suggestion.trim());
    handleFix();
  }, [current, suggestion, addReplacement, handleFix]);

  const skipOnceFinding = useCallback((finding: SpellFinding) => {
    setSkippedOnce((previous) => new Set(previous).add(occurrenceKey(finding)));
  }, [occurrenceKey]);

  const handleSkipOnce = useCallback(() => {
    if (!current) return;
    skipOnceFinding(current);
    setIdx(idx >= matches.length - 1 ? matches.length : idx);
    if (idx >= matches.length - 1) editor.commands.focus();
  }, [current, idx, matches, editor, skipOnceFinding]);

  const handleSkipDocument = useCallback(() => {
    if (!current) return;
    onSkipDocument(current.text);
    setSkipped((previous) => new Set(previous).add(current.text.toLowerCase()));
    setIdx(idx >= matches.length - 1 ? matches.length : idx);
  }, [current, onSkipDocument, idx, matches]);

  const handleAddWord = useCallback(() => {
    if (!current) return;
    addIgnore(current.text);
    setSkipped((previous) => new Set(previous).add(current.text.toLowerCase()));
    setIdx(idx >= matches.length - 1 ? matches.length : idx);
  }, [current, addIgnore, idx, matches]);

  const handleDone = useCallback(() => {
    editor.commands.focus();
    onClose();
  }, [editor, onClose]);

  return (
    <Box
      position="fixed"
      bottom={6}
      right={6}
      zIndex={9990}
      bg={panelBg}
      borderWidth="1px"
      borderColor="border"
      borderRadius="lg"
      boxShadow="xl"
      w="380px"
      p={4}
    >
      {/* Header */}
      <HStack justify="space-between" mb={3}>
        <HStack gap={2}>
          <IconTextSpellcheck size={16} />
          <Text fontWeight="semibold" fontSize="sm">Check Spelling</Text>
          {scanStatus === "ready" && !isDone && matches.length > 0 && (
            <Text fontSize="xs" color={mutedColor}>{idx + 1} of {matches.length}</Text>
          )}
          {searching && <Spinner size="xs" color={mutedColor} aria-label="Searching" />}
        </HStack>
        <IconButton aria-label="Close spell check" size="xs" variant="ghost" onClick={handleDone}>
          <IconX size={14} />
        </IconButton>
      </HStack>

      {!shown ? (
        <VStack gap={3} align="stretch">
          <Text fontSize="sm" color={mutedColor} textAlign="center" py={2}>
            {searching ? "Checking spelling..." : scanStatus === "error" ? "Spell check unavailable. Try again later." : matches.length === 0 ? "No spelling findings." : "Spell check complete."}
          </Text>
          <Button size="sm" variant="outline" onClick={handleDone}>Close</Button>
        </VStack>
      ) : (
        <VStack gap={3} align="stretch" opacity={searching ? 0.6 : 1} pointerEvents={searching ? "none" : "auto"} aria-busy={searching}>
          {/* Context strip */}
          <Box bg={contextBg} px={3} py={2} borderRadius="md" fontSize="sm" lineHeight="1.7">
            <Text as="span" color={mutedColor}>{context?.before}</Text>
            {context?.before && " "}
            <Text
              as="span"
              bg="yellow.200"
              color="yellow.900"
              px="2px"
              borderRadius="sm"
              fontWeight="semibold"
              _dark={{ bg: "yellow.700", color: "yellow.100" }}
            >
              {shown.text}
            </Text>
            {context?.after && " "}
            <Text as="span" color={mutedColor}>{context?.after}</Text>
          </Box>

          {/* Found / suggestion */}
          <HStack gap={4} px={1}>
            <VStack align="start" gap={0} flex={1}>
              <Text fontSize="10px" color={mutedColor} fontWeight="medium" letterSpacing="wide" textTransform="uppercase">Found</Text>
              <Text fontFamily="mono" fontSize="sm" color="red.500">{shown.text}</Text>
            </VStack>
            <Text color={mutedColor} fontSize="sm">→</Text>
            <VStack align="start" gap={0} flex={1}>
              <Text fontSize="10px" color={mutedColor} fontWeight="medium" letterSpacing="wide" textTransform="uppercase">Suggestion</Text>
              <Input value={suggestion} onChange={(event) => setSuggestion(event.target.value)} size="sm" aria-label="Spelling replacement" />
            </VStack>
          </HStack>

          {/* Action buttons */}
          <VStack gap={2} align="stretch">
            <HStack gap={2}>
              <Button size="sm" colorPalette="blue" flex={1} onClick={handleFix} disabled={!suggestion.trim()}>
                Fix
              </Button>
              <Button size="sm" colorPalette="teal" flex={1} onClick={handleFixAndRemember} disabled={!suggestion.trim()}>
                Fix & Remember
              </Button>
            </HStack>
            <HStack gap={2}>
              <Button size="sm" variant="outline" flex={1} onClick={handleSkipOnce}>
                Skip this once
              </Button>
              <Button size="sm" variant="outline" flex={1} onClick={handleSkipDocument}>
                Skip this document
              </Button>
            </HStack>
            <Button size="sm" variant="outline" onClick={handleAddWord}>Add to my dictionary</Button>
            {matches.length > 1 && (
              <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>Review all {matches.length} in a table</Button>
            )}
            <Button size="sm" variant="ghost" onClick={handleDone} color={mutedColor}>
              Done
            </Button>
          </VStack>
        </VStack>
      )}
      {bulkOpen && (
        <SpellBulkDialog
          editor={editor}
          findings={matches}
          addReplacement={addReplacement}
          onSkipOnce={skipOnceFinding}
          onSkipDocument={(word) => {
            onSkipDocument(word);
            setSkipped((previous) => new Set(previous).add(word.toLowerCase()));
          }}
          onClose={() => { setBulkOpen(false); onRescan(); }}
        />
      )}
    </Box>
  );
}
