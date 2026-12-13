import HistoryRoundedIcon from '../ui/icons/HistoryRounded'
import SearchRoundedIcon from '../ui/icons/SearchRounded'
import { Spinner } from '../ui/Spinner'
import { Tab, Tabs } from '../ui/Tabs'
import { Input } from '../ui/Input'
import { Popover, PopoverPopup, PopoverTrigger } from '../ui/Popover'
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'

import { useT } from '../i18n/useT'
import { hairline } from '../ui/lines'
import { EMOJI_CATEGORIES, REACTION_CHOICES, readRecentReactions, rememberRecentReaction, searchEmoji, useEmojiCatalog, type EmojiCatalog, type EmojiChoice } from '../lib/awardEmoji'
import { onReaderMove } from '../features/shared/scrolling'
import { Body, Meta, StatusText } from '../ui/Text'
import { Row } from './Row'
import styles from './EmojiPicker.module.css'

const COLUMNS = 9
/** A cell's size in pixels; EmojiPicker.module.css sizes the picker from the same value (--emoji-cell). */
const CELL = 34
/** How long the grid waits for the tab indicator before it draws a new tab: MUI's standard duration, which it took before. */
const TAB_SWITCH_MS = 300
/** The cells a tab shows before it is scrolled: the grid's seven visible rows and one more. */
const FIRST_CELLS = COLUMNS * 8
/** One emoji per category for its tab, in EMOJI_CATEGORIES order. */
const CATEGORY_ICONS = ['😀', '🙋', '🐱', '🍔', '🚗', '⚽', '💡', '💕']
const RECENT = 'recent'

/**
 * Picks an emoji reaction: a search over GitLab's names and Japanese words,
 * category tabs and a grid. The user's own reactions are marked; picking one
 * of them asks the caller to remove it. Arrow keys move through the grid.
 */
