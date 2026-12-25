import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useNotify } from '../../components/feedbackContext'
import { useT } from '../../i18n/useT'
import { findMentionRanges } from '../../lib/mentionRanges'
import type { Position } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { ReviewComposer } from './ReviewComposer'
import { appendComposerBuffer, removeSentText, restoreComposerBuffer, useComposerBuffer, flushComposerBuffers } from '../../components/useComposerBuffer'
import { useAction } from '../../components/useAction'
import styles from './MergeRequestDetail.module.css'
import { StatusText } from '../../ui/Text'

export function BufferedReviewComposer({ bufferKey, ...props }: Omit<React.ComponentProps<typeof ReviewComposer>, 'onChange' | 'value'> & {
  bufferKey: string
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
  const mentionRanges = useMemo(() => props.enableMentions ? findMentionRanges(body) : undefined, [body, props.enableMentions])
  const onSubmitComment = (nextBody: string, thread: boolean, position?: Position) => flushBeforeSubmit(() => props.onSubmitComment(nextBody, thread, position))
  const onSaveDraft = (nextBody: string, position?: Position) => flushBeforeSubmit(() => props.onSaveDraft(nextBody, position))
  const onDetachedAttachment = useCallback((markdown: string) => { appendComposerBuffer(bufferKey, markdown, sessionId) }, [bufferKey, sessionId])
  const wholeRef = useRef<HTMLDivElement>(null)
  return <div className={styles.composer} ref={wholeRef}><ReviewComposer {...props} unsaved={Boolean(error || flushError)} wholeRef={wholeRef} editorSession={editorSession} mentionRanges={mentionRanges} disabled={props.disabled || submitting || (props.inlineTarget && persistenceStatus === 'hydrating')} onChange={change} onDetachedAttachment={onDetachedAttachment} onSaveDraft={onSaveDraft} onSent={(sent) => { removeSentText(bufferKey, sent) }} onSubmitComment={onSubmitComment} pending={props.pending || submitting} value={body} />{body ? <Button className={styles.alignEnd} disabled={props.disabled || props.pending || submitting} onClick={discardInput} tone="neutral">{t('mergeRequest.composer.discard')}</Button> : null}{persistenceLabel ? <StatusText as="span" size="sm">{persistenceLabel}</StatusText> : null}{error ? <Alert tone="warning">{error}</Alert> : null}{flushError ? <Alert tone="warning">{flushError}</Alert> : null}</div>
}
