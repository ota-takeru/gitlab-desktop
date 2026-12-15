import { useQueries } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import { cancelGitLabRequest, createRequestId, queryGitLab } from '../../lib/gitlab'
import type { MentionRange, MentionStatus, MentionStatuses } from '../../lib/mentionRanges'
import type { GitLabUser } from '../../types/gitlab'
import { useDebouncedValue } from '../shared/useDebouncedValue'

/** How long an answer is kept once no text being written names the user. */
const LOOKUP_RETENTION_MS = 60 * 60_000

// All open composers share the two background slots. A removed name leaves the queue immediately.
const waiting = new Set<() => void>()
let active = 0

async function lookup(sessionId: string, username: string, signal: AbortSignal): Promise<MentionStatus> {
  signal.throwIfAborted()
  if (active < 2) active++
  else await new Promise<void>((resolve, reject) => {
    const start = () => {
      signal.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      waiting.delete(start)
      reject(signal.reason)
    }
    waiting.add(start)
    signal.addEventListener('abort', abort, { once: true })
  })

  try {
    signal.throwIfAborted()
    const requestId = createRequestId('mention')
    const cancel = () => { void cancelGitLabRequest(sessionId, requestId) }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      const answer = await queryGitLab({ background: true, mode: 'network', query: { kind: 'user', username }, requestId, sessionId })
      return answer?.data ? 'resolved' : 'unresolved'
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  } finally {
    const next = waiting.values().next().value
    if (next) {
      waiting.delete(next)
      next()
    } else active--
  }
}

/**
 * Whether each `@username` names a GitLab user. Known people count at once; others
 * are looked up once per session after typing pauses, and have no status until GitLab answers.
 */
export function useMentionStatuses(sessionId: string | null, ranges: MentionRange[], known: GitLabUser[]): MentionStatuses | undefined {
  const current = useMemo(() => usernames(ranges), [ranges])
  const asked = useDebouncedValue(current)
  const knownNames = useMemo(() => new Set(known.map((user) => user.username.toLowerCase())), [known])

  // Names being typed show an answer already held at once; they are asked for once typing pauses.
  const names = useMemo(() => [...current].filter(([name]) => !knownNames.has(name)), [current, knownNames])
  const answersByName = useCallback((results: Array<{ data: MentionStatus | undefined }>) => Object.fromEntries(results.flatMap((result, index) => result.data ? [[names[index][0], result.data]] : [])) as Record<string, MentionStatus>, [names])
  const looked = useQueries({
    combine: answersByName,
    queries: names.map(([name, username]) => ({
      enabled: Boolean(sessionId) && asked.has(name),
      gcTime: LOOKUP_RETENTION_MS,
      // An unanswered lookup is unknown, rather than shown as a mistake, and is asked again when written again.
      queryFn: ({ signal }) => lookup(sessionId!, username, signal),
      queryKey: ['gitlab', sessionId ?? '', 'mention', name],
      retry: false,
      staleTime: Infinity,
    })),
  })

  return useMemo(() => {
    if (!sessionId) return undefined
    const statuses = new Map<string, MentionStatus>()
    for (const name of current.keys()) {
      const status = knownNames.has(name) ? 'resolved' : looked[name]
      if (status) statuses.set(name, status)
    }
    return statuses
  }, [current, knownNames, looked, sessionId])
}

/** The mentioned usernames by their lower-case form, each as first written. */
function usernames(ranges: MentionRange[]): Map<string, string> {
  const found = new Map<string, string>()
  for (const { username } of ranges) if (!found.has(username.toLowerCase())) found.set(username.toLowerCase(), username)
  return found
}

