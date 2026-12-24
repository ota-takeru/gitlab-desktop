import { registerScrollItem } from '../../ui/scrollController'
import grid from './CodeGrid.module.css'
import ScheduleSendOutlinedIcon from '../../ui/icons/ScheduleSendOutlined'
import { Button } from '../../ui/Button'
import { FieldButton } from '../../ui/FieldButton'
import ReplyRoundedIcon from '../../ui/icons/ReplyRounded'
import { Surface } from '../../ui/Surface'
import { useState } from 'react'

import { RelativeTime } from '../../components/RelativeTime'
import { ResolveToggle } from '../../components/ResolveToggle'
import { StateIcon } from '../../components/StateIcon'
import type { Discussion, Draft, Note, Position } from '../../types/gitlab'
import { GitLabUserAvatar } from '../shared/GitLabUserAvatar'
import { lineComposer, lineThreadKeys, positionLines, type ThreadLine } from './diffLineThreads'
import { plainExcerpt } from './discussionText'
import { NoteBody, type SuggestionActions } from './SuggestionBlock'
import { useT } from '../../i18n/useT'
import { Bar, Media, Row } from '../../ui/Row'
import styles from './DiffThreads.module.css'
import { ItemTitle, Meta } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

/**
 * What the diff shows under its lines, as on GitLab: line comment threads,
 * unpublished line comments of the pending review and the editor of a new one.
 */

export interface ThreadActions {
  disabled: boolean
  /** The thread being replied to, and its editor. */
  replyDiscussionId: string | null
  replyComposer: React.ReactNode
  onReply: (discussion: Discussion) => void
  onResolve: (discussion: Discussion, resolved: boolean) => void
  /** The emoji reactions shown under a comment. */
  renderReactions?: (note: Note) => React.ReactNode
}

export interface ThreadView {
  threads: Map<string, Discussion[]>
  onOpen?: (discussionId: string) => void
  composer?: { key: string | null; node: React.ReactNode; position: Position }
  drafts?: Map<string, Draft[]>
  actions?: ThreadActions
  /** Session used to load GitLab avatars; initials are shown without it. */
  sessionId?: string | null
  /** Applying the suggestions in the threads. */
  suggestionActions?: SuggestionActions
}

/** The threads on the whole file, and those whose line the diff does not have, above its lines. */
export function FileThreads({ threads, view }: { threads: Discussion[]; view: Omit<ThreadView, 'threads'> }) {
  return <div data-diff-threads="" className={`${textClass('body')} ${styles.threads}`}>
    <div className={styles.stack}>
      {threads.map((discussion) => <DiffThread actions={view.actions} discussion={discussion} key={discussion.id} named onOpen={view.onOpen} sessionId={view.sessionId} suggestionActions={view.suggestionActions} />)}
    </div>
  </div>
}

export function LineThreads({ line, named = false, view }: { line?: ThreadLine; /** The threads say their line, as its code is not above them. */ named?: boolean; view?: ThreadView }) {
  const t = useT()
  const keys = lineThreadKeys(line, view)
  const threads = keys.flatMap((at) => view?.threads.get(at) ?? [])
  const drafts = keys.flatMap((at) => view?.drafts?.get(at) ?? [])
  const composer = lineComposer(line, view)
  if (!threads.length && !drafts.length && !composer) return null
  return <div data-diff-threads="" className={`${grid.diffThreads} ${textClass('body')} ${styles.threads}`}>
    <div className={styles.stack}>
      {threads.map((discussion) => <DiffThread actions={view?.actions} discussion={discussion} key={discussion.id} named={named} onOpen={view?.onOpen} sessionId={view?.sessionId} suggestionActions={view?.suggestionActions} />)}
      {drafts.map((draft) => <article aria-label={t('review.thread.draft')} className={styles.draft} key={draft.id}>
        <Row gap={8}>
          <StateIcon icon={<ScheduleSendOutlinedIcon />} label={t('review.thread.draftState')} tone="warning" />
          {draft.position?.lineRange ? <Meta>{t('review.thread.lines', { lines: positionLines(draft.position, t) })}</Meta> : null}
        </Row>
        <NoteBody note={{ body: draft.body }} size="body2" />
      </article>)}
      {composer}
    </div>
  </div>
}

