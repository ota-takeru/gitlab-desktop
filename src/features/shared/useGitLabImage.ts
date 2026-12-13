import { useQuery } from '@tanstack/react-query'

import { getGitLabImage } from '../../lib/gitlab'

/** How long an image no one shows stays in memory: images are large, so only one scrolled past just now is kept. */
const IMAGE_RETENTION_MS = 2 * 60_000

/** An image in a comment as a `data:` URL; `ready` once it is read or has failed (null). */
export function useGitLabImage(sessionId: string | undefined, url: string | undefined): { data: string | null; ready: boolean } {
  const image = useQuery({
    enabled: Boolean(sessionId && url),
    gcTime: IMAGE_RETENTION_MS,
    // A failure is kept only while shown: the image is asked for again when it is shown again.
    queryFn: () => getGitLabImage(sessionId!, url!),
    queryKey: ['gitlab', sessionId ?? '', 'image', url ?? ''],
    staleTime: Infinity,
  })
  return { data: image.data ?? null, ready: !sessionId || !url || !image.isPending }
}
