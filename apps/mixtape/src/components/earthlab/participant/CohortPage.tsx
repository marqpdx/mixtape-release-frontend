// apps/mixtape/src/components/earthlab/participant/CohortPage.tsx
//
// A learner's page for one enrolment: the course's weeks as cards, with
// progress. The Cohort / Course switch (discussions) is Slice 2; this page
// is the cohort side and shows the course's shared content.

'use client';

import { useState } from 'react';
import { Box, Button, Heading, HStack, Spinner, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCohortLearn, setModuleProgress } from '@mixtape/api/clients/earthlab/earthlabApi';
import type { LearnerModule, ProgressStatus } from '@mixtape/api/clients/earthlab/earthlabApi';
import { toaster } from '@/components/ui/toaster';
import { monoLabelProps } from './MyCoursesWorkArea';
import { LessonReader } from './LessonReader';
import ForumBySlug from '@components/threadworks/ForumBySlug';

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
  const [tab, setTab] = useState<'weeks' | 'forum'>('weeks');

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

  const pct = data.modules_total ? Math.round((data.modules_completed / data.modules_total) * 100) : 0;
  const nextIndex = data.modules.findIndex((m) => m.id === data.next_module_id);
  const next = nextIndex >= 0 ? data.modules[nextIndex] : undefined;

  return (
    <VStack className="crp-root" align="stretch" gap={6}>
      <Button variant="ghost" size="sm" alignSelf="flex-start" onClick={onBack}>Back to My Courses</Button>

      <VStack className="crp-header" align="start" gap={2}>
        <Text {...monoLabelProps}>{data.group.title} · {data.cohort.title}</Text>
        <Heading fontFamily="heading" fontWeight="400" fontSize="2.25rem" lineHeight="1.12">{data.course.title}</Heading>
        {data.course.summary && <Text color="theme.textSecondary" fontSize="lg">{data.course.summary}</Text>}
        <HStack w="100%" gap={3}>
          <Box flex="1" h="6px" borderRadius="full" bg="theme.border" role="progressbar"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Course progress">
            <Box h="100%" borderRadius="full" bg="theme.accent" w={`${pct}%`} />
          </Box>
          <Text fontFamily="mono" fontSize="0.75rem" color="theme.textMuted">
            {data.modules_completed} of {data.modules_total} weeks
          </Text>
        </HStack>
        {next ? (
          <Text className="crp-next" color="theme.text">
            Next: <strong>Week {nextIndex + 1} — {next.title}</strong>
          </Text>
        ) : data.modules_total > 0 ? (
          <Text className="crp-next" color="theme.text">You have finished every week.</Text>
        ) : null}
      </VStack>

      {data.cohort.forum_slug && (
        <HStack className="crp-tabs" role="tablist" aria-label="Cohort sections" gap={2}>
          <Button role="tab" aria-selected={tab === 'weeks'} size="sm" variant={tab === 'weeks' ? 'solid' : 'ghost'}
            onClick={() => setTab('weeks')}>Weeks</Button>
          <Button role="tab" aria-selected={tab === 'forum'} size="sm" variant={tab === 'forum' ? 'solid' : 'ghost'}
            onClick={() => setTab('forum')}>Cohort Forum</Button>
        </HStack>
      )}

      {tab === 'forum' && data.cohort.forum_slug ? (
        <Box className="crp-forum" role="tabpanel"><ForumBySlug forumSlug={data.cohort.forum_slug} /></Box>
      ) : data.modules.length === 0 ? (
        <Text color="theme.textMuted">The weeks for this course have not been set up yet.</Text>
      ) : (
        <VStack className="crp-weeks" as="ol" listStyleType="none" m={0} p={0} align="stretch" gap={4}>
          {data.modules.map((m, i) => (
            <WeekCard
              key={m.id}
              module={m}
              number={i + 1}
              onOpenLesson={setLessonSlug}
              isNext={m.id === data.next_module_id}
              busy={progress.isPending && progress.variables?.moduleId === m.id}
              onSet={(status) => progress.mutate({ moduleId: m.id, status })}
            />
          ))}
        </VStack>
      )}
    </VStack>
  );
}

