// apps/mixtape/src/components/earthlab/course-blank-page/PacketEditor.tsx
//
// The steward's Packet editor, in the Course Blank Page's editing pane: open the Course's Packet
// (a course-scope Collection, created on first use), then manage its items with the existing
// Collection components (list, reorder, remove; upload or add documents). The learner's list is in the
// Preview pane, re-fetched when this reports a change. Not here yet: hide an item as a draft, rename an
// item, link items (design P2). puddlejump zz/design-course-packet-2026-12-06.md.

"use client";

import { useCallback, useEffect, useState } from "react";
import { Box, Button, Heading, HStack, Text, VStack } from "@chakra-ui/react";
import {
  fetchCoursePacket,
  openCoursePacket,
  type PacketSummary,
} from "@mixtape/api/clients/earthlab/earthlabApi";
import { CollectionItemsList } from "@/components/stackroom/CollectionItemsList";
import { CollectionBrowser } from "@/components/stackroom/CollectionBrowser";

interface Props {
  groupSlug: string;
  courseSlug: string;
  /** Called when the Packet's items change, so the preview can refresh. */
  onChanged: () => void;
}

export function PacketEditor({ groupSlug, courseSlug, onChanged }: Props) {
  const [packet, setPacket] = useState<PacketSummary | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listTick, setListTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPacket(null); setAdding(false); setError(null);
    fetchCoursePacket(groupSlug, courseSlug)
      .then((p) => { if (!cancelled) setPacket(p); })
      .catch(() => { if (!cancelled) setError("Could not load the Packet."); });
    return () => { cancelled = true; };
  }, [groupSlug, courseSlug]);

  const open = useCallback(async () => {
    try {
      setPacket(await openCoursePacket(groupSlug, courseSlug));
      setError(null);
    } catch {
      setError("Could not open the Packet.");
    }
  }, [groupSlug, courseSlug]);

  const changed = useCallback(() => { setListTick((n) => n + 1); onChanged(); }, [onChanged]);

  return (
    <Box className="cbp-packet" as="section" aria-labelledby="cbp-packet-title" mt={6}>
      <HStack justify="space-between" mb={2}>
        <Heading id="cbp-packet-title" size="sm">Packet</Heading>
        {packet?.collection_id && (
          <Button size="xs" variant="outline" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            {adding ? "Done adding" : "Add to the Packet"}
          </Button>
        )}
      </HStack>
      <Text fontSize="sm" color="fg.muted" mb={3}>
        Handouts and the syllabus: learners read them, never edit them, and always see the current version.
      </Text>
      {error && <Text role="alert" fontSize="sm" color="status.danger.fg" mb={2}>{error}</Text>}
      {!packet && !error && <Text fontSize="sm" color="fg.muted">Loading…</Text>}
      {packet && !packet.collection_id && (
        <Button size="sm" onClick={open}>Open the Packet</Button>
      )}
      {packet?.collection_id && (
        <VStack align="stretch" gap={4}>
          {adding && <CollectionBrowser collectionId={packet.collection_id} onItemAdded={changed} />}
          <CollectionItemsList
            collectionId={packet.collection_id}
            groupSlug={groupSlug}
            canReorder
            refreshTrigger={listTick}
            onChanged={onChanged}
          />
        </VStack>
      )}
    </Box>
  );
}

export default PacketEditor;
