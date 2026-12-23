import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { useT } from '../../i18n/useT'
import { formatAbsoluteTime, shortSha } from '../../lib/format'
import type { BlameBlock, BlameQuery } from '../../types/gitlab'
import { textClass } from '../../ui/textClass'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { blameAttributions, blameWindowStart, BLAME_WINDOW, type BlameAttribution } from './blameLines'
import grid from './CodeGrid.module.css'
import { holdsLine } from './lineGroup'
import type { LineRange } from './lineHistory'
import type { OriginPick, Side } from './useLineOrigin'

/** Windows read at once; the rest wait, so a long file does not send every read together. */
const MAX_LOADING_WINDOWS = 3

interface WindowResult { data: BlameBlock[] | null; failed: boolean; refresh: () => void }
type CellState =
  | { kind: 'unavailable' }
  | { kind: 'loading' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'empty' }
  | { kind: 'ready'; attribution: BlameAttribution }
interface BlameContextValue {
  cell: (side: Side, line: number) => CellState
  /** Asks for the blame of the window holding `line`; a cell asks for its own line when shown. */
  want: (side: Side, line: number) => void
  /** The lines whose origin is shown. */
  marked?: { side: Side; range: LineRange } | null
  onPick?: (pick: OriginPick) => void
}
const BlameContext = createContext<BlameContextValue | null>(null)

const windowKey = (side: Side, start: number) => `${side}:${start}`

/** Fetch only when the user enables Blame, for the lines shown. Each side uses the correct
 * Git SHA and file path; the code itself is rendered exclusively by the diff viewer. */
export function BlameProvider({ beforeSha, children, enabled = true, marked, newPath, oldPath, onPick, projectId, sessionId, sha }: {
  beforeSha?: string
  children: ReactNode
  /** Keeps the file subtree mounted when the Blame toggle changes. */
  enabled?: boolean
  /** The lines whose origin is shown. */
  marked?: { side: Side; range: LineRange } | null
  newPath: string
  oldPath: string
  /** Shows the origin of a line. */
  onPick?: (pick: OriginPick) => void
  projectId: string
  sessionId: string
  sha: string
}) {
  // Windows in the order they were asked for; the earliest are read first.
  const [wanted, setWanted] = useState<string[]>([])
  const wantedKeys = useRef(new Set<string>())
  const [results, setResults] = useState<Readonly<Record<string, WindowResult>>>({})

  const want = useCallback((side: Side, line: number) => {
    if (side === 'old' && !beforeSha) return
    const key = windowKey(side, blameWindowStart(line))
    if (wantedKeys.current.has(key)) return
    wantedKeys.current.add(key)
    setWanted((current) => [...current, key])
  }, [beforeSha])
  const report = (key: string, result: WindowResult) => {
    setResults((current) => {
      const previous = current[key]
      if (previous && previous.data === result.data && previous.failed === result.failed && previous.refresh === result.refresh) return current
      return { ...current, [key]: result }
    })
  }

  const reading = useMemo(() => {
    const active: string[] = []
    let waiting = 0
    for (const key of wanted) {
      const result = results[key]
      if (result?.data || result?.failed) active.push(key)
      else if (waiting < MAX_LOADING_WINDOWS) {
        active.push(key)
        waiting += 1
      }
    }
    return active
  }, [results, wanted])

  // One map per side across the windows read; a run is marked where its commit starts on screen.
  const maps = useMemo(() => {
    const merged = { new: new Map<number, BlameAttribution>(), old: new Map<number, BlameAttribution>() }
    for (const key of wanted) {
      const data = results[key]?.data
      if (!data) continue
      const [side, start] = key.split(':')
      for (const [line, attribution] of blameAttributions(data, Number(start))) merged[side as Side].set(line, attribution)
    }
    for (const map of [merged.new, merged.old]) {
      for (const [line, attribution] of map) {
        const first = map.get(line - 1)?.block.commitId !== attribution.block.commitId
        if (first !== attribution.first) map.set(line, { ...attribution, first })
      }
    }
    return merged
  }, [results, wanted])

  const value = useMemo<BlameContextValue>(() => ({
    cell: (side, line) => {
      if (side === 'old' && !beforeSha) return { kind: 'unavailable' }
      const attribution = maps[side].get(line)
      if (attribution) return { attribution, kind: 'ready' }
      const result = results[windowKey(side, blameWindowStart(line))]
      if (result?.failed) return { kind: 'failed', retry: result.refresh }
      return result?.data ? { kind: 'empty' } : { kind: 'loading' }
    },
    marked,
    onPick,
    want,
  }), [beforeSha, maps, marked, onPick, results, want])

  return <BlameContext.Provider value={value}>
    {children}
    {enabled ? reading.map((key) => {
      const [side, start] = key.split(':')
      const path = side === 'old' ? oldPath : newPath
      const revision = side === 'old' ? beforeSha : sha
      return revision && path ? <BlameWindow id={key} key={key} onResult={report} query={{ kind: 'blame', projectId, path, sha: revision, startLine: Number(start), endLine: Number(start) + BLAME_WINDOW - 1 }} sessionId={sessionId} /> : null
    }) : null}
  </BlameContext.Provider>
}

