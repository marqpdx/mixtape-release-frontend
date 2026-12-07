// apps/mixtape/src/app/(authenticated)/threadworks/[slug]/page.tsx
//
// Any Forum the member may see, opened by slug. Access is the API's call:
// a Forum the member cannot see is a 404 there, shown here as "not available".

'use client'

import { useParams } from 'next/navigation'
import { Heading, VStack } from '@chakra-ui/react'
import ForumBySlug from '@components/threadworks/ForumBySlug'

export default function ForumPage() {
  const params = useParams()
  const slug = params.slug as string

  return (
    <VStack className="fpg-root" align="stretch" gap={4} p={{ base: 4, md: 6 }} maxW="960px" mx="auto">
      <Heading as="h1" size="md" srOnly>Forum</Heading>
      <ForumBySlug forumSlug={slug} />
    </VStack>
  )
}
