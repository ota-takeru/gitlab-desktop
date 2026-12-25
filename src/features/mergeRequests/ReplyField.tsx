import type { MouseEvent } from 'react'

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
import { useUnsentReply } from './unsentReplies'

/** What a click in the text does by itself, so it does not open the editor too. */
const INTERACTIVE = 'a, button, input, summary, audio, video, iframe, [role="button"]'

/**
 * Where a thread is replied to: a field that opens the editor in its place. A reply written there and not sent is
 * shown in full, marked as being edited, and a click in it goes on with it.
 */
export function ReplyField({ className, disabled, discussionId, onReply }: { /** Layout of the empty field in its row; a reply being edited takes the whole row. */ className?: string; disabled: boolean; discussionId: string; onReply: () => void }) {
  const t = useT()
  const body = useUnsentReply(discussionId)
  if (!body) return <FieldButton className={className} disabled={disabled} icon={<ReplyRoundedIcon />} onClick={onReply}>{t('review.discussion.reply')}</FieldButton>
  // For the pointer only; the keyboard has the button.
  const openFromText = (event: MouseEvent<HTMLElement>) => {
    if (disabled || event.defaultPrevented || (event.target as Element).closest(INTERACTIVE)) return
    // Text being selected, such as to copy it, is not a click on the reply.
    if (window.getSelection()?.isCollapsed === false) return
    onReply()
  }
  return <Surface renderAs="section" outline="panel" lineTone="input" aria-label={t('review.discussion.unsentReply')} className={styles.unsent} data-disabled={disabled || undefined} onClick={openFromText}>
    <Bar className={styles.heading} gap={8}>
      <Meta tone="primary" weight="bold">{t('review.discussion.editing')}</Meta>
      <Button disabled={disabled} icon={<EditOutlinedIcon />} onClick={onReply} size="sm">{t('review.discussion.continueReply')}</Button>
    </Bar>
    <div className={styles.text}><NoteBody note={{ body }} size="body1" /></div>
  </Surface>
}

/** Says in the header of a folded thread that a reply is being edited in it, as its reply field is not shown. */
export function UnsentReplyMark({ className, discussionId }: { className?: string; discussionId: string }) {
  const t = useT()
  return useUnsentReply(discussionId) ? <Meta className={className} tone="primary" weight="bold">{t('review.discussion.editing')}</Meta> : null
}
