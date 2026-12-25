import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'

import { useT } from '../../i18n/useT'
import { formatAbsoluteTime, formatRelativeTime, shortSha } from '../../lib/format'
import type { BlameBlock, BlameQuery } from '../../types/gitlab'
import { anyInView } from '../../ui/scrolling'
import { textClass } from '../../ui/textClass'
import { useScrollElement } from '../../ui/useScrollElement'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { blameAge, blameByLine, blameWindowStart, BLAME_WINDOW } from './blameLines'
import grid from './CodeGrid.module.css'
import { holdsLine } from './lineGroup'
import { LineOriginContext, originTarget, type Side } from './lineOriginTarget'

/** Windows read at once; the rest wait, so a long file does not send every read together. */
const MAX_LOADING_WINDOWS = 3

interface WindowResult { data: BlameBlock[] | null; failed: boolean; refresh: () => void }
type CellState =
  | { kind: 'unavailable' }
  | { kind: 'loading' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'empty' }
  | { kind: 'ready'; block: BlameBlock }
interface BlameContextValue {
  cell: (side: Side, line: number) => CellState
  /** Asks for the blame of the window holding `line`, until the returned function is called; a cell asks for its own line while in the page. */
  want: (side: Side, line: number, cell: HTMLElement) => (() => void) | undefined
}
const BlameContext = createContext<BlameContextValue | null>(null)

const windowKey = (side: Side, start: number) => `${side}:${start}`

const ended = (result: WindowResult | undefined) => Boolean(result?.data ?? result?.failed)

/** Fetch only when the user enables Blame, for the lines shown. Each side uses the correct
 * Git SHA and file path; the code itself is rendered exclusively by the diff viewer. */
export function BlameProvider({ beforeSha, children, enabled = true, newPath, oldPath, projectId, sessionId, sha }: {
  beforeSha?: string
  children: ReactNode
  /** Keeps the file subtree mounted when the Blame toggle changes. */
  enabled?: boolean
  newPath: string
  oldPath: string
  projectId: string
  sessionId: string
  sha: string
}) {
  const scroll = useScrollElement()
  // The cells in the page of each window. Rows scrolled past stay in the page for a while (see WindowedList).
  const cells = useRef(new Map<string, Set<HTMLElement>>())
  const [asks, noteAsk] = useReducer((count: number) => count + 1, 0)
  // Windows read or being read.
  const [started, setStarted] = useState<readonly string[]>([])
  const [results, setResults] = useState<Readonly<Record<string, WindowResult>>>({})

  const want = useCallback((side: Side, line: number, cell: HTMLElement) => {
    if (side === 'old' && !beforeSha) return
    const key = windowKey(side, blameWindowStart(line))
    const inPage = cells.current.get(key) ?? new Set()
    if (!inPage.size) {
      cells.current.set(key, inPage)
      noteAsk()
    }
    inPage.add(cell)
    return () => {
      inPage.delete(cell)
      if (!inPage.size && cells.current.get(key) === inPage) cells.current.delete(key)
    }
  }, [beforeSha])
  const report = useCallback((key: string, result: WindowResult) => {
    setResults((current) => {
      const previous = current[key]
      if (previous && previous.data === result.data && previous.failed === result.failed && previous.refresh === result.refresh) return current
      return { ...current, [key]: result }
    })
  }, [])

  // What to read next is chosen when a read can start, not when it is asked for: the lines on screen by then come first,
  // and lines that have left the page are not read.
  useEffect(() => {
    const free = MAX_LOADING_WINDOWS - started.filter((key) => !ended(results[key])).length
    const waiting = [...cells.current.keys()].filter((key) => !started.includes(key))
    if (free <= 0 || waiting.length === 0) return
    const shown = waiting.length > free ? waiting.filter((key) => anyInView(cells.current.get(key), scroll?.current)) : []
    const next = [...new Set([...shown, ...waiting])].slice(0, free)
    setStarted((current) => [...new Set([...current, ...next])])
  }, [asks, results, scroll, started])

  // One map per side across the windows read.
  const maps = useMemo(() => {
    const merged = { new: new Map<number, BlameBlock>(), old: new Map<number, BlameBlock>() }
    for (const key of started) {
      const data = results[key]?.data
      if (!data) continue
      const [side, start] = key.split(':')
      for (const [line, block] of blameByLine(data, Number(start))) merged[side as Side].set(line, block)
    }
    return merged
  }, [results, started])

  const value = useMemo<BlameContextValue>(() => ({
    cell: (side, line) => {
      if (side === 'old' && !beforeSha) return { kind: 'unavailable' }
      const block = maps[side].get(line)
      if (block) return { block, kind: 'ready' }
      const result = results[windowKey(side, blameWindowStart(line))]
      if (result?.failed) return { kind: 'failed', retry: result.refresh }
      return result?.data ? { kind: 'empty' } : { kind: 'loading' }
    },
    want,
  }), [beforeSha, maps, results, want])

  return <BlameContext.Provider value={value}>
    {children}
    {enabled ? started.map((key) => {
      const [side, start] = key.split(':')
      const path = side === 'old' ? oldPath : newPath
      const revision = side === 'old' ? beforeSha : sha
      return revision && path ? <BlameWindow id={key} key={key} onResult={report} query={{ kind: 'blame', projectId, path, sha: revision, startLine: Number(start), endLine: Number(start) + BLAME_WINDOW - 1 }} sessionId={sessionId} /> : null
    }) : null}
  </BlameContext.Provider>
}