/** Reads one window of blame and hands it to the provider. */
function BlameWindow({ id, onResult, query, sessionId }: { id: string; onResult: (id: string, result: WindowResult) => void; query: BlameQuery; sessionId: string }) {
  const result = useGitLabQuery(sessionId, query)
  const failed = Boolean(result.error) && !result.data
  useEffect(() => {
    onResult(id, { data: result.data, failed, refresh: result.refresh })
  }, [failed, id, onResult, result.data, result.refresh])
  return null
}

/** The Blame cell's type: the code font at the meta size, on the line of the row it is in. */
const blameCellClass = `${grid.blameCell} ${textClass('meta', { mono: true, line: 'inherit' })}`

/** A narrow gutter within the actual diff row, not a second code viewer. Every line names its
 * commit, so a hunk that starts inside a run still shows whose lines it holds; the first line
 * of a run is drawn in full and the rest are muted. */
export function BlameCell({ line, side }: { line?: number; side: Side }) {
  const t = useT()
  const context = useContext(BlameContext)
  const want = context?.want
  useEffect(() => {
    if (want && line !== undefined) want(side, line)
  }, [line, side, want])
  if (!context || line === undefined) return <span className={blameCellClass} data-blame-cell="" />
  const state = context.cell(side, line)
  if (state.kind === 'unavailable') return <span aria-label={t('review.blame.noHistory')} className={blameCellClass} data-blame-cell=""><span className={grid.blameStatus}>—</span></span>
  if (state.kind === 'loading') return <span aria-busy="true" className={blameCellClass} data-blame-cell="" data-side={side}><span className={grid.blameStatus} title={t('review.blame.loading')}>…</span></span>
  if (state.kind === 'empty') return <span className={blameCellClass} data-blame-cell="" data-side={side}><span className={grid.blameStatus}>—</span></span>
  if (state.kind === 'failed') {
    return <span className={blameCellClass} data-blame-cell="" data-side={side}>
      <button aria-label={t('review.blame.retry', { line: String(line) })} className={grid.blameAction} data-blame-action="" onClick={(event) => {
        event.stopPropagation()
        state.retry()
      }} title={t('review.blame.failed')} type="button"><span className={grid.blameSha}>!</span></button>
    </span>
  }
  const { attribution } = state
  const { block } = attribution
  const marked = context.marked?.side === side && holdsLine(context.marked.range, line)
  return <span className={blameCellClass} data-blame-cell="" data-first={attribution.first ? 'true' : undefined} data-marked={marked ? 'true' : undefined} data-side={side}>
    <button aria-current={marked ? 'true' : undefined} aria-label={t('review.blame.lineLabel', { line: String(line), sha: shortSha(block.commitId), author: block.authorName })} className={grid.blameAction} data-blame-action="" data-continued={attribution.first ? undefined : 'true'} onClick={(event) => {
      event.stopPropagation()
      // Pressed with the keyboard, a click has no count.
      context.onPick?.({ button: event.currentTarget, byKeyboard: event.detail === 0, line, side })
    }} title={`${shortSha(block.commitId)} · ${block.authorName} · ${block.committedAt ? formatAbsoluteTime(block.committedAt, t.locale) : ''}\n${block.title}`} type="button">
      <span className={grid.blameSha}>{shortSha(block.commitId)}</span>
      <span className={grid.blameAuthor}>{block.authorName}</span>
    </button>
  </span>
}
