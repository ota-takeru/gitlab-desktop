import { useMemo, type ReactNode } from 'react'

import { composerBufferKeyOf, createComposerBufferKey } from '../../components/useComposerBuffer'
import type { GitLabSession } from '../../types/gitlab'
import { UnsentRepliesContext } from './unsentReplies'
import { useSavedComments } from './useSavedComments'

/** Lets the threads of an MR show the replies written in them and not sent. */
export function UnsentRepliesProvider({ children, iid, projectId, session, shown }: { children: ReactNode; iid: string; projectId: string; session: GitLabSession | null; /** A tab with threads is on screen. */ shown: boolean }) {
  const { data } = useSavedComments(session, projectId, iid, shown)
  const replies = useMemo(() => ({
    keyOf: (discussionId: string) => createComposerBufferKey(session, projectId, iid, discussionId),
    saved: new Map(session ? (data ?? []).map((draft) => [composerBufferKeyOf(session, draft.key), draft.body]) : []),
  }), [data, iid, projectId, session])
  return <UnsentRepliesContext value={replies}>{children}</UnsentRepliesContext>
}
