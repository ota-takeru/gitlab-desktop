/**
 * The reader's review requests and their own MRs have a chip each. Own MRs narrowed to one of the two roles by a
 * condition, a saved search or an older link keep the title and the approval sections of a queue.
 */
export type PersonalQueue = 'waiting' | 'own' | 'assigned' | 'created'

const queueParams: Record<PersonalQueue, string> = { assigned: 'assignee', created: 'authorId', own: 'involved', waiting: 'reviewer' }
const queueParamKeys = new Set(['approval', 'orderBy', 'page', 'search', 'sort', 'state'])

/**
 * The personal queue a list location shows: exactly one condition on the
 * connected user, plus text, state, order and the approval section shown. Any further condition makes it
 * an MR search, so a queue's tab never applies conditions it does not show.
 */
export function personalQueueFor(params: Record<string, string>, currentUserId: string | undefined): PersonalQueue | null {
  const queue: PersonalQueue | null = params.involved === 'self' ? 'own' : params.assignee === 'self' ? 'assigned' : params.reviewer === 'self' ? 'waiting' : currentUserId && params.authorId === currentUserId ? 'created' : null
  if (!queue) return null
  const own = queueParams[queue]
  return Object.entries(params).every(([key, value]) => key === own || queueParamKeys.has(key) || value === '') ? queue : null
}
