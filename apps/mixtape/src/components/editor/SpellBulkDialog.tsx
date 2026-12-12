// apps/mixtape/src/components/editor/SpellBulkDialog.tsx
//
// Optional bulk view of the spell scan: every finding as a row (wrong word,
// editable suggestion, context, four actions), scrollable in a wide dialog.
// Reached from the one-at-a-time SpellScanDialog ("Review all").
//
// Rows are a snapshot taken when the dialog opens. Each fix is applied with a
// transaction and the remaining rows are mapped through it, so positions stay
// right; a row whose text no longer matches the document is marked "changed".

"use client";

import { useCallback, useMemo, useState } from "react";
import { Box, Button, HStack, Input, Text } from "@chakra-ui/react";
import type { Editor } from "@tiptap/react";
import { useColorModeValue } from "@components/ui/color-mode";
import { DialogRoot, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter, DialogCloseTrigger } from "@components/ui/dialog";
import type { SpellFinding } from "@/lib/spell/scan";

type Row = SpellFinding & { id: number; suggestion: string };

interface SpellBulkDialogProps {
  editor: Editor;
  findings: SpellFinding[];
  addReplacement: (wrong: string, correct: string) => void;
  onSkipOnce: (finding: SpellFinding) => void;
  onSkipDocument: (word: string) => void;
  onClose: () => void;
}

const COLUMNS = "160px 200px minmax(260px, 1fr) 380px";

export function SpellBulkDialog({ editor, findings, addReplacement, onSkipOnce, onSkipDocument, onClose }: SpellBulkDialogProps) {
  const [rows, setRows] = useState<Row[]>(() =>
    findings.map((finding, id) => ({ ...finding, id, suggestion: finding.suggestions[0] ?? "" })),
  );
  const muted = useColorModeValue("gray.500", "gray.400");
  const headBg = useColorModeValue("gray.50", "gray.700");
  const line = useColorModeValue("gray.200", "gray.600");

  const stillThere = useCallback((row: SpellFinding) => {
    const size = editor.state.doc.content.size;
    return row.to <= size && editor.state.doc.textBetween(row.from, row.to, " ") === row.text;
  }, [editor]);

  const contextOf = useCallback((row: SpellFinding) => {
    const doc = editor.state.doc;
    const size = doc.content.size;
    if (row.to > size) return { before: "", after: "" };
    return {
      before: doc.textBetween(Math.max(0, row.from - 45), row.from, " ").trimStart(),
      after: doc.textBetween(row.to, Math.min(size, row.to + 45), " ").trimEnd(),
    };
  }, [editor]);

  const drop = useCallback((id: number) => setRows((previous) => previous.filter((row) => row.id !== id)), []);

  const fix = useCallback((row: Row, remember: boolean) => {
    const replacement = row.suggestion.trim();
    if (!replacement || !stillThere(row)) return;
    if (remember) addReplacement(row.text, replacement);
    const tr = editor.state.tr.insertText(replacement, row.from, row.to);
    editor.view.dispatch(tr);
    setRows((previous) => previous
      .filter((other) => other.id !== row.id)
      .map((other) => ({ ...other, from: tr.mapping.map(other.from, 1), to: tr.mapping.map(other.to, -1) })));
  }, [editor, addReplacement, stillThere]);

  const skipOnce = useCallback((row: Row) => {
    onSkipOnce(row);
    drop(row.id);
  }, [onSkipOnce, drop]);

  const skipDocument = useCallback((row: Row) => {
    onSkipDocument(row.text);
    const key = row.text.toLowerCase();
    setRows((previous) => previous.filter((other) => other.text.toLowerCase() !== key));
  }, [onSkipDocument]);

  const setSuggestion = useCallback((id: number, value: string) => {
    setRows((previous) => previous.map((row) => row.id === id ? { ...row, suggestion: value } : row));
  }, []);

  const rendered = useMemo(() => rows.map((row) => ({ row, ok: stillThere(row), context: contextOf(row) })), [rows, stillThere, contextOf]);

  return (
    <DialogRoot open onOpenChange={(details) => { if (!details.open) onClose(); }} size="cover" placement="center">
      <DialogContent className="sbd-dialog" bg="theme.bg" color="theme.text" maxW="min(1240px, 96vw)">
        <DialogHeader>
          <DialogTitle>Review all spelling ({rows.length} left)</DialogTitle>
        </DialogHeader>
        <DialogCloseTrigger />
        <DialogBody className="sbd-body" p={0}>
          <Box className="sbd-scroll" maxH="70vh" overflow="auto">
            <Box minW="1000px">
              <Box className="sbd-head" display="grid" gridTemplateColumns={COLUMNS} gap={3} px={4} py={2} position="sticky" top={0} zIndex={1} bg={headBg} borderBottomWidth="1px" borderColor={line} fontSize="xs" fontWeight="medium" textTransform="uppercase" letterSpacing="wide" color={muted}>
                <Text>Wrong word</Text><Text>Suggested correction</Text><Text>Context</Text><Text>Actions</Text>
              </Box>
              {rendered.length === 0 && <Text p={6} textAlign="center" color={muted}>Nothing left to review.</Text>}
              {rendered.map(({ row, ok, context }) => (
                <Box key={row.id} className="sbd-row" display="grid" gridTemplateColumns={COLUMNS} gap={3} px={4} py={2} alignItems="center" borderBottomWidth="1px" borderColor={line} opacity={ok ? 1 : 0.5}>
                  <Text fontFamily="mono" fontSize="sm" color="red.500" wordBreak="break-all">{row.text}</Text>
                  <Input size="sm" value={row.suggestion} aria-label={`Correction for ${row.text}`} onChange={(event) => setSuggestion(row.id, event.target.value)} disabled={!ok} />
                  <Text fontSize="sm" lineHeight="1.5">
                    <Text as="span" color={muted}>{context.before} </Text>
                    <Text as="span" bg="yellow.200" color="yellow.900" px="2px" borderRadius="sm" fontWeight="semibold" _dark={{ bg: "yellow.700", color: "yellow.100" }}>{row.text}</Text>
                    <Text as="span" color={muted}> {context.after}</Text>
                    {!ok && <Text as="span" color={muted}> (text changed; skip or close)</Text>}
                  </Text>
                  <HStack gap={1} flexWrap="nowrap">
                    <Button size="xs" colorPalette="blue" onClick={() => fix(row, false)} disabled={!ok || !row.suggestion.trim()}>Fix</Button>
                    <Button size="xs" colorPalette="teal" onClick={() => fix(row, true)} disabled={!ok || !row.suggestion.trim()}>Fix & Remember</Button>
                    <Button size="xs" variant="outline" onClick={() => skipOnce(row)}>Skip this once</Button>
                    <Button size="xs" variant="outline" onClick={() => skipDocument(row)}>Skip this document</Button>
                  </HStack>
                </Box>
              ))}
            </Box>
          </Box>
        </DialogBody>
        <DialogFooter><Button size="sm" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
}
