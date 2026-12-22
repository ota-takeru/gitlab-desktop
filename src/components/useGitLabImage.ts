import { useQuery } from '@tanstack/react-query'

import { getGitLabImage } from '../lib/gitlab'
import { getLocalImage } from '../lib/localRepository'
import type { LocalImage } from '../lib/markdownLinks'

/** How long an image no one shows stays in memory: images are large, so only one scrolled past just now is kept. */
const IMAGE_RETENTION_MS = 2 * 60_000
/** A server that is busy for a moment is asked again this many times before the image is said to have failed. */
const IMAGE_RETRIES = 2

/** The cache key of the images read from a project's linked clone. */
export const localImagesKey = (sessionId: string, projectId: string) => ['localImage', sessionId, projectId] as const

export interface LoadedImage {
  data: string | null
  /** Once it is read, or has failed or cannot be shown (`data` is null). */
  ready: boolean
  /** Why the read failed; null for an image that was read and cannot be shown. */
  error: Error | null
}

/** An image as a `data:` URL, read from GitLab by its address or from the linked clone. */
export function useGitLabImage(sessionId: string | undefined, source: string | LocalImage | undefined): LoadedImage {
  const local = typeof source === 'object' ? source : null
  const image = useQuery<string | null, Error>({
    enabled: Boolean(sessionId && source),
    gcTime: IMAGE_RETENTION_MS,
    // A failure is kept only while shown: the image is asked for again when it is shown again.
    queryFn: () => local ? getLocalImage(sessionId!, local) : getGitLabImage(sessionId!, source as string),
    queryKey: local
      ? [...localImagesKey(sessionId ?? '', local.projectId), local.sourceBranch ?? '', local.revision ?? '', local.path]
      : ['gitlab', sessionId ?? '', 'image', source ?? ''],
    retry: local ? false : IMAGE_RETRIES,
    // The working tree changes outside the app, so its image is read again each time it is shown.
    staleTime: local && !local.revision ? 0 : Infinity,
  })
  return { data: image.data ?? null, error: image.data ? null : image.error, ready: !sessionId || !source || !image.isPending }
}
