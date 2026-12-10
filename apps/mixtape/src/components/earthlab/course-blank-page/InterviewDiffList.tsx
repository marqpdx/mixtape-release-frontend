// apps/mixtape/src/components/earthlab/course-blank-page/InterviewDiffList.tsx
//
// The files the interview agent changed in its own copy (build plan D2), each with its diff on request. Shown in
// the interview panel ("Changed this pass") and in the Outline ("Staged changes"). Nothing here writes: the
// author's real folder is not touched until the Review (D3).

"use client";

import { useState } from "react";
import { Badge, Box, Button, HStack, Text, VStack } from "@chakra-ui/react";
import type { InterviewFileChange } from "@mixtape/api/clients/earthlab/earthlabApi";

const STATUS_COLOR = { changed: "blue", added: "green", removed: "red" } as const;
const STATUS_LABEL = { changed: "changed", added: "new", removed: "removed" } as const;

function DiffText({ diff }: { diff: string }) {
  // The first two lines of a unified diff name the files; the page already says which file.
  const lines = diff.split("\n").filter((l) => !l.startsWith("--- ") && !l.startsWith("+++ "));
  return (
    <Box as="pre" fontSize="xs" whiteSpace="pre-wrap" bg="bg.muted" p={2} borderRadius="md" overflowX="auto" m={0}>
      {lines.map((line, i) => (
        <Text
          as="span"
          display="block"
          key={i}
          color={line.startsWith("+") ? "green.600" : line.startsWith("-") ? "red.600" : line.startsWith("@@") ? "fg.muted" : undefined}
          _dark={{ color: line.startsWith("+") ? "green.300" : line.startsWith("-") ? "red.300" : undefined }}
        >
          {line || " "}
        </Text>
      ))}
    </Box>
  );
}

export function InterviewDiffList({ changes }: { changes: InterviewFileChange[] }) {
  const [shown, setShown] = useState<Record<string, boolean>>({});
  if (changes.length === 0) return null;
  return (
    <VStack align="stretch" gap={1} className="cbp-diffs">
      {changes.map((c) => (
        <Box key={c.file}>
          <HStack gap={2} align="baseline">
            <Badge size="xs" colorPalette={STATUS_COLOR[c.status]}>{STATUS_LABEL[c.status]}</Badge>
            <Text fontSize="xs" flex="1" wordBreak="break-all">{c.file}</Text>
            <Button
              size="2xs"
              variant="ghost"
              aria-expanded={!!shown[c.file]}
              onClick={() => setShown((s) => ({ ...s, [c.file]: !s[c.file] }))}
            >
              {shown[c.file] ? "Hide changes" : "Show changes"}
            </Button>
          </HStack>
          {shown[c.file] && (
            <Box mt={1}>
              <DiffText diff={c.diff} />
              {c.truncated && <Text fontSize="xs" color="fg.muted">The change is longer than shown.</Text>}
            </Box>
          )}
        </Box>
      ))}
    </VStack>
  );
}

export default InterviewDiffList;