/** Reads one window of blame and hands it to the provider. */
function BlameWindow({ id, onResult, query, sessionId }: { id: string; onResult: (id: string, result: WindowResult) => void; query: BlameQuery; sessionId: string }) {
  const result = useGitLabQuery(sessionId, query, { immutable: true })
  const failed = Boolean(result.error) && !result.data
  useEffect(() => {
    onResult(id, { data: result.data, failed, refresh: result.refresh })
  }, [failed, id, onResult, result.data, result.refresh])
  return null
}

/** A line whose blame is in the column. */
export interface BlamePlace { side: Side; line: number }

/** The Blame cell's type: the meta size, on the line of the row it is in. */
const blameCellClass = `${grid.blameCell} ${textClass('meta', { line: 'inherit' })}`

/** Whether two cells one below the other say the same, so that the lower one can leave it out. */
function sameAs(state: CellState, other: CellState | undefined): boolean {
  if (other?.kind !== state.kind) return false
  if (state.kind === 'ready' && other.kind === 'ready') return state.block.commitId === other.block.commitId
  // Each window that could not be read has a button of its own.
  return state.kind !== 'failed' || (other.kind === 'failed' && other.retry === state.retry)
}

/**
 * Who wrote a line and how long ago, in the row of the line: a bar that is darker the newer the line is, the author
 * where a commit's lines start on screen, and the date below. The other lines of the commit are left empty. `above`
 * are the cells right above this one, the nearest first; left out where the column starts, as below lines not shown.
 * See "Blame column" in docs/ui-design.md.
 */
export function BlameCell({ above, block = false, line, side }: {
  above?: readonly (BlamePlace | undefined)[]
  /** Stands for a block of rendered Markdown, which has no line number to press or line to press B on. */
  block?: boolean
  line?: number
  side: Side
}) {
  const t = useT()
  const context = useContext(BlameContext)
  const origin = useContext(LineOriginContext)
  const want = context?.want
  // Every state below is a span in the same place, so the element stays the same.
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (want && line !== undefined && ref.current) return want(side, line, ref.current)
  }, [line, side, want])
  if (!context || line === undefined) return <span className={blameCellClass} data-blame-cell="" ref={ref} />
  const state = context.cell(side, line)
  const repeats = (index: number) => {
    const place = above?.[index]
    return place !== undefined && sameAs(state, context.cell(place.side, place.line))
  }
  const continued = repeats(0)
  if (state.kind === 'unavailable') return <span aria-label={t('review.blame.noHistory')} className={blameCellClass} data-blame-cell="" ref={ref}>{continued ? null : <span className={grid.blameStatus}>—</span>}</span>
  if (state.kind === 'loading') return <span aria-busy="true" className={blameCellClass} data-blame-cell="" ref={ref} data-side={side}>{continued ? null : <span className={grid.blameStatus} title={t('review.blame.loading')}>…</span>}</span>
  if (state.kind === 'empty') return <span className={blameCellClass} data-blame-cell="" ref={ref} data-side={side}>{continued ? null : <span className={grid.blameStatus}>—</span>}</span>
  if (state.kind === 'failed') {
    return <span className={blameCellClass} data-blame-cell="" ref={ref} data-side={side}>
      {continued ? null : <button aria-label={t('review.blame.retry', { line: String(line) })} className={grid.blameAction} data-blame-action="" onClick={(event) => {
        event.stopPropagation()
        state.retry()
      }} title={t('review.blame.failed')} type="button">!</button>}
    </span>
  }
  const { authorName, commitId, committedAt, title } = state.block
  const marked = origin?.marked?.side === side && holdsLine(origin.marked.range, line)
  const run = !continued ? 'author' : repeats(1) || !committedAt ? 'rest' : 'date'
  return <span className={blameCellClass} data-age={blameAge(committedAt)} data-blame-cell="" ref={ref} data-marked={marked ? 'true' : undefined} data-run={run} data-side={side}>
    <button aria-current={marked ? 'true' : undefined} aria-label={t('review.blame.lineLabel', { line: String(line), sha: shortSha(commitId), author: authorName })} className={grid.blameAction} data-blame-action="" {...originTarget(side, line)} tabIndex={block ? undefined : -1} title={`${shortSha(commitId)} · ${authorName} · ${committedAt ? formatAbsoluteTime(committedAt, t.locale) : ''}\n${title}`} type="button">
      <span className={grid.blameText}>{run === 'date' ? formatRelativeTime(committedAt, undefined, t.locale) : authorName}</span>
    </button>
  </span>
}
