// apps/mixtape/src/components/earthlab/participant/CohortPage.tsx
//
// A learner's page for one enrolment: fetches the cohort payload, writes progress, and opens the lesson
// reader. What it shows is CohortView (shared with the Course Blank Page's preview pane).

'use client';

import { useState } from 'react';
import { Box, Button, Spinner, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { downloadPacketFile, fetchCohortLearn, setModuleProgress } from '@mixtape/api/clients/earthlab/earthlabApi';
import type { PacketItem, ProgressStatus } from '@mixtape/api/clients/earthlab/earthlabApi';
import { toaster } from '@/components/ui/toaster';
import { LessonReader } from './LessonReader';
import { CohortView } from './CohortView';
import { PacketDocumentReader } from './PacketDocumentReader';

interface Props {
  groupSlug: string;
  courseSlug: string;
  cohortId: string;
  onBack: () => void;
}

export function CohortPage({ groupSlug, courseSlug, cohortId, onBack }: Props) {
  const queryClient = useQueryClient();
  const key = ['earthlab', 'learn', groupSlug, courseSlug, cohortId];
  const [lessonSlug, setLessonSlug] = useState<string | null>(null);
  const [packetDocId, setPacketDocId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => fetchCohortLearn(groupSlug, courseSlug, cohortId),
  });

  const progress = useMutation({
    mutationFn: ({ moduleId, status }: { moduleId: string; status: ProgressStatus }) =>
      setModuleProgress(groupSlug, courseSlug, cohortId, moduleId, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key });
      queryClient.invalidateQueries({ queryKey: ['earthlab', 'my-enrollments'] });
    },
    onError: () => toaster.create({ title: 'Could not save your progress', type: 'error' }),
  });

  const openPacketItem = async (item: PacketItem) => {
    if (item.kind === 'document' && item.document_id) { setPacketDocId(item.document_id); return; }
    if (item.kind !== 'file' || !item.file_id) return;
    try {
      const { blob, filename } = await downloadPacketFile(groupSlug, courseSlug, cohortId, item.file_id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename ?? item.title;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toaster.create({ title: 'Could not download the file', type: 'error' });
    }
  };

  if (packetDocId) {
    return (
      <PacketDocumentReader
        groupSlug={groupSlug} courseSlug={courseSlug} cohortId={cohortId} pieceId={packetDocId}
        onBack={() => setPacketDocId(null)}
      />
    );
  }

  if (lessonSlug) {
    return (
      <LessonReader
        groupSlug={groupSlug} courseSlug={courseSlug} cohortId={cohortId} lessonSlug={lessonSlug}
        onOpenLesson={setLessonSlug} onBackToWeeks={() => setLessonSlug(null)}
      />
    );
  }

  if (isLoading) {
    return <Box className="crp-loading" textAlign="center" py={10} role="status" aria-label="Loading course"><Spinner size="lg" /></Box>;
  }
  if (isError || !data) {
    return (
      <VStack className="crp-error" align="start" gap={3}>
        <Text role="alert" color="status.danger.fg">This course is not available to you.</Text>
        <Button variant="ghost" size="sm" onClick={onBack}>Back to My Courses</Button>
      </VStack>
    );
  }

  return (
    <VStack className="crp-root" align="stretch" gap={6}>
      <Button variant="ghost" size="sm" alignSelf="flex-start" onClick={onBack}>Back to My Courses</Button>
      <CohortView
        data={data}
        mode="learner"
        onOpenLesson={setLessonSlug}
        onSetProgress={(moduleId, status) => progress.mutate({ moduleId, status })}
        onOpenPacketItem={openPacketItem}
        busyModuleId={progress.isPending ? progress.variables?.moduleId ?? null : null}
      />
    </VStack>
  );
}

export default CohortPage;
