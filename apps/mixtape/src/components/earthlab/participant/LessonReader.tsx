// apps/mixtape/src/components/earthlab/participant/LessonReader.tsx
//
// One lesson, read inside the learner's cohort page: the content, mark done /
// reopen, and previous / next through the course's lessons in order.

'use client';

import { Box, Button, Heading, HStack, Spinner, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCohortLesson, setLessonProgress } from '@mixtape/api/clients/earthlab/earthlabApi';
import type { ProgressStatus } from '@mixtape/api/clients/earthlab/earthlabApi';
import { TipTapRenderer } from '@components/tiptap/TipTapRenderer';
import type { TipTapDocument } from '@components/tiptap/TipTapRenderer';
import { toaster } from '@/components/ui/toaster';
import { monoLabelProps } from './MyCoursesWorkArea';

interface Props {
  groupSlug: string;
  courseSlug: string;
  cohortId: string;
  lessonSlug: string;
  onOpenLesson: (slug: string) => void;
  onBackToWeeks: () => void;
}

export function LessonReader({ groupSlug, courseSlug, cohortId, lessonSlug, onOpenLesson, onBackToWeeks }: Props) {
  const queryClient = useQueryClient();
  const key = ['earthlab', 'lesson', groupSlug, courseSlug, cohortId, lessonSlug];

  const { data: lesson, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => fetchCohortLesson(groupSlug, courseSlug, cohortId, lessonSlug),
  });

  const progress = useMutation({
    mutationFn: (status: ProgressStatus) => setLessonProgress(groupSlug, courseSlug, cohortId, lessonSlug, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key });
      queryClient.invalidateQueries({ queryKey: ['earthlab', 'learn', groupSlug, courseSlug, cohortId] });
    },
    onError: () => toaster.create({ title: 'Could not save your progress', type: 'error' }),
  });

  if (isLoading) {
    return <Box className="lsr-loading" textAlign="center" py={10} role="status" aria-label="Loading lesson"><Spinner size="lg" /></Box>;
  }
  if (isError || !lesson) {
    return (
      <VStack className="lsr-error" align="start" gap={3}>
        <Text role="alert" color="status.danger.fg">This lesson is not available.</Text>
        <Button variant="ghost" size="sm" onClick={onBackToWeeks}>Back to the weeks</Button>
      </VStack>
    );
  }

  const doc = lesson.tiptap_json as { content?: unknown[] } | null;
  const hasDoc = !!doc && Array.isArray(doc.content) && doc.content.length > 0;
  const done = lesson.status === 'completed';

  return (
    <VStack className="lsr-root" align="stretch" gap={6} maxW="72ch">
      <Button variant="ghost" size="sm" alignSelf="flex-start" onClick={onBackToWeeks}>Back to the weeks</Button>

      <VStack className="lsr-header" align="start" gap={2}>
        <Text {...monoLabelProps}>{lesson.module.title}</Text>
        <Heading fontFamily="heading" fontWeight="400" fontSize="2.25rem" lineHeight="1.12">{lesson.title}</Heading>
        <Text fontFamily="mono" fontSize="0.75rem" color="theme.textMuted">
          {lesson.estimated_duration ? `${lesson.estimated_duration} min` : ''}{done ? ' · done' : ''}
        </Text>
        {lesson.summary && <Text color="theme.textSecondary" fontSize="lg">{lesson.summary}</Text>}
      </VStack>

      <Box className="lsr-body" fontSize="1.0625rem" lineHeight="1.65">
        {hasDoc ? (
          <TipTapRenderer content={lesson.tiptap_json as unknown as TipTapDocument} />
        ) : (
          <Text whiteSpace="pre-wrap">{lesson.body}</Text>
        )}
      </Box>

      <HStack className="lsr-actions" gap={2} wrap="wrap">
        {done ? (
          <Button size="sm" variant="ghost" disabled={progress.isPending} onClick={() => progress.mutate('in_progress')}>
            Reopen
          </Button>
        ) : (
          <Button size="sm" bg="theme.accent" color="theme.accentText" disabled={progress.isPending}
            onClick={() => progress.mutate('completed')}>
            Mark lesson done
          </Button>
        )}
        {lesson.previous && (
          <Button size="sm" variant="outline" onClick={() => onOpenLesson(lesson.previous!.slug)}>
            ← {lesson.previous.title}
          </Button>
        )}
        {lesson.next && (
          <Button size="sm" variant="outline" onClick={() => onOpenLesson(lesson.next!.slug)}>
            {lesson.next.title} →
          </Button>
        )}
      </HStack>
    </VStack>
  );
}

export default LessonReader;
