// apps/mixtape/src/components/earthlab/participant/PacketDocumentReader.tsx
//
// One Packet document (a syllabus or handout written as a document), read inside the learner's cohort page.
// Read-only; the Packet is the instructor's, always current.

'use client';

import { Box, Button, Heading, Spinner, Text, VStack } from '@chakra-ui/react';
import { useQuery } from '@tanstack/react-query';
import { fetchPacketDocument } from '@mixtape/api/clients/earthlab/earthlabApi';
import { TipTapRenderer } from '@components/tiptap/TipTapRenderer';
import type { TipTapDocument } from '@components/tiptap/TipTapRenderer';

interface Props {
  groupSlug: string;
  courseSlug: string;
  cohortId: string;
  pieceId: string;
  onBack: () => void;
}

export function PacketDocumentReader({ groupSlug, courseSlug, cohortId, pieceId, onBack }: Props) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['earthlab', 'packet-document', groupSlug, courseSlug, cohortId, pieceId],
    queryFn: () => fetchPacketDocument(groupSlug, courseSlug, cohortId, pieceId),
  });

  return (
    <VStack className="crp-packet-doc" align="stretch" gap={5}>
      <Button variant="ghost" size="sm" alignSelf="flex-start" onClick={onBack}>Back to the course</Button>
      {isLoading && <Box textAlign="center" py={10} role="status" aria-label="Loading document"><Spinner size="lg" /></Box>}
      {isError && <Text role="alert" color="status.danger.fg">This document is not available.</Text>}
      {data && (
        <>
          <Heading fontFamily="heading" fontWeight="400" fontSize="2rem" lineHeight="1.12">{data.title}</Heading>
          <TipTapRenderer content={data.body_json as TipTapDocument} />
        </>
      )}
    </VStack>
  );
}

export default PacketDocumentReader;
