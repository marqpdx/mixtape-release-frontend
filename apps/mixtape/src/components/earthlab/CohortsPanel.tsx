// apps/mixtape/src/components/earthlab/CohortsPanel.tsx
//
// Steward's view of a course's cohorts: create a cohort, and add or drop
// the members enrolled in it. The learner's side is participant/.

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Badge, Box, Button, Heading, HStack, Input, Text, VStack } from '@chakra-ui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCohortForum, createCohort, dropCohortEnrollment, removeCohortForum, enrollMemberInCohort, fetchCohorts, fetchCohortEnrollments,
  updateCohort,
} from '@mixtape/api/clients/earthlab/earthlabApi';
import type { CohortSummary, EnrollmentEligibility } from '@mixtape/api/clients/earthlab/earthlabApi';
import { toaster } from '@/components/ui/toaster';

interface Props {
  groupSlug: string;
  courseSlug: string;
  courseStatus: string;
  courseEligibility: EnrollmentEligibility;
  cohortsMayOverride: boolean;
}

const ELIGIBILITY_LABEL: Record<EnrollmentEligibility, string> = {
  group_members: 'Group members only',
  any_member: 'Any Crossroads member',
};

function errorText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { error?: string; detail?: string } } };
  return e.response?.data?.error || e.response?.data?.detail || fallback;
}