export function EmojiPicker({ children, keepFocus = false, label, mine, onPick }: {
  /** The button that opens the picker under itself. It must take a ref and onClick, and render a button. */
  children: ReactElement
  /** Leaves the focus where onPick put it instead of returning it to the button. */
  keepFocus?: boolean
  /** What the reaction is for, for the dialog's accessible name. */
  label: string
  /** The names the user has already given. */
  mine: ReadonlySet<string>
  /** Called with the chosen emoji as the picker closes. */
  onPick: (name: string) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const { catalog } = useEmojiCatalog()
  useEffect(() => {
    if (catalog) warmGlyphs(openingEmoji(catalog))
  }, [catalog])
  return <Popover onOpenChange={setOpen} open={open} returnFocus={!keepFocus}>
    <PopoverTrigger>{children}</PopoverTrigger>
    <PopoverPopup label={t('common.emoji.dialog', { label })}>
      {/* Mounted only while open, so the search and the tab start fresh each time. */}
      {open ? <PickerBody mine={mine} onPick={(name) => {
        rememberRecentReaction(name)
        setOpen(false)
        onPick(name)
      }} /> : null}
    </PopoverPopup>
  </Popover>
}

function PickerBody({ mine, onPick }: { mine: ReadonlySet<string>; onPick: (name: string) => void }) {
  const { catalog, failed } = useEmojiCatalog()
  const t = useT()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<number | typeof RECENT>(RECENT)
  // The grid takes a new tab once the indicator has moved to it: drawing a tab's emoji holds the next frames,
  // and the indicator would otherwise jump instead of moving.
  const [shownTab, setShownTab] = useState(tab)
  useEffect(() => {
    if (shownTab === tab) return
    const timer = setTimeout(() => setShownTab(tab), TAB_SWITCH_MS)
    return () => clearTimeout(timer)
  }, [shownTab, tab])
  const [active, setActive] = useState(0)
  const [previewed, setPreviewed] = useState<EmojiChoice | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const recent = useMemo(() => [...new Set([...readRecentReactions(), ...REACTION_CHOICES])], [])
  useEffect(() => {
    if (catalog) warmGlyphs(tabEmoji(catalog))
  }, [catalog])

  const searching = query.trim() !== ''
  const shown = useMemo(() => {
    if (!catalog) return []
    if (searching) return searchEmoji(catalog.choices, query)
    if (shownTab === RECENT) return recent.flatMap((name) => catalog.choiceByName.get(name) ?? [])
    return catalog.choices.filter((choice) => choice.category === shownTab)
  }, [catalog, query, recent, searching, shownTab])

  const focusCell = (index: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, index))
    setActive(next)
    const cell = gridRef.current?.querySelectorAll<HTMLButtonElement>('button')[next]
    cell?.focus()
    cell?.scrollIntoView?.({ block: 'nearest' })
  }
  const moveInGrid = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: COLUMNS, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, End: shown.length, Home: -shown.length }[event.key]
    if (step === undefined) return
    event.preventDefault()
    if (event.key === 'ArrowUp' && active < COLUMNS) {
      searchRef.current?.focus()
      return
    }
    focusCell(active + step)
  }
  const leaveSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter while an IME is converting confirms the conversion, not a pick.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' && shown.length) {
      event.preventDefault()
      focusCell(0)
    } else if (event.key === 'Enter' && searching && shown[0]) {
      event.preventDefault()
      onPick(shown[0].name)
    }
  }
  const preview = previewed ?? shown[active] ?? null

  return <div className={styles.picker}>
    <div className={styles.search}>
      <Input autoFocus fill ref={searchRef} onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
        }} onKeyDown={leaveSearch} placeholder={t('common.emoji.searchPlaceholder')} aria-label={t('common.emoji.search')} leading={<SearchRoundedIcon fontSize="small" />} value={query} />
    </div>
    <div className={`${hairline('bottom')} ${styles.tabs}`}><Tabs
      fill
      glyphs
      label={t('common.emoji.categories')}
      onValueChange={(value: number | typeof RECENT) => {
        setTab(value)
        setQuery('')
        setActive(0)
      }}
      value={searching ? null : tab}
    >
      <Tab aria-label={t('common.emoji.recent')} icon={<HistoryRoundedIcon fontSize="small" />} title={t('common.emoji.recent')} value={RECENT} />
      {EMOJI_CATEGORIES.map((name, index) => <Tab aria-label={t(name)} key={name} label={CATEGORY_ICONS[index]} title={t(name)} value={index} />)}
    </Tabs></div>
    {/* Scrolled by the compositor, which moves the rows' layers instead of painting the emoji again. */}
    <div className={styles.scroller} onKeyDown={moveInGrid} ref={gridRef}>
      {!catalog ? <div className={styles.status}>
        {failed
          ? <StatusText tone="error">{t('common.emoji.loadFailed')}</StatusText>
          : <><Spinner /><StatusText as="span" size="sm">{t('common.emoji.loading')}</StatusText></>}
      </div> : shown.length === 0 ? <StatusText className={styles.empty}>
        {t('common.emoji.noResults', { query: query.trim() })}
      </StatusText> : <div aria-label={searching ? t('common.emoji.results') : shownTab === RECENT ? t('common.emoji.recent') : t(EMOJI_CATEGORIES[shownTab])} className={styles.grid} role="group">
        <EmojiCells active={active} mine={mine} onPick={onPick} setActive={setActive} setPreviewed={setPreviewed} shown={shown} />
        <div aria-hidden className={styles.hover} style={hoveredAt(previewed ? shown.indexOf(previewed) : -1)} />
      </div>}
    </div>
    <Row className={`${hairline('top')} ${styles.preview}`} gap={8}>
      {preview ? <>
        <div aria-hidden className={styles.previewEmoji}>{preview.emoji}</div>
        <div className={styles.previewText}>
          <Body truncate>{mine.has(preview.name) ? t('common.emoji.previewGiven', { label: preview.label }) : preview.label}</Body>
          <Meta className={styles.shortcode} mono truncate>:{preview.name}:</Meta>
        </div>
      </> : null}
    </Row>
  </div>
}

const warmed = new Set<string>()
const warmQueue: string[] = []
let warming = false

/** The emoji the picker shows when it opens: the recent tab. */
function openingEmoji(catalog: EmojiCatalog): string[] {
  return [...new Set([...readRecentReactions(), ...REACTION_CHOICES])].flatMap((name) => catalog.choiceByName.get(name)?.emoji ?? [])
}

