// apps/mixtape/src/components/earthlab/participant/CohortView.tsx
//
// What a learner sees of a course: the header, the weeks as cards, the Cohort Forum tab. Purely
// presentational: it takes the payload and the actions as props, so two hosts share it and cannot
// drift apart. CohortPage fetches a real enrolment's payload and writes progress; the Course Blank
// Page's preview pane passes a steward's preview payload and no actions (mode "preview": nothing is
// written, no forum, lessons not opened). puddlejump zz/plan-course-edit-preview-surface-2026-12-08.md, 3.3.

'use client';

import { useState } from 'react';
import { Box, Button, Heading, HStack, Text, VStack } from '@chakra-ui/react';
import type { CohortLearn, CoursePreviewLearn, LearnerModule, PacketItem, ProgressStatus } from '@mixtape/api/clients/earthlab/earthlabApi';
import { monoLabelProps } from './MyCoursesWorkArea';
import ForumBySlug from '@components/threadworks/ForumBySlug';

interface Props {
  data: CohortLearn | CoursePreviewLearn;
  mode: 'learner' | 'preview';
  /** Learner mode: open a lesson. */
  onOpenLesson?: (slug: string) => void;
  /** Learner mode: set a week's progress. */
  onSetProgress?: (moduleId: string, status: ProgressStatus) => void;
  /** Learner mode: open a Packet document or download a Packet file. */
  onOpenPacketItem?: (item: PacketItem) => void;
  busyModuleId?: string | null;
}

/** Renders as a fragment: the host supplies the VStack (gap 6) it sits in. */
export function CohortView({ data, mode, onOpenLesson, onSetProgress, onOpenPacketItem, busyModuleId }: Props) {
  const [tab, setTab] = useState<'weeks' | 'forum'>('weeks');
  const preview = mode === 'preview';
  const forumSlug = preview ? null : data.cohort.forum_slug;

  const pct = data.modules_total ? Math.round((data.modules_completed / data.modules_total) * 100) : 0;
  const nextIndex = data.modules.findIndex((m) => m.id === data.next_module_id);
  const next = nextIndex >= 0 ? data.modules[nextIndex] : undefined;

  return (
    <>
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

      {forumSlug && (
        <HStack className="crp-tabs" role="tablist" aria-label="Cohort sections" gap={2}>
          <Button role="tab" aria-selected={tab === 'weeks'} size="sm" variant={tab === 'weeks' ? 'solid' : 'ghost'}
            onClick={() => setTab('weeks')}>Weeks</Button>
          <Button role="tab" aria-selected={tab === 'forum'} size="sm" variant={tab === 'forum' ? 'solid' : 'ghost'}
            onClick={() => setTab('forum')}>Cohort Forum</Button>
        </HStack>
      )}

      {tab === 'forum' && forumSlug ? (
        <Box className="crp-forum" role="tabpanel"><ForumBySlug forumSlug={forumSlug} /></Box>
      ) : data.modules.length === 0 ? (
        <Text color="theme.textMuted">The weeks for this course have not been set up yet.</Text>
      ) : (
        <VStack className="crp-weeks" as="ol" listStyleType="none" m={0} p={0} align="stretch" gap={4}>
          {data.modules.map((m, i) => (
            <WeekCard
              key={m.id}
              module={m}
              number={i + 1}
              onOpenLesson={preview ? undefined : onOpenLesson}
              isNext={m.id === data.next_module_id}
              busy={busyModuleId === m.id}
              onSet={preview || !onSetProgress ? undefined : (status) => onSetProgress(m.id, status)}
            />
          ))}
        </VStack>
      )}

      {data.packet.length > 0 && tab === 'weeks' && (
        <PacketSection items={data.packet} onOpen={preview ? undefined : onOpenPacketItem} />
      )}
    </>
  );
}

/** The Course Packet: the instructor's handouts and syllabus, always current, read-only. */
function PacketSection({ items, onOpen }: { items: PacketItem[]; onOpen?: (item: PacketItem) => void }) {
  return (
    <Box className="crp-packet" as="section" aria-labelledby="crp-packet-title">
      <Text id="crp-packet-title" {...monoLabelProps} mb={2}>Packet · handouts and syllabus</Text>
      <VStack as="ul" listStyleType="none" m={0} p={0} align="stretch" gap={0}>
        {items.map((item) => (
          item.kind === 'folder' ? (
            <Text as="li" key={item.id} fontFamily="heading" fontSize="1.1rem" mt={3} mb={1}>{item.title}</Text>
          ) : (
            <Box as="li" key={item.id} pl={item.parent_id ? 4 : 0}>
              <Button
                variant="ghost" size="sm" w="100%" justifyContent="flex-start" h="auto" py={2}
                disabled={!onOpen} onClick={() => onOpen?.(item)}
              >
                <Text as="span" fontFamily="mono" fontSize="0.75rem" color="theme.accent" mr={2}>
                  {item.kind === 'file' ? 'file' : 'doc'}
                </Text>
                <Text as="span" textAlign="left" flex="1">{item.title}</Text>
              </Button>
            </Box>
          )
        ))}
      </VStack>
    </Box>
  );
}

function WeekCard({ module: m, number, isNext, busy, onSet, onOpenLesson }: {
  module: LearnerModule; number: number; isNext: boolean; busy: boolean;
  /** Absent in preview: nothing is written. */
  onSet?: (s: ProgressStatus) => void; onOpenLesson?: (slug: string) => void;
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
                    variant="ghost" size="sm" w="100%" disabled={!onOpenLesson} justifyContent="flex-start" h="auto" py={2}
                    onClick={() => onOpenLesson?.(l.slug)}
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
        {onSet && (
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
        )}
      </VStack>
    </Box>
  );
}

export default CohortView;
