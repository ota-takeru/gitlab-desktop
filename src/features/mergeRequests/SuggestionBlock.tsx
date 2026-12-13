import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Field, FieldLabel } from '../../ui/Field'
import { hairline, panelFrame } from '../../ui/lines'
import { TextArea } from '../../ui/TextArea'
import { useMemo, useState } from 'react'

import { MockMarkdown } from '../../components/mock/MockMarkdown'
import { shortSha } from '../../lib/format'
import type { Note, Suggestion } from '../../types/gitlab'
import { contentLines, hasSuggestionBlock, splitSuggestions } from './suggestions'
import { useT } from '../../i18n/useT'
import { Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'
import styles from './SuggestionBlock.module.css'
import text from './text.module.css'

/** Applying the suggestions shown in comments. */
export interface SuggestionActions {
  currentUserId: string
  disabled: boolean
  /** The MR head the comments are shown on; GitLab must still have it when applying. */
  headSha?: string | null
  onApply: (suggestionIds: string[], commitMessage?: string) => Promise<boolean>
  /** Opens the MR on GitLab, where suggestions without an ID can be applied. */
  onOpenInGitLab?: () => void
}

/**
 * A comment body. Suggestion blocks show as proposed changes with the lines
 * they replace; the rest is the usual Markdown view.
 */
export function NoteBody({ actions, note, size = 'body1' }: { actions?: SuggestionActions; note: Pick<Note, 'body' | 'suggestions'> & { author?: Note['author'] }; size?: 'body1' | 'body2' }) {
  const segments = useMemo(() => hasSuggestionBlock(note.body) ? splitSuggestions(note.body) : null, [note.body])
  if (!segments) return <MockMarkdown body={note.body} size={size} />
  const blocks = segments.filter((segment) => segment.kind === 'suggestion').length
  // GitLab lists a comment's suggestions in the order of its blocks.
  const suggestions = note.suggestions?.length === blocks ? note.suggestions : undefined
  // A suggestion is for someone else to apply, so its author gets no apply button.
  const own = Boolean(note.author && actions?.currentUserId === note.author.id)
  const appliable = (suggestions ?? []).filter((suggestion) => suggestion.appliable && !suggestion.applied)
  return <div className={styles.segments}>
    {segments.map((segment, index) => {
      if (segment.kind === 'markdown') return <MockMarkdown body={segment.text} key={index} size={size} />
      const suggestion = suggestions?.[segments.slice(0, index).filter((item) => item.kind === 'suggestion').length]
      return <SuggestionBlock actions={own ? undefined : actions} above={segment.above} below={segment.below} key={index} lines={segment.lines} suggestion={suggestion} unidentified={!suggestions} />
    })}
    {actions && !own && appliable.length > 1 ? <div><ApplyButton actions={actions} count={appliable.length} suggestionIds={appliable.map((suggestion) => suggestion.id)} /></div> : null}
  </div>
}

/**
 * One suggested change: the lines it replaces (when GitLab sent them) and the
 * proposed lines, coloured like the diff.
 */
export function SuggestionBlock({ actions, above, below, lines, suggestion, unidentified }: { actions?: SuggestionActions; above: number; below: number; lines: string[]; suggestion?: Suggestion; unidentified: boolean }) {
  const t = useT()
  const removed = suggestion ? contentLines(suggestion.fromContent) : null
  const scope = above || below ? t('review.suggestion.scopeRange', { above, below }) : t('review.suggestion.scope')
  return <figure aria-label={t('review.suggestion.title')} className={blockClass}>
    <Row className={headerClass} gap={8}>
      <figcaption className={styles.title}>{t('review.suggestion.title')}</figcaption>
      <span className={`${text.caption} ${text.muted} ${styles.scope}`}>{scope}</span>
      {suggestion?.applied ? <span className={`${text.caption} ${text.success}`}>{t('review.suggestion.applied')}</span>
        : suggestion && !suggestion.appliable ? <span className={`${text.caption} ${text.muted}`}>{t('review.suggestion.notAppliable')}</span>
          : suggestion && actions ? <ApplyButton actions={actions} count={1} suggestionIds={[suggestion.id]} />
            : unidentified && actions?.onOpenInGitLab ? <Button onClick={actions.onOpenInGitLab}>{t('review.suggestion.applyInGitLab')}</Button> : null}
    </Row>
    <div className={styles.lines}>
      {removed?.map((line, index) => <div className={styles.line} data-kind="remove" key={`r${index}`}><span aria-hidden className={styles.prefix}>−</span><span>{line}</span></div>)}
      {lines.map((line, index) => <div className={styles.line} data-kind="add" key={`a${index}`}><span aria-hidden className={styles.prefix}>+</span><span>{line}</span></div>)}
      {lines.length === 0 ? <span className={`${text.caption} ${text.muted} ${styles.removes}`}>{t('review.suggestion.removesLines')}</span> : null}
    </div>
    {removed ? null : <p className={`${hairline('top')} ${styles.hint}`}>{t('review.suggestion.originalHint')}</p>}
  </figure>
}

function ApplyButton({ actions, count, suggestionIds }: { actions: SuggestionActions; count: number; suggestionIds: string[] }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const label = count > 1 ? t('review.suggestion.applyBatch', { count }) : t('review.suggestion.apply')
  return <>
    <Button disabled={actions.disabled || !actions.headSha} onClick={() => setOpen(true)} kind="secondary">{label}</Button>
    {open ? <ApplySuggestionDialog count={count} headSha={actions.headSha ?? ''} onApply={(message) => actions.onApply(suggestionIds, message)} onClose={() => setOpen(false)} /> : null}
  </>
}

/** Confirms applying, which commits to the MR's source branch, with an optional commit message. */
export function ApplySuggestionDialog({ count, headSha, onApply, onClose }: { count: number; headSha: string; onApply: (commitMessage?: string) => Promise<boolean>; onClose: () => void }) {
  const t = useT()
  const [message, setMessage] = useState('')
  const [applying, setApplying] = useState(false)
  const apply = async () => {
    if (applying) return
    setApplying(true)
    return await withCleanup(async () => {
      if (await onApply(message.trim() || undefined)) onClose()
    }, () => {
      setApplying(false)
    })
  }
  return <Dialog onOpenChange={() => { if (!applying) onClose() }} open>
    <DialogTitle>{count > 1 ? t('review.suggestion.dialog.titleBatch', { count }) : t('review.suggestion.dialog.title')}</DialogTitle>
    <DialogBody>
      <div className={styles.dialogBody}>
        <p className={`${text.body2} ${text.muted}`}>{t(count > 1 ? 'review.suggestion.dialog.descriptionBatch' : 'review.suggestion.dialog.description', { sha: shortSha(headSha) })}</p>
        <Field><FieldLabel>{t('review.suggestion.dialog.message')}</FieldLabel><TextArea disabled={applying} minRows={2} onChange={(event) => setMessage(event.target.value)} placeholder={t('review.suggestion.dialog.messagePlaceholder')} value={message} /></Field>
      </div>
    </DialogBody>
    <DialogActions>
      <Button autoFocus disabled={applying} onClick={onClose}>{t('review.suggestion.dialog.cancel')}</Button>
      <Button disabled={applying} onClick={() => void apply()} kind="primary">{applying ? t('review.suggestion.dialog.applying') : count > 1 ? t('review.suggestion.dialog.applyBatch', { count }) : t('review.suggestion.dialog.apply')}</Button>
    </DialogActions>
  </Dialog>
}

const blockClass = `${panelFrame()} ${styles.block}`
const headerClass = `${hairline('bottom')} ${styles.header}`
