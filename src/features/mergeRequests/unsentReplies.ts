import { createContext, use, useCallback, useSyncExternalStore } from 'react'

import { composerBufferText, subscribeComposerStore } from '../../components/useComposerBuffer'

/** Where the replies of an MR's threads are kept until they are sent. */
export interface UnsentReplies {
  /** The key of the reply input of a thread. */
  keyOf: (discussionId: string) => string
  /** The text the device keeps, by input key, for the replies not opened since the app started. */
  saved: ReadonlyMap<string, string>
}

export const UnsentRepliesContext = createContext<UnsentReplies | null>(null)

/**
 * The reply written in a thread and not sent, or '' when there is none. Read it in a small component of its own:
 * while the reply is being written, it changes with every key.
 */
export function useUnsentReply(discussionId: string): string {
  const replies = use(UnsentRepliesContext)
  const key = replies?.keyOf(discussionId) ?? null
  const kept = useSyncExternalStore(subscribeComposerStore, useCallback(() => key === null ? '' : composerBufferText(key), [key]))
  return (kept ?? (key === null ? '' : replies?.saved.get(key)) ?? '').trim()
}
