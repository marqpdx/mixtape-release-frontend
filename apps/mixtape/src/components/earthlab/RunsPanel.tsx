// apps/mixtape/src/components/earthlab/RunsPanel.tsx
//
// Steward's view of a course's runs (cohorts): create a run, and add or drop
// the members enrolled in it. The learner's side is participant/.

'use client';

import { useState } from 'react';
import { Badge, Box, Button, Heading, HStack, Input, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCourseRun, dropRunEnrollment, enrollMemberInRun, fetchCourseRuns, fetchRunEnrollments,
} from '@mixtape/api/clients/earthlab/earthlabApi';
import type { CourseRunSummary } from '@mixtape/api/clients/earthlab/earthlabApi';
import { toaster } from '@/components/ui/toaster';

interface Props {
  groupSlug: string;
  courseSlug: string;
  courseStatus: string;
}

function errorText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { error?: string; detail?: string } } };
  return e.response?.data?.error || e.response?.data?.detail || fallback;
}

export function RunsPanel({ groupSlug, courseSlug, courseStatus }: Props) {
  const queryClient = useQueryClient();
  const runsKey = ['earthlab', 'runs', groupSlug, courseSlug];
  const [title, setTitle] = useState('');

  const { data: runs, isLoading } = useQuery({
    queryKey: runsKey,
    queryFn: () => fetchCourseRuns(groupSlug, courseSlug),
  });

  const create = useMutation({
    mutationFn: () => createCourseRun(groupSlug, courseSlug, { title: title.trim(), status: 'active' }),
    onSuccess: () => {
      setTitle('');
      queryClient.invalidateQueries({ queryKey: runsKey });
    },
    onError: (err) => toaster.create({ title: errorText(err, 'Could not create the run'), type: 'error' }),
  });

  return (
    <VStack className="rnp-root" align="stretch" gap={5}>
      {courseStatus !== 'published' && (
        <Box className="rnp-note" p={3} borderWidth="1px" borderColor="theme.border" borderRadius="md" bg="theme.bgSubtle">
          <Text fontSize="sm">
            This course is <strong>{courseStatus}</strong>. Learners can only open a published course, so set its
            status to published (Details tab) before they try it.
          </Text>
        </Box>
      )}

      <HStack className="rnp-new" gap={2}>
        <Input
          size="sm"
          placeholder="New run, e.g. Cohort One (January 2027)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="New run title"
        />
        <Button size="sm" disabled={!title.trim() || create.isPending} onClick={() => create.mutate()}>
          Create run
        </Button>
      </HStack>

      {isLoading ? (
        <Text color="theme.textMuted">Loading runs…</Text>
      ) : !runs || runs.length === 0 ? (
        <Text color="theme.textMuted">No runs yet. Create one, then add the members who will take it.</Text>
      ) : (
        runs.map((run) => (
          <RunCard key={run.id} run={run} groupSlug={groupSlug} courseSlug={courseSlug} runsKey={runsKey} />
        ))
      )}
    </VStack>
  );
}

function RunCard({ run, groupSlug, courseSlug, runsKey }: {
  run: CourseRunSummary; groupSlug: string; courseSlug: string; runsKey: unknown[];
}) {
  const queryClient = useQueryClient();
  const key = ['earthlab', 'run-enrollments', groupSlug, courseSlug, run.id];
  const [username, setUsername] = useState('');

  const { data: enrollments } = useQuery({
    queryKey: key,
    queryFn: () => fetchRunEnrollments(groupSlug, courseSlug, run.id),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: runsKey });
  };

  const add = useMutation({
    mutationFn: () => enrollMemberInRun(groupSlug, courseSlug, run.id, username.trim()),
    onSuccess: () => { setUsername(''); refresh(); },
    onError: (err) => toaster.create({ title: errorText(err, 'Could not add that member'), type: 'error' }),
  });
  const drop = useMutation({
    mutationFn: (enrollmentId: string) => dropRunEnrollment(groupSlug, courseSlug, run.id, enrollmentId),
    onSuccess: refresh,
    onError: (err) => toaster.create({ title: errorText(err, 'Could not drop that learner'), type: 'error' }),
  });

  const live = (enrollments ?? []).filter((e) => e.status !== 'dropped');

  return (
    <Box className="rnp-run" borderWidth="1px" borderColor="theme.border" borderRadius="12px" bg="theme.surface" p={4}>
      <HStack justify="space-between" mb={3}>
        <Heading as="h3" size="sm">{run.title || 'Untitled run'}</Heading>
        <Badge>{run.status}</Badge>
      </HStack>

      <VStack align="stretch" gap={1} mb={3}>
        {live.length === 0 ? (
          <Text fontSize="sm" color="theme.textMuted">No one enrolled yet.</Text>
        ) : (
          live.map((e) => (
            <HStack key={e.id} justify="space-between" fontSize="sm">
              <Text>
                {e.username}{e.full_name ? ` · ${e.full_name}` : ''}
                <Text as="span" color="theme.textMuted"> · {e.modules_completed}/{e.modules_total} weeks</Text>
              </Text>
              <Button size="xs" variant="ghost" disabled={drop.isPending} onClick={() => drop.mutate(e.id)}>
                Drop
              </Button>
            </HStack>
          ))
        )}
      </VStack>

      <HStack gap={2}>
        <Input
          size="sm"
          placeholder="Member's username (must belong to this group)"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && username.trim()) add.mutate(); }}
          aria-label={`Add a member to ${run.title || 'this run'}`}
        />
        <Button size="sm" disabled={!username.trim() || add.isPending} onClick={() => add.mutate()}>
          Add
        </Button>
      </HStack>
    </Box>
  );
}

export default RunsPanel;
