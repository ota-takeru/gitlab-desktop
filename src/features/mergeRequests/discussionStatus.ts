import type { Discussion } from '../../types/gitlab'
import type { OlderDiscussions } from './DiscussionList'

/** A thread with resolvable comments that are not all resolved; the discussion tab counts these. */
export function isUnresolvedDiscussion(discussion: Discussion): boolean {
  const resolvable = discussion.notes.filter((note) => note.resolvable && !note.system)
  return resolvable.length > 0 && !resolvable.every((note) => note.resolved)
}

/** Whether discussions exist that are not among the loaded ones, so what is counted from those is a minimum. */
export function isMissingOlder(older: Pick<OlderDiscussions, 'error' | 'hasOlder' | 'limitReached' | 'loading'>): boolean {
  return older.hasOlder || older.limitReached || older.loading || older.error !== null
}
