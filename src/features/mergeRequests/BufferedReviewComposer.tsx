import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { useCallback, useMemo, useState } from 'react'
import { useNotify } from '../../components/feedbackContext'
import { useT } from '../../i18n/useT'
import { findMentionRanges } from '../../lib/mentionRanges'
import type { GitLabUser, Position } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { ReviewComposer } from './ReviewComposer'
import { appendComposerBuffer, removeSentText, restoreComposerBuffer, useComposerBuffer, flushComposerBuffers } from '../../components/useComposerBuffer'
import { Row } from '../../ui/Row'
import { useAction } from '../../components/useAction'
import styles from './MergeRequestDetail.module.css'
import { StatusText } from '../../ui/Text'

export function BufferedReviewComposer({ bufferKey, onAddReviewers, onSetReviewers, ...props }: Omit<React.ComponentProps<typeof ReviewComposer>, 'onChange' | 'value'> & {
  bufferKey: string
  /** Set while the MR has no reviewers: mentioned participants can then be set as reviewers at once. */
  onAddReviewers?: (users: GitLabUser[]) => void
  /** Set while the MR has no reviewers: a mention then suggests adding them. */
  onSetReviewers?: () => void
}) {
  const t = useT()
  const { session } = useConnection()
  const sessionId = session?.id ?? null
  const { body, change, discard, error, persistenceStatus, editorSession } = useComposerBuffer(bufferKey, sessionId)
  const notify = useNotify()
  const discardInput = () => {
    // The text is offered back, so one click never loses it.
    const previous = discard()
    if (previous) notify({ actionLabel: t('mergeRequest.composer.undo'), message: t('mergeRequest.composer.discarded'), onAction: () => { restoreComposerBuffer(bufferKey, previous, sessionId) } })
  }
  const [flushError, setFlushError] = useState<string | null>(null)
  const { busy: submitting, run: runSubmitting } = useAction()
  const persistenceLabel = persistenceStatus === 'hydrating' || persistenceStatus === 'saving'
    ? t('mergeRequest.common.saving')
    : persistenceStatus === 'saved' && body
      ? t('mergeRequest.composer.savedLocally')
      : null
  const flushBeforeSubmit = async (submit: () => Promise<boolean>): Promise<boolean> => {
    setFlushError(null)
    return await runSubmitting(async () => {
      const flushed = await flushComposerBuffers(bufferKey).catch(() => false)
      if (!flushed) {
        setFlushError(t('mergeRequest.composer.submitStopped'))
        return false
      }
      return await submit()
    }) ?? false
  }
  // Not memoized by the compiler: without this the body is parsed again on every render.
  const readMentions = Boolean(onSetReviewers || props.enableMentions)
  const mentionRanges = useMemo(() => readMentions ? findMentionRanges(body) : undefined, [body, readMentions])
  const mentionedNames = useMemo(() => new Set(mentionRanges?.map(({ username }) => username.toLowerCase())), [mentionRanges])
  const mentionedParticipants = (props.mentionParticipants ?? []).filter((user) => mentionedNames.has(user.username.toLowerCase()))
  const onSubmitComment = (nextBody: string, thread: boolean, position?: Position) => flushBeforeSubmit(() => props.onSubmitComment(nextBody, thread, position))
  const onSaveDraft = (nextBody: string, position?: Position) => flushBeforeSubmit(() => props.onSaveDraft(nextBody, position))
  const onDetachedAttachment = useCallback((markdown: string) => { appendComposerBuffer(bufferKey, markdown, sessionId) }, [bufferKey, sessionId])
  return <div className={styles.composer}><ReviewComposer {...props} editorSession={editorSession} mentionRanges={mentionRanges} disabled={props.disabled || submitting || (props.inlineTarget && persistenceStatus === 'hydrating')} onChange={change} onDetachedAttachment={onDetachedAttachment} onSaveDraft={onSaveDraft} onSent={(sent) => { removeSentText(bufferKey, sent) }} onSubmitComment={onSubmitComment} pending={props.pending || submitting} value={body} />{body ? <Button className={styles.alignEnd} disabled={props.disabled || props.pending || submitting} onClick={discardInput} tone="neutral">{t('mergeRequest.composer.discard')}</Button> : null}{persistenceLabel ? <StatusText as="span" size="sm">{persistenceLabel}</StatusText> : null}{onSetReviewers && mentionedNames.size ? <Alert action={<Row gap={4}>{onAddReviewers && mentionedParticipants.length ? <Button tone="neutral" disabled={props.disabled || props.pending} onClick={() => onAddReviewers(mentionedParticipants)}>{t('mergeRequest.composer.addMentionedReviewers', { count: mentionedParticipants.length, name: `@${mentionedParticipants[0].username}` })}</Button> : null}<Button tone="neutral" onClick={onSetReviewers}>{mentionedParticipants.length ? t('mergeRequest.composer.chooseReviewers') : t('mergeRequest.composer.setReviewers')}</Button></Row>} tone="info">{t('mergeRequest.composer.noReviewers')}</Alert> : null}{error ? <Alert tone="warning">{error}</Alert> : null}{flushError ? <Alert tone="warning">{flushError}</Alert> : null}</div>
}
