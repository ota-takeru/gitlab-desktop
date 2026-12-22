import AddCommentRoundedIcon from '../../ui/icons/AddCommentRounded'
import ArrowForwardRoundedIcon from '../../ui/icons/ArrowForwardRounded'
import ContentCopyRoundedIcon from '../../ui/icons/ContentCopyRounded'
import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import HistoryRoundedIcon from '../../ui/icons/HistoryRounded'
import iconStyles from '../../ui/icon.module.css'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import { Tag } from '../../ui/Tag'
import { Body, Code, GroupLabel, Hint } from '../../ui/Text'
import { Tooltip } from '../../ui/Tooltip'
import type { LineCommentText } from '../../components/useComposerBuffer'
import { useT } from '../../i18n/useT'
import { shortSha } from '../../lib/format'
import { positionLabel } from './diffLineThreads'
import { plainExcerpt } from './discussionText'
import styles from './DraftList.module.css'

export interface OutdatedLineCommentsProps {
  comments: LineCommentText[]
  /** One of the actions is running, or a write to the MR is. */
  disabled: boolean
  /** The device's saved text could not be read, so the list may be missing some. */
  failed: boolean
  onCopy: (comment: LineCommentText) => void
  onDiscard: (comment: LineCommentText) => void
  onMoveToLine: (comment: LineCommentText) => void
  onMoveToNewComment: (comment: LineCommentText) => void
  onRetry: () => void
}

/** The unsent line comments of older versions, which no line of the current diff shows. Nothing here is sent or removed by itself. */
export function OutdatedLineComments({ comments, disabled, failed, onCopy, onDiscard, onMoveToLine, onMoveToNewComment, onRetry }: OutdatedLineCommentsProps) {
  const t = useT()
  if (!comments.length && !failed) return null
  return <>
    {failed ? <Alert action={<Button tone="neutral" onClick={onRetry}>{t('review.outdated.retry')}</Button>} tone="warning">{t('review.outdated.loadFailed')}</Alert> : null}
    {comments.length ? <Surface renderAs="section" outline="panel" aria-labelledby="outdated-comments-title" className={styles.panel}>
      <div className={styles.body}>
        <Row gap={8}><HistoryRoundedIcon className={iconStyles.lg} /><GroupLabel as="h2" id="outdated-comments-title">{t('review.outdated.title')}</GroupLabel><Tag>{t('review.outdated.count', { count: comments.length })}</Tag></Row>
        <Hint>{t('review.outdated.hint')}</Hint>
        <NavList>
          {comments.map((comment) => {
            const place = positionLabel(comment.position, t)
            const name = t('review.outdated.name', { excerpt: plainExcerpt(comment.body, 20), place })
            return <li className={styles.draft} key={comment.key}>
              <Tooltip content={comment.body} describes><Body truncate>{plainExcerpt(comment.body, 80) || t('review.drafts.noBody')}</Body></Tooltip>
              <Row className={styles.draftRow}>
                <Tooltip content={place}><Code className={styles.draftText} size="md" tone="muted" truncate>{t('review.outdated.place', { place, sha: shortSha(comment.position.headSha) })}</Code></Tooltip>
                <Row className={styles.actions} gap={2}>
                  <Tooltip content={t('review.outdated.copyTooltip')}><span><IconButton label={t('review.outdated.copy', { name })} onClick={() => onCopy(comment)}><ContentCopyRoundedIcon /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.outdated.toLineTooltip')}><span><IconButton label={t('review.outdated.toLine', { name })} disabled={disabled} onClick={() => onMoveToLine(comment)}><ArrowForwardRoundedIcon /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.outdated.toNewTooltip')}><span><IconButton label={t('review.outdated.toNew', { name })} disabled={disabled} onClick={() => onMoveToNewComment(comment)}><AddCommentRoundedIcon /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.outdated.discardTooltip')}><span><IconButton label={t('review.outdated.discard', { name })} disabled={disabled} onClick={() => onDiscard(comment)}><DeleteOutlineRoundedIcon /></IconButton></span></Tooltip>
                </Row>
              </Row>
            </li>
          })}
        </NavList>
      </div>
    </Surface> : null}
  </>
}
