import { useQuery } from '@tanstack/react-query'

import { getGitLabAvatar } from '../../lib/gitlab'

/**
 * How long an avatar no one shows stays in memory. Rust refuses anything that is not an image
 * hosted by the instance, and the avatars go with the session's other reads.
 */
const AVATAR_RETENTION_MS = 30 * 60_000

/** Resolves a GitLab avatar to a `data:` URL; null while loading or when unavailable. */
export function useGitLabAvatar(sessionId: string | null | undefined, url: string | null | undefined): string | null {
  const avatar = useQuery({
    enabled: Boolean(sessionId && url),
    gcTime: AVATAR_RETENTION_MS,
    // A failure is kept only while shown: the avatar is asked for again when it is shown again.
    queryFn: () => getGitLabAvatar(sessionId!, url!),
    queryKey: ['gitlab', sessionId ?? '', 'avatar', url ?? ''],
    staleTime: Infinity,
  })
  return avatar.data ?? null
}
