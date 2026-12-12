import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './DiffOutlineList.module.css'
import { Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { memo, useEffect, useRef, useState } from 'react'

import { Row } from '../../components/Row'
import { useT } from '../../i18n/useT'
import { LineCounts } from './diffShared'
import type { DiffOutline, OutlineEntry } from './diffOutline'

/** Frames to keep looking for the line at the top of the view after a scroll: about half a second. */
const MAX_LOCATE_RETRIES = 30

/** What moves the page by hand, as opposed to a scroll this list asked for. */
const READER_MOVES = ['wheel', 'pointerdown', 'keydown'] as const

const LINE_MARK ={ add: '+', remove: '−', context: '' } as const
const LINE_COLOR = { add: textClass(undefined, { tone: 'success' }), remove: textClass(undefined, { tone: 'error' }), context: textClass(undefined, { tone: 'muted' }) } as const

/**
 * The table of contents of a file's diff. It follows the page by asking `locate` for the entry at the
 * top of the view once per frame while scrolling, and only this list renders again for it.
 */
export const DiffOutlineList = memo(function DiffOutlineList({ locate, onSelect, outline }: { locate: () => number | null; onSelect: (entry: OutlineEntry) => void; outline: DiffOutline }) {
  const t = useT()
  const [active, setActive] = useState(-1)
  const listRef = useRef<HTMLDivElement>(null)
  /** The entry just chosen. Near the end of a file its line cannot reach the top of the view, so it stays current until the reader moves the page. */
  const chosen = useRef(-1)
  useEffect(() => {
    let frame = 0
    let retries = 0
    chosen.current = -1
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    function update() {
      frame = 0
      if (chosen.current >= 0) return
      const next = locate()
      if (next !== null) {
        retries = 0
        setActive(next)
      } else if (retries < MAX_LOCATE_RETRIES) {
        // A piece just scrolled onto the screen has no rows to find until its layout, and no further scroll event may follow.
        // A thread at the point has none either, so this gives up in the end and keeps the entry shown.
        retries += 1
        schedule()
      }
    }
    update()
    // The page scrolls in a pane, whose scroll events do not bubble to the window; they do pass it on the way down.
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    // Wheeling this list moves only the list.
    const readerMoved = (event: Event) => {
      if (chosen.current < 0 || (event.type === 'wheel' && event.target instanceof Node && listRef.current?.contains(event.target))) return
      chosen.current = -1
      schedule()
    }
    for (const type of READER_MOVES) window.addEventListener(type, readerMoved, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      for (const type of READER_MOVES) window.removeEventListener(type, readerMoved, true)
    }
  }, [locate, outline])
  // Only the list moves to keep the current entry in view; `scrollIntoView` would also move the page being read.
  useEffect(() => {
    const list = listRef.current
    const item = list?.querySelector<HTMLElement>('[aria-current="location"]')
    if (!list || !item) return
    const top = item.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (top < 0 || top + item.offsetHeight > list.clientHeight) list.scrollTop += top - list.clientHeight / 2
  }, [active])
  return <div className={styles.list} ref={listRef}>
    {outline.entries.map((entry, index) => {
      const current = index === active
      return <Pressable aria-current={current ? 'location' : undefined} aria-label={t('review.diff.outline.entry', { label: entry.label, line: String(entry.line) })} className={[navItem, styles.entry, entry.nested ? styles.nested : ''].join(' ')} data-selected={current ? 'true' : undefined} key={`${entry.kind}:${entry.lineIndex}`} onClick={() => { chosen.current = index; setActive(index); onSelect(entry) }} title={entry.label}>
        {entry.kind === 'hunk' ? <Row gap={8}><Meta mono>{entry.line}</Meta>{entry.counts ? <LineCounts {...entry.counts} /> : null}</Row> : null}
        <Row align="top" className={styles.line} gap={4}>
          {entry.kind === 'definition' ? <Meta aria-hidden className={styles.lineNumber} mono><span className={LINE_COLOR[entry.lineKind]}>{LINE_MARK[entry.lineKind]}</span>{entry.line}</Meta> : null}
          {/* Two lines tell most entries apart; the title has the rest. */}
          <Meta className={styles.label} lines={2} mono tone="inherit" weight={entry.kind === 'hunk' ? 'bold' : undefined}>{entry.label}</Meta>
        </Row>
      </Pressable>
    })}
    {outline.omitted ? <StatusText as="div" className={styles.omitted} role="note" size="sm">{t('review.diff.outline.omitted', { count: outline.omitted })}</StatusText> : null}
  </div>
})
