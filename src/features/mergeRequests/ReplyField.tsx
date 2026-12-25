import { useEffect, type MouseEvent } from 'react'

import { Button } from '../../ui/Button'
import { FieldButton } from '../../ui/FieldButton'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import ReplyRoundedIcon from '../../ui/icons/ReplyRounded'
import { Bar } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import { Meta } from '../../ui/Text'
import { useT } from '../../i18n/useT'
import styles from './ReplyField.module.css'
import { NoteBody } from './SuggestionBlock'
import { useUnsentReply, useUnsentText } from './unsentReplies'

/** What a click in the text does by itself, so it does not open the editor too. */
const INTERACTIVE = 'a, button, input, summary, audio, video, iframe, [role="button"]'

/**
 * Where a thread is replied to: a field that opens the editor in its place. A reply written there and not sent is
 * shown in full, marked as being edited, and a click in it goes on with it.
 */
export function ReplyField({ className, disabled, discussionId, onReply }: { /** Layout of the empty field in its row; a reply being edited takes the whole row. */ className?: string; disabled: boolean; discussionId: string; onReply: () => void }) {
  const t = useT()
  const body = useUnsentReply(discussionId)
  return body
    ? <UnsentText body={body} disabled={disabled} label={t('review.discussion.unsentReply')} onContinue={onReply} />
    : <FieldButton className={className} disabled={disabled} icon={<ReplyRoundedIcon />} onClick={onReply}>{t('review.discussion.reply')}</FieldButton>
}

/** A new line comment that was closed before it was sent, under its line. */
export function UnsentLineComment({ bufferKey, disabled, label, onContinue, onGone }: { bufferKey: string; disabled: boolean; label: string; onContinue: () => void; /** Its text was sent or discarded elsewhere. */ onGone: () => void }) {
  const body = useUnsentText(bufferKey)
  useEffect(() => { if (!body) onGone() }, [body, onGone])
  return body ? <UnsentText body={body} disabled={disabled} label={label} onContinue={onContinue} /> : null
}

/** Text written and not sent, in full, in place of its closed editor. A click in it goes on with it. */
function UnsentText({ body, disabled, label, onContinue }: { body: string; disabled: boolean; label: string; onContinue: () => void }) {
  const t = useT()
  // For the pointer only; the keyboard has the button.
  const openFromText = (event: MouseEvent<HTMLElement>) => {
    if (disabled || event.defaultPrevented || (event.target as Element).closest(INTERACTIVE)) return
    // Text being selected, such as to copy it, is not a click on the reply.
    if (window.getSelection()?.isCollapsed === false) return
    onContinue()
  }
  return <Surface renderAs="section" outline="panel" lineTone="input" aria-label={label} className={styles.unsent} data-disabled={disabled || undefined} onClick={openFromText}>
    <Bar className={styles.heading} gap={8}>
      <Meta tone="primary" weight="bold">{t('review.discussion.editing')}</Meta>
      <Button disabled={disabled} icon={<EditOutlinedIcon />} onClick={onContinue} size="sm">{t('review.discussion.continueReply')}</Button>
    </Bar>
    <div className={styles.text}><NoteBody note={{ body }} size="body1" /></div>
  </Surface>
}

/** Says in the header of a folded thread that a reply is being edited in it, as its reply field is not shown. */
export function UnsentReplyMark({ className, discussionId }: { className?: string; discussionId: string }) {
  const t = useT()
  return useUnsentReply(discussionId) ? <Meta className={className} tone="primary" weight="bold">{t('review.discussion.editing')}</Meta> : null
}

/** Says on a comment that a change to it was closed before it was saved; its pencil goes on with it. */
export function UnsentEditMark({ bufferKey, original }: { bufferKey: string; original: string }) {
  const t = useT()
  const body = useUnsentText(bufferKey)
  return body && body !== original.trim() ? <Meta tone="primary" weight="bold">{t('review.discussion.editing')}</Meta> : null
}
