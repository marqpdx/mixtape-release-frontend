// apps/mixtape/src/components/earthlab/participant/MyCoursesWorkArea.tsx
//
// The learner's entry to EarthLab (member dashboard → EarthLab → My Courses).
// List of the caller's enrolments, then the cohort page. Card language follows the
// public writing page's issue card: an accent-soft cover with a large serif
// numeral, mono labels, and the title and actions beside it.

'use client';

import { useState } from 'react';
import { Box, Button, Heading, HStack, Spinner, Text, VStack } from '@chakra-ui/react';
import { useQuery } from '@tanstack/react-query';
import { fetchMyEnrollments } from '@mixtape/api/clients/earthlab/earthlabApi';
import type { MyEnrollment } from '@mixtape/api/clients/earthlab/earthlabApi';
import { CohortPage } from './CohortPage';

export const monoLabelProps = {
  fontFamily: 'mono',
  fontSize: '0.72rem',
  fontWeight: '600',
  letterSpacing: '0.13em',
  textTransform: 'uppercase',
  color: 'theme.textMuted',
} as const;

interface Selected {
  groupSlug: string;
  courseSlug: string;
  cohortId: string;
}

export function MyCoursesWorkArea({ groupSlug }: { groupSlug?: string } = {}) {
  const [selected, setSelected] = useState<Selected | null>(null);

  const { data: all, isLoading, isError } = useQuery({
    queryKey: ['earthlab', 'my-enrollments'],
    queryFn: fetchMyEnrollments,
  });
  // Inside a group's member view, show only that group's courses.
  const enrollments = groupSlug ? all?.filter((e) => e.group?.slug === groupSlug) : all;

  if (selected) {
    return <CohortPage {...selected} onBack={() => setSelected(null)} />;
  }

  if (isLoading) {
    return (
      <Box className="mcw-loading" textAlign="center" py={10} role="status" aria-label="Loading your courses">
        <Spinner size="lg" />
      </Box>
    );
  }

  if (isError) {
    return <Text role="alert" color="status.danger.fg">Could not load your courses.</Text>;
  }

  return (
    <VStack className="mcw-root" align="stretch" gap={6}>
      <Heading size="lg">My Courses</Heading>
      {!enrollments || enrollments.length === 0 ? (
        <Text color="theme.textMuted">You are not enrolled in a course yet.</Text>
      ) : (
        enrollments.map((e) => (
          <EnrollmentCard
            key={e.enrollment_id}
            enrollment={e}
            onOpen={() => e.group && setSelected({
              groupSlug: e.group.slug, courseSlug: e.course.slug, cohortId: e.cohort.id,
            })}
          />
        ))
      )}
    </VStack>
  );
}

function EnrollmentCard({ enrollment: e, onOpen }: { enrollment: MyEnrollment; onOpen: () => void }) {
  const pct = e.modules_total ? Math.round((e.modules_completed / e.modules_total) * 100) : 0;
  const titleId = `mcw-title-${e.enrollment_id}`;
  return (
    <Box
      as="article"
      aria-labelledby={titleId}
      className="mcw-card"
      display="grid"
      gridTemplateColumns={{ base: '1fr', md: 'minmax(160px, 28%) 1fr' }}
      borderWidth="1px"
      borderColor="theme.border"
      borderRadius="16px"
      overflow="hidden"
      bg="theme.surface"
    >
      <VStack className="mcw-cover" align="start" justify="space-between" p={6} minH="180px" bg="theme.accentSoft">
        <Text {...monoLabelProps} color="theme.accent">Course</Text>
        <Text fontFamily="heading" fontSize="4.5rem" lineHeight="0.9" color="theme.accent">
          {e.modules_completed}<Text as="span" fontSize="2rem">/{e.modules_total}</Text>
        </Text>
        <Text fontFamily="mono" fontSize="0.75rem" color="theme.textSecondary">weeks done</Text>
      </VStack>
      <VStack className="mcw-summary" align="start" gap={3} p={6}>
        <Heading id={titleId} as="h3" fontFamily="heading" fontWeight="400" fontSize="1.75rem" lineHeight="1.15">
          {e.course.title}
        </Heading>
        <Text fontFamily="mono" fontSize="0.75rem" color="theme.textMuted">
          {e.cohort.title}{e.group ? ` · ${e.group.title}` : ''}
          {e.enrollment_status === 'completed' ? ' · alumnus' : ''}
        </Text>
        {e.course.summary && <Text color="theme.textSecondary">{e.course.summary}</Text>}
        <Box w="100%" h="6px" borderRadius="full" bg="theme.border" role="progressbar"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Course progress">
          <Box h="100%" borderRadius="full" bg="theme.accent" w={`${pct}%`} />
        </Box>
        <Button onClick={onOpen} size="sm" bg="theme.accent" color="theme.accentText" disabled={!e.group}>
          {e.modules_completed === 0 ? 'Begin' : e.modules_completed >= e.modules_total ? 'Review' : 'Continue'}
        </Button>
      </VStack>
    </Box>
  );
}

export default MyCoursesWorkArea;
