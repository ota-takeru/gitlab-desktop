import { createContext } from 'react'

import type { Diff } from '../../types/gitlab'

/** What DiscussionCodeProvider has read of the MR's current diff. */
export interface DiscussionCodeState {
  find: (path: string) => Diff | undefined
  /** The head the diff pages are of; a comment on another head shows the file as it was. */
  headSha: string | undefined
  projectId: string
  /** True until every commented file is found or no further page can help. */
  searching: boolean
  /** Searching a page that comes from the saved data, not yet from the network. */
  readingSaved: boolean
  sessionId: string
}

/** Set by DiscussionCodeProvider; null without a session. */
export const DiscussionCodeContext = createContext<DiscussionCodeState | null>(null)
