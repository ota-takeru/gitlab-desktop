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
 * The text an input of the MR keeps and has not sent, or '' when there is none. Read it in a small component of its
 * own: while the text is being written, it changes with every key.
 */
export function useUnsentText(key: string | null): string {
  const replies = use(UnsentRepliesContext)
  const kept = useSyncExternalStore(subscribeComposerStore, useCallback(() => key === null ? '' : composerBufferText(key), [key]))
  return (kept ?? (key === null ? '' : replies?.saved.get(key)) ?? '').trim()
}

/** The reply written in a thread and not sent, or ''. */
export function useUnsentReply(discussionId: string): string {
  return useUnsentText(use(UnsentRepliesContext)?.keyOf(discussionId) ?? null)
}
