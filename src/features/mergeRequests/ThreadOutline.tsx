import ChatBubbleOutlineRoundedIcon from '../../ui/icons/ChatBubbleOutlineRounded'
import CheckCircleRoundedIcon from '../../ui/icons/CheckCircleRounded'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import InsertDriveFileOutlinedIcon from '../../ui/icons/InsertDriveFileOutlined'
import RadioButtonUncheckedRoundedIcon from '../../ui/icons/RadioButtonUncheckedRounded'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './ThreadOutline.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import { Row } from '../../components/Row'
import { useT } from '../../i18n/useT'
import { hairline, panelFrame } from '../../ui/lines'
import { firstLine } from '../../ui/rows'
import type { Discussion, Note } from '../../types/gitlab'
import { findScrollContainer } from './discussionScroll'
import { isUnresolvedDiscussion } from './discussionStatus'
import { plainExcerpt } from './discussionText'
import type { DiscussionFilter } from './DiscussionList'
import text from './text.module.css'

interface OutlineThread {
  id: string
  first: Note
  replies: number
  unread: number
  status: 'unresolved' | 'resolved' | 'comment'
  line: number | null
}

interface OutlineGroup {
  /** The file's path; empty for comments on the whole MR. */
  path: string
  threads: OutlineThread[]
}

/**
 * Table of contents of the threads the discussion list shows, grouped by file in the order the files first appear.
 * The thread in view is marked, and choosing one scrolls the list to it. Memoized: the MR rendering again for
 * something else (a page of the diff read for the threads' code) does not build the outline again.
 */
export const ThreadOutline = memo(function ThreadOutline({ discussions, filter, olderNotLoaded, onSelect, unreadNoteIds }: { discussions: Discussion[]; filter: DiscussionFilter; olderNotLoaded: boolean; onSelect: (discussionId: string) => void; unreadNoteIds: string[] }) {
  const t = useT()
  const navRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const { groups, total, unresolved } = useMemo(() => outline(discussions, filter, new Set(unreadNoteIds)), [discussions, filter, unreadNoteIds])
  const shownIds = groups.flatMap((group) => group.threads.map((thread) => thread.id)).join('\n')
  const active = useThreadInView(navRef, shownIds)

  // The marked thread stays in view in the outline, below the file heading kept at its top.
  useEffect(() => {
    const list = listRef.current
    const row = active && list ? list.querySelector<HTMLElement>(`[data-outline-id="${CSS.escape(active)}"]`) : null
    if (!list || !row) return
    const listBox = list.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()
    const heading = row.closest('[data-outline-group]')?.querySelector<HTMLElement>('[data-outline-heading]')?.offsetHeight ?? 0
    if (rowBox.top < listBox.top + heading) list.scrollTop -= listBox.top + heading - rowBox.top
    else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom
  }, [active])

  return (
    <nav aria-label={t('review.outline.title')} className={`${panelFrame()} ${styles.outline}`} ref={navRef}>
      <Row className={`${hairline('bottom')} ${styles.header}`}>
        <span className={`${text.overline} ${text.muted}`}>{t('review.outline.title')}</span>
        <span className={`${text.caption} ${text.muted} ${styles.summary}`}>{t('review.outline.summary', { total, unresolved })}</span>
      </Row>
      {groups.length === 0 ? <span className={`${text.caption} ${text.muted} ${styles.empty}`}>{filter === 'unresolved' ? t('review.outline.noneUnresolved') : t('review.outline.none')}</span> : (
        <div className={styles.list} ref={listRef}>
          {groups.map((group) => (
            <div data-outline-group key={group.path} role="group" aria-label={group.path || t('review.outline.overview')}>
              <GroupHeading path={group.path} />
              {group.threads.map((thread) => <OutlineRow active={thread.id === active} key={thread.id} onSelect={onSelect} thread={thread} />)}
            </div>
          ))}
        </div>
      )}
      {olderNotLoaded ? <span className={`${text.caption} ${text.muted} ${hairline('top')} ${styles.olderNotLoaded}`}>{t('review.outline.olderNotLoaded')}</span> : null}
    </nav>
  )
})

// Memoized, as the rows are: the thread in view changes as the reader scrolls, and only the two rows it moves between
// change with it. Without memo every row rendered again, about 2,300 renders each time the Discussion tab opened.
const GroupHeading = memo(function GroupHeading({ path }: { path: string }) {
  const t = useT()
  const slash = path.lastIndexOf('/')
  return (
    <Row className={styles.groupHeading} data-outline-heading gap={4}>
      {path ? <InsertDriveFileOutlinedIcon className={styles.groupIcon} fontSize="inherit" /> : <ForumOutlinedIcon className={styles.groupIcon} fontSize="inherit" />}
      {path ? (
        <Tooltip side="left" content={path}>
          <Row className={styles.path} gap={4}>
            <span className={`${text.caption} ${text.code} ${text.bold} ${text.truncate} ${styles.fileName}`}>{path.slice(slash + 1)}</span>
            {slash > 0 ? <span className={`${text.caption} ${text.code} ${text.muted} ${text.truncate} ${styles.folder}`}><bdi>{path.slice(0, slash)}</bdi></span> : null}
          </Row>
        </Tooltip>
      ) : <span className={`${text.caption} ${text.bold}`}>{t('review.outline.overview')}</span>}
    </Row>
  )
})

