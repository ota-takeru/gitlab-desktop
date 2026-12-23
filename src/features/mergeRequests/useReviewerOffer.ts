import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef } from 'react'

import { useNotify, type NotifyOptions } from '../../components/feedbackContext'
import { useT } from '../../i18n/useT'
import { findMentionRanges } from '../../lib/mentionRanges'
import type { GitLabUser, MergeRequest } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { findMentionedUser } from './useMentionStatuses'

/** MRs whose offer the user closed; it does not come back for them until the app restarts. */
const declined = new Set<string>()

/** For tests, which share one module between cases. */
export function clearDeclinedReviewerOffers() { declined.clear() }

/**
 * After comments are posted on the user's own MR without reviewers, offers to set the people they mention as
 * reviewers, in a notice that stays until it is answered, reviewers are set or the MR leaves the screen.
 */
export function useReviewerOffer({ mergeRequest, onChoose, onSet, participants }: {
  mergeRequest: MergeRequest
  /** Opens the reviewer editor with these people chosen. */
  onChoose: (users: GitLabUser[]) => void
  onSet: (user: GitLabUser) => void
  /** People of the MR, known without asking GitLab. */
  participants: GitLabUser[]
}) {
  const t = useT()
  const notify = useNotify()
  const queryClient = useQueryClient()
  const { session } = useConnection()
  const userId = session?.user.id
  const key = JSON.stringify([session?.id, mergeRequest.projectId, mergeRequest.iid])
  // On someone else's MR a mention is usually a question, and its reviewers are for its author to choose.
  const ownsReview = mergeRequest.author.id === userId || Boolean(mergeRequest.assignees?.some((user) => user.id === userId))
  const wanted = Boolean(session) && mergeRequest.state === 'opened' && !mergeRequest.reviewers?.length && ownsReview

  // The notice outlives the render that showed it, so its button and the wait for GitLab read what holds then.
  const latest = useRef({ onChoose, onSet, wanted })
  useLayoutEffect(() => { latest.current = { onChoose, onSet, wanted } })
  const onScreen = useRef(false)
  const closeNotice = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (wanted) return
    closeNotice.current?.()
    closeNotice.current = null
  }, [wanted])
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
      closeNotice.current?.()
      closeNotice.current = null
    }
  }, [])

  /** `message` says what was posted and that reviewers are missing; `otherwise` is the notice when nothing is offered. */
  return async (bodies: string[], message: string, otherwise?: NotifyOptions) => {
    const skip = () => { if (otherwise) notify(otherwise) }
    const names = new Map(bodies.flatMap(findMentionRanges).map(({ username }) => [username.toLowerCase(), username]))
    if (!session || !latest.current.wanted || declined.has(key) || !names.size) { skip(); return }
    const found = await Promise.all([...names].map(async ([name, username]) =>
      participants.find((user) => user.username.toLowerCase() === name) ?? await findMentionedUser(queryClient, session.id, username).catch(() => null)))
    const users = found.filter((user) => user !== null && user.id !== userId && user.id !== mergeRequest.author.id) as GitLabUser[]
    if (!users.length || !onScreen.current || !latest.current.wanted || declined.has(key)) { skip(); return }
    closeNotice.current = notify({
      actionLabel: users.length === 1 ? t('mergeRequest.reviewerOffer.set', { name: `@${users[0].username}` }) : t('mergeRequest.reviewerOffer.choose', { count: users.length }),
      message,
      onAction: () => { if (users.length === 1) latest.current.onSet(users[0]); else latest.current.onChoose(users) },
      onDismiss: () => { declined.add(key) },
      persistent: true,
      severity: 'info',
    })
  }
}