function DiffThread({ actions, discussion, named, onOpen, sessionId, suggestionActions }: { actions?: ThreadActions; discussion: Discussion; named: boolean; onOpen?: (discussionId: string) => void; sessionId?: string | null; suggestionActions?: SuggestionActions }) {
  const t = useT()
  const notes = discussion.notes.filter((note) => !note.system)
  // A multi-line comment sits under its last line, as on GitLab, and names its lines.
  const position = notes.find((note) => note.position)?.position
  const rangeLabel = named && position?.positionType === 'file' ? t('review.thread.onFile') : position && (named || position.lineRange) ? t('review.thread.rangeLabel', { lines: positionLines(position, t) }) : null
  const resolvable = notes.filter((note) => note.resolvable)
  const resolved = resolvable.length > 0 && resolvable.every((note) => note.resolved)
  // Only resolved threads fold: when first shown resolved, and whenever they turn resolved, here or
  // elsewhere. One being replied to stays open.
  const [folded, setFolded] = useState(resolved)
  const [shownResolved, setShownResolved] = useState(resolved)
  if (shownResolved !== resolved) {
    setShownResolved(resolved)
    if (resolved) setFolded(true)
  }
  const replying = actions?.replyDiscussionId === discussion.id
  const expanded = !resolved || !folded || replying
  // `clip` rather than `hidden`, so the reply editor's toolbar can stick while it scrolls.
  return <Surface renderAs="article" outline="panel" lineTone={resolved ? undefined : 'strong'} aria-label={t('review.discussion.threadLabel', { author: notes[0]?.author.name ?? '' })} className={styles.thread} ref={element => registerScrollItem(element, 'diff-thread:' + discussion.id)} data-diff-thread={discussion.id} tabIndex={-1}>
    {expanded ? <div>
      {notes.map((note, index) => <Surface divider={index > 0 ? 'top' : undefined} className={styles.note} key={note.id} ref={element => registerScrollItem(element, 'note:' + note.id)}>
        <Media line={6} className={styles.avatar}><GitLabUserAvatar sessionId={sessionId} user={note.author} /></Media>
        <div className={styles.noteBody}>
          <Row className={styles.noteHeading} gap={8}>
            <ItemTitle size="sm" wrap="anywhere">{note.author.name}</ItemTitle>
            <RelativeTime value={note.createdAt} />
          </Row>
          <div className={styles.text}><NoteBody actions={suggestionActions} note={note} size="body1" /></div>
          {actions?.renderReactions ? <div className={styles.reactions}>{actions.renderReactions(note)}</div> : null}
        </div>
      </Surface>)}
    </div> : null}
    <Surface renderAs={Bar} divider={expanded ? 'top' : undefined} className={styles.bar} gap={8}>
      {actions && resolvable.length > 0 ? <ResolveToggle size="sm" disabled={actions.disabled} onToggle={(resolve) => { setFolded(resolve); actions.onResolve(discussion, resolve) }} resolved={resolved} /> : null}
      {!expanded ? <Meta className={styles.summary} title={notes[0] ? plainExcerpt(notes[0].body, 200) : undefined} truncate>{rangeLabel ? `${rangeLabel} · ` : ''}{notes.length > 1 ? t('review.thread.summaryMore', { author: notes[0]?.author.name ?? '', count: notes.length - 1 }) : t('review.thread.summary', { author: notes[0]?.author.name ?? '' })}</Meta>
        : <Meta className={styles.summary} truncate>{rangeLabel}</Meta>}
      {resolved && !replying ? <Button onClick={() => setFolded(expanded)} size="sm">{expanded ? t('review.discussion.collapse') : t('review.thread.show')}</Button> : null}
      {onOpen ? <Button onClick={() => onOpen(discussion.id)} size="sm">{actions ? t('review.thread.openInDiscussions') : t('review.thread.replyInDiscussions')}</Button> : null}
    </Surface>
    {/* A folded thread shows only its bar; replying starts from the open thread. The editor opens in place of the field. */}
    {actions && expanded ? <div className={styles.reply}>
      {replying ? actions.replyComposer : <FieldButton disabled={actions.disabled} icon={<ReplyRoundedIcon />} onClick={() => actions.onReply(discussion)}>{t('review.discussion.reply')}</FieldButton>}
    </div> : null}
  </Surface>
}
