// apps/mixtape/src/components/earthlab/participant/CohortPage.tsx
//
// A learner's page for one enrolment: fetches the cohort payload, writes progress, and opens the lesson
// reader. What it shows is CohortView (shared with the Course Blank Page's preview pane).

'use client';

import { useState } from 'react';
import { Box, Button, Spinner, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCohortLearn, setModuleProgress } from '@mixtape/api/clients/earthlab/earthlabApi';
import type { ProgressStatus } from '@mixtape/api/clients/earthlab/earthlabApi';
import { toaster } from '@/components/ui/toaster';
import { LessonReader } from './LessonReader';
import { CohortView } from './CohortView';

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
        busyModuleId={progress.isPending ? progress.variables?.moduleId ?? null : null}
      />
    </VStack>
  );
}

export default CohortPage;