const OutlineRow = memo(function OutlineRow({ active, onSelect, thread }: { active: boolean; onSelect: (discussionId: string) => void; thread: OutlineThread }) {
  const t = useT()
  const statusLabel = t(`review.outline.status.${thread.status}`)
  const details = [
    thread.line !== null ? `L${thread.line}` : null,
    thread.first.author.name,
    thread.replies > 0 ? t('review.outline.replies', { count: thread.replies }) : null,
  ].filter(Boolean).join(' · ')
  return (
    <Pressable
      aria-current={active ? 'location' : undefined}
      className={`${navItem} ${styles.row}`}
      data-outline-id={thread.id}
      data-selected={active ? 'true' : undefined}
      onClick={() => onSelect(thread.id)}
    >
      <Tooltip content={statusLabel}>
        <span aria-label={statusLabel} className={firstLine('body2')} role="img">
          {thread.status === 'unresolved' ? <RadioButtonUncheckedRoundedIcon className={styles.statusIcon} color="warning" fontSize="inherit" />
            : thread.status === 'resolved' ? <CheckCircleRoundedIcon className={styles.statusIcon} color="success" fontSize="inherit" />
              : <ChatBubbleOutlineRoundedIcon className={`${styles.statusIcon} ${styles.comment}`} fontSize="inherit" />}
        </span>
      </Tooltip>
      <div className={styles.excerpt}>
        <p className={`${text.body2} ${text.truncate} ${thread.status === 'resolved' ? text.muted : styles.ink}`}>{plainExcerpt(thread.first.body, 120)}</p>
        <div className={`${text.caption} ${text.muted} ${text.truncate}`}>{details}</div>
      </div>
      {thread.unread > 0 ? (
        <div className={firstLine('body2')}>
          <span aria-label={t('review.outline.unread', { count: thread.unread })} className={`${text.caption} ${text.bold} ${styles.unread}`} role="img">{thread.unread}</span>
        </div>
      ) : null}
    </Pressable>
  )
})

function outline(discussions: Discussion[], filter: DiscussionFilter, unreadIds: Set<string>): { groups: OutlineGroup[]; total: number; unresolved: number } {
  const groups = new Map<string, OutlineThread[]>()
  let total = 0
  let unresolved = 0
  for (const discussion of discussions) {
    const notes = discussion.notes.filter((note) => !note.system)
    if (!notes.length) continue
    total += 1
    const isUnresolved = isUnresolvedDiscussion(discussion)
    if (isUnresolved) unresolved += 1
    if (filter === 'unresolved' && !isUnresolved) continue
    const position = notes.find((note) => note.position)?.position ?? null
    const path = position ? position.newPath || position.oldPath : ''
    const thread: OutlineThread = {
      id: discussion.id,
      first: notes[0],
      line: position ? position.newLine ?? position.oldLine ?? null : null,
      replies: notes.length - 1,
      status: isUnresolved ? 'unresolved' : notes.some((note) => note.resolvable) ? 'resolved' : 'comment',
      unread: notes.filter((note) => unreadIds.has(note.id)).length,
    }
    const group = groups.get(path)
    if (group) group.push(thread)
    else groups.set(path, [thread])
  }
  return { groups: Array.from(groups, ([path, threads]) => ({ path, threads })), total, unresolved }
}

/**
 * The first thread of the discussion list in the upper half of the view, below the sticky MR header.
 * `key` changes when other threads are shown, so the new ones are watched.
 */
function useThreadInView(anchor: RefObject<HTMLElement | null>, key: string): string | null {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    const layout = anchor.current?.closest('[data-discussion-layout]')
    if (!layout || typeof IntersectionObserver === 'undefined') return
    const threads = Array.from(layout.querySelectorAll<HTMLElement>('[data-discussion-id]'))
    if (!threads.length) return
    const header = Number.parseFloat(getComputedStyle(threads[0]).getPropertyValue('--detail-header-height')) || 0
    const visible = new Set<Element>()
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target)
        else visible.delete(entry.target)
      }
      const first = threads.find((thread) => visible.has(thread))
      if (first) setActive(first.dataset.discussionId ?? null)
    }, { root: findScrollContainer(threads[0]), rootMargin: `-${header}px 0px -50% 0px` })
    for (const thread of threads) observer.observe(thread)
    return () => observer.disconnect()
  }, [anchor, key])
  return active
}