function WeekCard({ module: m, number, isNext, busy, onSet, onOpenLesson }: {
  module: LearnerModule; number: number; isNext: boolean; busy: boolean;
  onSet: (s: ProgressStatus) => void; onOpenLesson: (slug: string) => void;
}) {
  const done = m.status === 'completed';
  const titleId = `crp-week-${m.id}`;
  const meta = [m.span, m.effort_hours != null ? `${m.effort_hours} hours` : null].filter(Boolean).join(' · ');
  return (
    <Box
      as="li"
      className="crp-week"
      display="grid"
      gridTemplateColumns={{ base: '1fr', md: 'minmax(130px, 22%) 1fr' }}
      borderWidth="1px"
      borderColor={isNext ? 'theme.accent' : 'theme.border'}
      borderRadius="16px"
      overflow="hidden"
      bg="theme.surface"
      aria-labelledby={titleId}
    >
      <VStack className="crp-week-cover" align="start" justify="space-between" p={5} minH="140px" bg="theme.accentSoft">
        <Text {...monoLabelProps} color="theme.accent">Week</Text>
        <Text fontFamily="heading" fontSize="5rem" lineHeight="0.9" color="theme.accent">{number}</Text>
        <Text fontFamily="mono" fontSize="0.75rem" color="theme.textSecondary">
          {done ? 'done' : m.status === 'in_progress' ? 'in progress' : ' '}
        </Text>
      </VStack>
      <VStack className="crp-week-body" align="start" gap={3} p={5}>
        <Heading id={titleId} as="h3" fontFamily="heading" fontWeight="400" fontSize="1.5rem" lineHeight="1.15">{m.title}</Heading>
        {meta && <Text fontFamily="mono" fontSize="0.75rem" color="theme.textMuted">{meta}</Text>}
        {m.summary && <Text color="theme.textSecondary" whiteSpace="pre-wrap">{m.summary}</Text>}
        {m.expectations.length > 0 && (
          <Box>
            <Text {...monoLabelProps} mb={1}>By the end you will likely be able to</Text>
            <Box as="ul" pl={5} m={0}>
              {m.expectations.map((x, i) => <li key={i}><Text as="span" fontSize="sm">{x}</Text></li>)}
            </Box>
          </Box>
        )}
        {m.lessons.length > 0 && (
          <Box w="100%">
            <Text {...monoLabelProps} mb={1}>In this week · {m.lessons.length} {m.lessons.length === 1 ? 'lesson' : 'lessons'}</Text>
            <VStack as="ol" listStyleType="none" m={0} p={0} align="stretch" gap={0}>
              {m.lessons.map((l, li) => (
                <Box as="li" key={l.id}>
                  <Button
                    variant="ghost" size="sm" w="100%" justifyContent="flex-start" h="auto" py={2}
                    onClick={() => onOpenLesson(l.slug)}
                  >
                    <Text as="span" fontFamily="mono" fontSize="0.75rem" color="theme.accent" mr={2}>
                      {String(li + 1).padStart(2, '0')}
                    </Text>
                    <Text as="span" textAlign="left" flex="1">{l.title}</Text>
                    <Text as="span" fontFamily="mono" fontSize="0.75rem" color="theme.textMuted" ml={2}>
                      {l.status === 'completed' ? 'done' : l.estimated_duration ? `${l.estimated_duration} min` : ''}
                    </Text>
                  </Button>
                </Box>
              ))}
            </VStack>
          </Box>
        )}
        <HStack gap={2}>
          {!done && m.status === 'not_started' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onSet('in_progress')}>Start this week</Button>
          )}
          {!done && (
            <Button size="sm" bg="theme.accent" color="theme.accentText" disabled={busy} onClick={() => onSet('completed')}>
              Mark week done
            </Button>
          )}
          {done && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSet('in_progress')}>Reopen</Button>
          )}
        </HStack>
      </VStack>
    </Box>
  );
}

export default CohortPage;
