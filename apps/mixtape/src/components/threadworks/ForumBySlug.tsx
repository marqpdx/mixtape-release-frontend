// src/components/threadworks/ForumBySlug.tsx
//
// A Forum opened by its slug alone, with no group in the URL. Used by the
// standalone /threadworks/[slug] page and by the Cohort page's Forum tab.
// It passes no groupSlug on purpose: that sends every call to the site-wide
// /api/threadworks/<slug>/... endpoints, where a Cohort Forum is checked
// against the Cohort's enrolment (threadworks/sponsor_access.py).

'use client'

import { Box, Spinner, Text } from '@chakra-ui/react'
import { useForum } from '@hooks/threadworks/useThreadworks'
import ForumFeed from './ForumFeed'

interface ForumBySlugProps {
  forumSlug: string
}

export default function ForumBySlug({ forumSlug }: ForumBySlugProps) {
  const { forum, isLoading, error } = useForum(forumSlug)

  if (isLoading) {
    return (
      <Box className="fbs-loading" textAlign="center" py={10} role="status" aria-label="Loading Forum">
        <Spinner size="lg" />
      </Box>
    )
  }
  if (error || !forum) {
    return (
      <Text className="fbs-error" role="alert" color="status.danger.fg">
        This Forum is not available to you.
      </Text>
    )
  }
  return (
    <Box className="fbs-root">
      <ForumFeed forum={forum} />
    </Box>
  )
}