export function CohortsPanel({ groupSlug, courseSlug, courseStatus, courseEligibility, cohortsMayOverride }: Props) {
  const queryClient = useQueryClient();
  const cohortsKey = ['earthlab', 'cohorts', groupSlug, courseSlug];
  const [title, setTitle] = useState('');
  const [withForum, setWithForum] = useState(false);

  const { data: cohorts, isLoading } = useQuery({
    queryKey: cohortsKey,
    queryFn: () => fetchCohorts(groupSlug, courseSlug),
  });

  const create = useMutation({
    mutationFn: () => createCohort(groupSlug, courseSlug, { title: title.trim(), status: 'active', with_forum: withForum }),
    onSuccess: () => {
      setTitle('');
      setWithForum(false);
      queryClient.invalidateQueries({ queryKey: cohortsKey });
    },
    onError: (err) => toaster.create({ title: errorText(err, 'Could not create the cohort'), type: 'error' }),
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
          placeholder="New cohort, e.g. Cohort One (January 2027)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="New cohort title"
        />
        <Button size="sm" disabled={!title.trim() || create.isPending} onClick={() => create.mutate()}>
          Create cohort
        </Button>
      </HStack>
      <label className="rnp-new-forum" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
        <input type="checkbox" checked={withForum} onChange={(e) => setWithForum(e.target.checked)} />
        <span>Give this cohort a private Forum (only its members and the steward can see it)</span>
      </label>

      {isLoading ? (
        <Text color="theme.textMuted">Loading cohorts…</Text>
      ) : !cohorts || cohorts.length === 0 ? (
        <Text color="theme.textMuted">No cohorts yet. Create one, then add the members who will take it.</Text>
      ) : (
        cohorts.map((cohort) => (
          <CohortCard key={cohort.id} cohort={cohort} groupSlug={groupSlug} courseSlug={courseSlug} cohortsKey={cohortsKey}
            courseEligibility={courseEligibility} cohortsMayOverride={cohortsMayOverride} />
        ))
      )}
    </VStack>
  );
}

function CohortCard({ cohort, groupSlug, courseSlug, cohortsKey, courseEligibility, cohortsMayOverride }: {
  cohort: CohortSummary; groupSlug: string; courseSlug: string; cohortsKey: unknown[];
  courseEligibility: EnrollmentEligibility; cohortsMayOverride: boolean;
}) {
  const queryClient = useQueryClient();
  const key = ['earthlab', 'cohort-enrollments', groupSlug, courseSlug, cohort.id];
  const [username, setUsername] = useState('');

  const { data: enrollments } = useQuery({
    queryKey: key,
    queryFn: () => fetchCohortEnrollments(groupSlug, courseSlug, cohort.id),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: cohortsKey });
  };

  const add = useMutation({
    mutationFn: () => enrollMemberInCohort(groupSlug, courseSlug, cohort.id, username.trim()),
    onSuccess: () => { setUsername(''); refresh(); },
    onError: (err) => toaster.create({ title: errorText(err, 'Could not add that member'), type: 'error' }),
  });
  const drop = useMutation({
    mutationFn: (enrollmentId: string) => dropCohortEnrollment(groupSlug, courseSlug, cohort.id, enrollmentId),
    onSuccess: refresh,
    onError: (err) => toaster.create({ title: errorText(err, 'Could not drop that learner'), type: 'error' }),
  });

  const forumOn = useMutation({
    mutationFn: () => addCohortForum(groupSlug, courseSlug, cohort.id),
    onSuccess: refresh,
    onError: (err) => toaster.create({ title: errorText(err, 'Could not add the Forum'), type: 'error' }),
  });
  const forumOff = useMutation({
    mutationFn: () => removeCohortForum(groupSlug, courseSlug, cohort.id),
    onSuccess: refresh,
    onError: (err) => toaster.create({ title: errorText(err, 'Could not remove the Forum'), type: 'error' }),
  });

  const eligibility = useMutation({
    mutationFn: (value: EnrollmentEligibility | null) =>
      updateCohort(groupSlug, courseSlug, cohort.id, { enrollment_eligibility: value }),
    onSuccess: refresh,
    onError: (err) => toaster.create({ title: errorText(err, 'Could not change who may enrol'), type: 'error' }),
  });

  const live = (enrollments ?? []).filter((e) => e.status !== 'dropped');
  const effective = cohort.effective_enrollment_eligibility;

  return (
    <Box className="rnp-cohort" borderWidth="1px" borderColor="theme.border" borderRadius="12px" bg="theme.surface" p={4}>
      <HStack justify="space-between" mb={3}>
        <Heading as="h3" size="sm">{cohort.title || 'Untitled cohort'}</Heading>
        <Badge>{cohort.status}</Badge>
      </HStack>

      <HStack className="rnp-forum" gap={2} mb={3} fontSize="sm">
        {cohort.forum_slug ? (
          <>
            <Link href={`/threadworks/${cohort.forum_slug}`}>Cohort Forum</Link>
            <Button size="xs" variant="ghost" disabled={forumOff.isPending} onClick={() => forumOff.mutate()}>
              Remove Forum
            </Button>
          </>
        ) : (
          <Button size="xs" variant="outline" disabled={forumOn.isPending} onClick={() => forumOn.mutate()}>
            Add a Forum
          </Button>
        )}
      </HStack>

      <HStack className="rnp-eligibility" gap={2} mb={3} fontSize="sm">
        <Text as="span" color="theme.textMuted">Who may enrol:</Text>
        {cohortsMayOverride ? (
          <select
            aria-label={`Who may enrol in ${cohort.title || 'this cohort'}`}
            value={cohort.enrollment_eligibility ?? ''}
            disabled={eligibility.isPending}
            onChange={(e) => eligibility.mutate((e.target.value || null) as EnrollmentEligibility | null)}
          >
            <option value="">Same as the course ({ELIGIBILITY_LABEL[courseEligibility]})</option>
            <option value="group_members">{ELIGIBILITY_LABEL.group_members}</option>
            <option value="any_member">{ELIGIBILITY_LABEL.any_member}</option>
          </select>
        ) : (
          <Text as="span">{ELIGIBILITY_LABEL[effective]}</Text>
        )}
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
          placeholder={effective === 'group_members' ? "Member's username (must belong to this group)" : "Member's username"}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && username.trim()) add.mutate(); }}
          aria-label={`Add a member to ${cohort.title || 'this cohort'}`}
        />
        <Button size="sm" disabled={!username.trim() || add.isPending} onClick={() => add.mutate()}>
          Add
        </Button>
      </HStack>
    </Box>
  );
}

export default CohortsPanel;
