import { useMemo } from 'react'
import { useStableCallback } from '../shared/useStableCallback'
import type { Discussion } from '../../types/gitlab'
import type { ThreadActions } from './DiffThreads'
import type { OlderDiscussions } from './DiscussionList'
import type { SuggestionActions } from './SuggestionBlock'

/*
 * MergeRequestDetail makes these objects anew in each render, below the return for a missing MR where it cannot call a
 * hook. A tab calls these to give its memoized list or diff the same object until what is in it changes, so that it does
 * not render again, with all its threads or rows, each time the detail renders.
 */

export function useHeldSuggestionActions(actions: SuggestionActions | undefined): SuggestionActions | undefined {
  const onApply = useStableCallback((suggestionIds: string[], commitMessage?: string) => actions?.onApply(suggestionIds, commitMessage) ?? Promise.resolve(false))
  const openInGitLab = useStableCallback(() => actions?.onOpenInGitLab?.())
  const { currentUserId, disabled, headSha } = actions ?? {}
  const given = Boolean(actions)
  const canOpenInGitLab = Boolean(actions?.onOpenInGitLab)
  return useMemo(() => given && currentUserId !== undefined
    ? { currentUserId, disabled: disabled ?? true, headSha, onApply, ...(canOpenInGitLab ? { onOpenInGitLab: openInGitLab } : {}) }
    : undefined, [canOpenInGitLab, currentUserId, disabled, given, headSha, onApply, openInGitLab])
}

export function useHeldOlder(older: OlderDiscussions | undefined): OlderDiscussions | undefined {
  const onLoad = useStableCallback(() => older?.onLoad())
  const onRetry = useStableCallback(() => older?.onRetry())
  const { error, hasOlder, limitReached, loading, reading } = older ?? {}
  const given = Boolean(older)
  return useMemo(() => given ? { error: error ?? null, hasOlder: hasOlder ?? false, limitReached: limitReached ?? false, loading: loading ?? false, reading, onLoad, onRetry } : undefined, [error, given, hasOlder, limitReached, loading, onLoad, onRetry, reading])
}

export function useHeldThreadActions(actions: ThreadActions | undefined): ThreadActions | undefined {
  const onResolve = useStableCallback((discussion: Discussion, resolved: boolean) => actions?.onResolve(discussion, resolved))
  const { disabled, onReply, renderReactions, replyComposer, replyDiscussionId } = actions ?? {}
  return useMemo(() => onReply ? { disabled: disabled ?? true, onReply, onResolve, renderReactions, replyComposer, replyDiscussionId: replyDiscussionId ?? null } : undefined, [disabled, onReply, onResolve, renderReactions, replyComposer, replyDiscussionId])
}
