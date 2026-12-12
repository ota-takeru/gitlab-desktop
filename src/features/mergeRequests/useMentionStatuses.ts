import { useQueries } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { queryGitLab } from '../../lib/gitlab'
import { findMentionRanges, type MentionStatus, type MentionStatuses } from '../../lib/mentionRanges'
import type { GitLabUser } from '../../types/gitlab'

/** How long an answer is kept once no text being written names the user. */
const LOOKUP_RETENTION_MS = 60 * 60_000

/**
 * Whether each `@username` in `text` names a GitLab user. Known people count at once; others
 * are looked up once per session after typing pauses, and have no status until GitLab answers.
 */
export function useMentionStatuses(sessionId: string | null, text: string, known: GitLabUser[]): MentionStatuses | undefined {
  const [debouncedText, setDebouncedText] = useState(text)
  const knownNames = useMemo(() => new Set(known.map((user) => user.username.toLowerCase())), [known])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebouncedText(text), LOOKUP_DELAY_MS)
    return () => globalThis.clearTimeout(timer)
  }, [text])

  // Names being typed show an answer already held at once; they are asked for once typing pauses.
  const asked = useMemo(() => usernames(debouncedText), [debouncedText])
  const names = useMemo(() => [...new Map([...asked, ...usernames(text)])].filter(([name]) => !knownNames.has(name)), [asked, knownNames, text])
  const answersByName = useCallback((results: Array<{ data: MentionStatus | undefined }>) => Object.fromEntries(results.flatMap((result, index) => result.data ? [[names[index][0], result.data]] : [])) as Record<string, MentionStatus>, [names])
  const looked = useQueries({
    combine: answersByName,
    queries: names.map(([name, username]) => ({
      enabled: Boolean(sessionId) && asked.has(name),
      gcTime: LOOKUP_RETENTION_MS,
      // An unanswered lookup is unknown, rather than shown as a mistake, and is asked again when written again.
      queryFn: async (): Promise<MentionStatus> => (await queryGitLab({ mode: 'network', query: { kind: 'user', username }, sessionId: sessionId! }))?.data ? 'resolved' : 'unresolved',
      queryKey: ['gitlab', sessionId ?? '', 'mention', name],
      retry: false,
      staleTime: Infinity,
    })),
  })

  return useMemo(() => {
    if (!sessionId) return undefined
    const statuses = new Map<string, MentionStatus>()
    for (const { username } of findMentionRanges(text)) {
      const name = username.toLowerCase()
      const status = knownNames.has(name) ? 'resolved' : looked[name]
      if (status) statuses.set(name, status)
    }
    return statuses
  }, [knownNames, looked, sessionId, text])
}

/** The mentioned usernames by their lower-case form, each as first written. */
function usernames(text: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const { username } of findMentionRanges(text)) if (!found.has(username.toLowerCase())) found.set(username.toLowerCase(), username)
  return found
}

const LOOKUP_DELAY_MS = 350
