import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { getComposerStoreGeneration, subscribeComposerStore } from '../../components/useComposerBuffer'
import { listLocalDrafts, type KeyedLocalDraft } from '../../lib/localDrafts'
import { isTauri } from '../../lib/runtime'
import type { GitLabSession } from '../../types/gitlab'

const NO_DRAFTS: KeyedLocalDraft[] = []

/**
 * The unsent text the device keeps for an MR, read once for each MR opened. What the inputs of this run hold or
 * emptied since then goes before it.
 */
export function useSavedComments(session: GitLabSession | null, projectId: string, iid: string, shown: boolean) {
  const generation = useSyncExternalStore(subscribeComposerStore, getComposerStoreGeneration)
  return useQuery({
    enabled: Boolean(shown && session) && isTauri(),
    // Private text stays in the cache only while an MR shows it.
    gcTime: 0,
    // An MR without saved text shows this before and after the read, and `select` keeps an equal answer the same
    // object, so the read does not render the review again.
    placeholderData: NO_DRAFTS,
    queryFn: () => listLocalDrafts(session!.id, projectId, iid),
    queryKey: ['localDrafts', session?.id, projectId, iid, generation],
    select: (drafts) => drafts,
    staleTime: Infinity,
  })
}