/** Every emoji of the category tabs, the first rows of each tab first. */
function tabEmoji(catalog: EmojiCatalog): string[] {
  const byCategory = EMOJI_CATEGORIES.map((_, category) => catalog.choices.filter((choice) => choice.category === category))
  return [...byCategory.flatMap((choices) => choices.slice(0, FIRST_CELLS)), ...byCategory.flatMap((choices) => choices.slice(FIRST_CELLS))].map((choice) => choice.emoji)
}

/**
 * Measures emoji once, one at a time while the app is idle. Showing an emoji for the first time loads its glyph
 * (about 1.4 ms each in WebView2 on Windows), which held a tab opened cold for hundreds of milliseconds; laid out once
 * anywhere, the grid lays them out in a few. A closed picker asks only for the recent tab: every tab's emoji, over a
 * thousand, took about 3 s of the main thread after each MR opened (headless Edge, 2026-12-11), as any MR with a
 * comment box mounts a picker. The tabs are asked for once the picker opens.
 */
function warmGlyphs(emoji: readonly string[]) {
  if (typeof requestIdleCallback !== 'function' || typeof OffscreenCanvas !== 'function') return
  for (const glyph of emoji) {
    if (warmed.has(glyph)) continue
    warmed.add(glyph)
    warmQueue.push(glyph)
  }
  if (warming || !warmQueue.length) return
  // Measuring an emoji on a canvas loads its glyph as laying it out does, but lays nothing on the page out, so a step
  // never does the page's pending layout ahead of the frame.
  const context = new OffscreenCanvas(1, 1).getContext('2d')
  if (!context) return
  warming = true
  // Loading one glyph can still take a few milliseconds, more on a slow PC, so none is loaded while the reader scrolls or types.
  let lastActivity = 0
  const active = () => { lastActivity = performance.now() }
  // Any scroll counts too, whoever makes it.
  window.addEventListener('scroll', active, { capture: true, passive: true })
  const stopWatchingReader = onReaderMove(window, active)
  let fontSet = false
  const step = (deadline: IdleDeadline) => {
    const quietFor = performance.now() - lastActivity
    if (quietFor < WARM_QUIET_MS) { setTimeout(() => requestIdleCallback(step), WARM_QUIET_MS - quietFor); return }
    if (!fontSet) { context.font = `20px ${getComputedStyle(document.body).fontFamily}`; fontSet = true }
    while (warmQueue.length && deadline.timeRemaining() > 4) context.measureText(warmQueue.shift() ?? '')
    if (warmQueue.length) { requestIdleCallback(step); return }
    window.removeEventListener('scroll', active, { capture: true })
    stopWatchingReader()
    warming = false
  }
  requestIdleCallback(step)
}

/** How long the reader has not scrolled or typed before the emoji glyphs are loaded, in milliseconds. */
const WARM_QUIET_MS = 1000

/**
 * The grid's buttons, apart from the picker so that hovering, which changes
 * only the preview, does not render a category's hundreds of cells again.
 */
const EmojiCells = memo(function EmojiCells({ active, mine, onPick, setActive, setPreviewed, shown }: {
  active: number
  mine: ReadonlySet<string>
  onPick: (name: string) => void
  setActive: (index: number) => void
  setPreviewed: (choice: EmojiChoice | null) => void
  shown: readonly EmojiChoice[]
}) {
  const t = useT()
  const cell = (choice: EmojiChoice, index: number) => {
    const given = mine.has(choice.name)
    return <button
      aria-label={t(given ? 'common.emoji.choiceGiven' : 'common.emoji.choice', { emoji: choice.emoji, label: choice.label, name: choice.name })}
      aria-pressed={given}
      key={choice.name}
      onClick={() => onPick(choice.name)}
      onFocus={() => setActive(index)}
      onMouseEnter={() => setPreviewed(choice)}
      onMouseLeave={() => setPreviewed(null)}
      tabIndex={index === active ? 0 : -1}
      type="button"
    >{choice.emoji}</button>
  }
  const rows = []
  for (let start = 0; start < shown.length; start += COLUMNS) rows.push(<div key={start}>{shown.slice(start, start + COLUMNS).map((choice, offset) => cell(choice, start + offset))}</div>)
  return rows
})

const hoveredAt = (index: number) => index < 0 ? { opacity: 0 } : { transform: `translate(${(index % COLUMNS) * CELL}px, ${Math.floor(index / COLUMNS) * CELL}px)` }
