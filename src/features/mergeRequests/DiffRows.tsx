import { syntaxColors } from '../../components/syntaxColors'
import { cssVars } from '../../ui/cssVars'
import { registerScrollItem } from '../../ui/scrollController'
import { TokenCode } from './TokenCode'
import type { DiffTokenStore } from './diffTokenStore'
import { WindowedList } from '../../components/WindowedList'
import { Fragment, memo, useContext, useMemo, useRef } from 'react'

import type { translate } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import type { SyntaxToken } from '../../lib/syntaxHighlight'
import type { Position } from '../../types/gitlab'
import { BlameCell, type BlamePlace } from './BlamePanel'
import { CodeGrid, gridWidths, useCodeColumns, wrappedLines } from './CodeGrid'
import { DiffGap, type GapExpansion, type OpenedLine } from './DiffGap'
import { diffGaps, gapAfter, type DiffGapInfo } from './diffGaps'
import { commentedLines, lineHasThreads } from './diffLineThreads'
import { holdsLine } from './lineGroup'
import { canShowOrigin, LineOriginContext, originTarget, type OriginMark, type OriginSides, type Side } from './lineOriginTarget'
import { originNumber } from './LineNumber'
import type { ParsedLine } from './diffParser'
import { diffLineId, matchesPosition, positionLineId, renderCode } from './diffShared'
import styles from './CodeGrid.module.css'
import { LineThreads, type ThreadView } from './DiffThreads'
import { foldSummary, foldToggle } from './LineFold'
import { StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { NO_FOLDS, type LineFolds } from './lineFolds'

/** Choosing the lines of a comment with the 「+」 buttons, by absolute line index. */
export interface RowSelection {
  onAction: (index: number, event: React.MouseEvent) => void
  onDragStart: (index: number, event: React.MouseEvent) => void
  onDragOver: (index: number) => void
  onKeyDown: (index: number, event: React.KeyboardEvent) => void
}

/** The 「+」 of a commentable line; it also extends a multi-line choice. A plain element, as a page holds many rows. */
function lineAction(index: number, label: string, selection: RowSelection, t: typeof translate) {
  return <button aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown" aria-label={label} className={lineActionClass} data-line-action={index} ref={element => registerScrollItem(element, 'action:' + index)} onClick={(event) => selection.onAction(index, event)} onKeyDown={(event) => selection.onKeyDown(index, event)} onMouseDown={(event) => selection.onDragStart(index, event)} title={t('review.diff.lineActionTitle')} type="button">+</button>
}

/** Names a line ending where it is all that changed. Drawn from `data-ending`, so that copying the code leaves it out. */
function lineEnding(line: ParsedLine | undefined, t: typeof translate) {
  if (!line?.ending) return null
  const label = t(line.ending === 'crlf' ? 'review.diff.endsWithCrlf' : 'review.diff.noFinalNewline')
  return <span aria-label={label} className={lineEndingClass} data-ending={line.ending === 'crlf' ? 'CRLF' : label} role="img" />
}

/** Follows a gutter drag over the rows, which carry their line index. */
function dragOver(selection: RowSelection) {
  return (event: React.MouseEvent) => {
    const index = (event.target as HTMLElement).closest?.('[data-line-index]')?.getAttribute('data-line-index')
    if (index) selection.onDragOver(Number(index))
  }
}

/** Rows rendered as one memoized piece; only the pieces near the view are in the page. */
const ROW_CHUNK = 50

/** One line of code is this tall; an off-screen piece holds the room its lines are estimated to wrap into until it has been laid out once. */
const ROW_HEIGHT = 20

/** The row that stands for omitted lines (`DiffGap`). */
const GAP_HEIGHT = 24

const NO_MATCHES: ReadonlySet<number> = new Set()

/** The two line numbers, the comment button and the space after the code in a unified row. */
const viewBase = `${textClass('code')} ${styles.view} ${syntaxColors} ${styles.blame} ${styles.folds}`

/** The pieces of the lines that must be in the page (the line shown, the search hit, the chosen lines), with one on each side. */
function keptPieces(pieces: number[], count: number): number[] {
  const kept = new Set<number>()
  for (const piece of pieces) {
    if (!(piece >= 0)) continue
    for (const near of [piece - 1, piece, piece + 1]) if (near >= 0 && near < count) kept.add(near)
  }
  return [...kept]
}

/** Columns of the widest line. A wide character counts as two here, as a line that is too short would be cut off. */
function chunkRanges(length: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (let from = 0; from < length; from += ROW_CHUNK) ranges.push([from, Math.min(length, from + ROW_CHUNK)])
  return ranges
}


function linePosition(line: ParsedLine): Position | undefined {
  return line.commentable && (line.newLine !== undefined || line.oldLine !== undefined)
    ? { baseSha: '', headSha: '', newLine: line.newLine, newPath: line.newPath, oldPath: line.oldPath, oldLine: line.oldLine, positionType: 'text', startSha: '' }
    : undefined
}

/** Whether the origin of a line is shown. */
const isMarked = (marked: OriginMark | null, side: Side, line: number | undefined) => marked?.side === side && line !== undefined && holdsLine(marked.range, line)

/** The line whose origin a row shows from the keyboard: the newer one of two sides. */
function rowTarget(row: GridRow, sides: OriginSides | undefined) {
  if (row.right?.newLine !== undefined) return canShowOrigin(sides, 'new') ? originTarget('new', row.right.newLine) : undefined
  return row.left?.oldLine !== undefined && canShowOrigin(sides, 'old') ? originTarget('old', row.left.oldLine) : undefined
}

/** A row whose lines are all folded away. */
function rowHidden(row: GridRow, folds: LineFolds): boolean {
  return (row.leftIndex === undefined || folds.hidden.has(row.leftIndex)) && (row.rightIndex === undefined || folds.hidden.has(row.rightIndex))
}

const rowHasThreads = (row: GridRow, view: ThreadView | undefined) => lineHasThreads(row.left, view) || lineHasThreads(row.right, view)

/** The two nearest rows above a row, without those folded away; none past one with more below it, as `ends` tells. */
function rowsAbove(row: GridRow, folds: LineFolds, ends: (row: GridRow) => boolean): (GridRow | undefined)[] {
  const above = (from: GridRow | undefined) => {
    let at = from?.previous
    while (at && rowHidden(at, folds)) at = at.previous
    return at && !ends(at) ? at : undefined
  }
  const nearest = above(row)
  return [nearest, above(nearest)]
}

/** The line whose blame is in a unified row, or in one side of a split one. */
function blamePlace(row: GridRow | undefined, column: Side | 'unified', folds: LineFolds): BlamePlace | undefined {
  const [line, index] = column === 'new' ? [row?.right, row?.rightIndex] : [row?.left, row?.leftIndex]
  if (!line || index === undefined || folds.hidden.has(index)) return undefined
  const side = column === 'unified' ? line.kind === 'remove' ? 'old' : 'new' : column
  const number = side === 'old' ? line.oldLine : line.newLine
  return number === undefined ? undefined : { line: number, side }
}

interface GridRow {
  key: string
  /** Unchanged lines GitLab omitted before this row. */
  gap?: DiffGapInfo
  /** The lines after the last hunk. */
  after?: DiffGapInfo
  /** The row right above, unless lines are left out between them. */
  previous?: GridRow
  left?: ParsedLine
  right?: ParsedLine
  leftIndex?: number
  rightIndex?: number
}

/**
 * Pairs a unified diff for side-by-side display: context lines appear on both
 * sides, and each run of removed lines is aligned with the added lines that
 * follow it, row by row.
 */
function buildGridRows(lines: ParsedLine[], startIndex: number, split: boolean): GridRow[] {
  const skipped = diffGaps(lines, startIndex)
  const rows: GridRow[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!split || line.kind === 'context') {
      rows.push({ gap: skipped[index], key: `${startIndex + index}`, left: line, leftIndex: startIndex + index, right: line, rightIndex: startIndex + index })
      index += 1
      continue
    }
    const start = index
    const removed: Array<{ line: ParsedLine; index: number }> = []
    const added: Array<{ line: ParsedLine; index: number }> = []
    while (index < lines.length && lines[index].kind !== 'context') {
      if (lines[index].kind === 'remove') removed.push({ line: lines[index], index: startIndex + index })
      else added.push({ line: lines[index], index: startIndex + index })
      index += 1
    }
    for (let pair = 0; pair < Math.max(removed.length, added.length); pair += 1) {
      rows.push({ gap: pair === 0 ? skipped[start] : undefined, key: `${startIndex + start}-${pair}`, left: removed[pair]?.line, leftIndex: removed[pair]?.index, right: added[pair]?.line, rightIndex: added[pair]?.index })
    }
  }
  const last = rows.at(-1)
  if (last) last.after = gapAfter(lines)
  rows.forEach((row, at) => { if (!row.gap || row.gap.count === 0) row.previous = rows[at - 1] })
  return rows
}

/** Whether one of the lines hidden beside the row holds a comment. */
function gapHasThreads(row: GridRow, commented: number[]): boolean {
  return commented.length > 0 && [row.gap, row.after].some((gap) => gap?.start && commented.some((line) => line >= gap.start!.newLine && line < gap.start!.newLine + gap.count))
}

export function DiffRows({ split, path, activeSearchMatch, allowComments, blameEnabled, chosenRange, folds = NO_FOLDS, gapExpansion, lines, searchMatchIndices, searchTerm, selectedPosition, selection, startIndex, threadView, tokens, wrap }: { split: boolean; path: string; activeSearchMatch: number; allowComments: boolean; blameEnabled: boolean; chosenRange: [number, number] | null; folds?: LineFolds; gapExpansion?: GapExpansion; lines: ParsedLine[]; searchMatchIndices: Set<number>; searchTerm: string; selectedPosition?: Position; selection: RowSelection; startIndex: number; threadView?: ThreadView; tokens: DiffTokenStore; wrap: boolean }) {
  const t = useT()
  const origin = useContext(LineOriginContext)
  const marked = origin?.marked ?? null
  const rows = useMemo(() => buildGridRows(lines, startIndex, split), [lines, startIndex, split])
  const pieces = useMemo(() => chunkRanges(rows.length).map(([from, to]) => rows.slice(from, to)), [rows])
  const ranges = useMemo(() => pieces.map((piece) => {
    const indices = piece.flatMap((row) => [row.leftIndex, row.rightIndex]).filter((index): index is number => index !== undefined)
    return { from: Math.min(...indices), to: Math.max(...indices), indices }
  }), [pieces])
  const pinned = useMemo(() => {
    if (!threadView || !(threadView.threads.size || threadView.drafts?.size || threadView.composer)) return []
    const commented = commentedLines(threadView)
    return pieces.map((piece) => piece.some((row) => rowHasThreads(row, threadView) || gapHasThreads(row, commented)))
  }, [pieces, threadView])
  const matches = useMemo(() => searchMatchIndices.size
    ? ranges.map(({ indices }) => indices.some((index) => searchMatchIndices.has(index)))
    : [], [ranges, searchMatchIndices])
  // A split row holds one or two lines. Either side can be the exact target.
  const kept = useMemo(() => keptPieces((chosenRange ?? []).map((index) => {
    const row = rows.findIndex((candidate) => candidate.leftIndex === index || candidate.rightIndex === index)
    return Math.floor((row < 0 ? rows.length - 1 : row) / ROW_CHUNK)
  }), pieces.length), [chosenRange, pieces.length, rows])
  const items = useMemo(() => pieces.map((piece, i) => {
    const { from, to } = ranges[i]
    const ids = new Map<number, string[]>()
    for (const row of piece) {
      const lines: string[] = []
      if (row.right?.newLine && row.rightIndex !== undefined && !folds.hidden.has(row.rightIndex)) lines.push(diffLineId(path, 'new', row.right.newLine))
      if (row.left?.oldLine && row.leftIndex !== undefined && !folds.hidden.has(row.leftIndex)) lines.push(diffLineId(path, 'old', row.left.oldLine))
      const index = row.leftIndex ?? row.rightIndex
      if (index !== undefined) ids.set(index, lines)
    }
    return { start: from, lines: to - from + 1, rows: ids }
  }), [folds.hidden, path, pieces, ranges])
  const scrollRef = useRef<HTMLDivElement>(null)
  const measured = useCodeColumns(scrollRef, split ? `.${styles.splitCode}` : `.${styles.diffCode}`, `${split}:${blameEnabled}:${wrap}`)
  const columns = wrap ? measured : 0
  // Each row is its own grid, so both sides take the width of their widest line to stay in line with the other rows.
  const widths = useMemo(() => gridWidths(rows, split, wrap, blameEnabled), [rows, split, wrap, blameEnabled])
  const heights = useMemo(() => pieces.map((piece) => piece.reduce((sum, row) => rowHidden(row, folds) ? sum : sum + (split ? Math.max(row.left ? wrappedLines(row.left.text, columns) : 1, row.right ? wrappedLines(row.right.text, columns) : 1) : wrappedLines(row.left!.text, columns, 2)) * ROW_HEIGHT + (row.gap && row.gap.count > 0 ? GAP_HEIGHT : 0) + (row.after && gapExpansion ? GAP_HEIGHT : 0), 0)), [columns, folds, gapExpansion, pieces, split])
  return (
    <div data-diff-rows="" className={[viewBase, split ? styles.split : styles.unified, blameEnabled && styles.withBlame, !wrap && styles.unwrapped].filter(Boolean).join(' ')} onMouseOver={allowComments ? dragOver(selection) : undefined} ref={scrollRef} style={cssVars(widths)}>
      {rows.length === 0 ? <StatusText className={styles.empty}>{t('review.diff.empty')}</StatusText> : null}
      <WindowedList className={styles.diffRows} items={items} heights={heights} keep={kept} threaded={pinned}>
      {(pieceIndex) => {
        const piece = pieces[pieceIndex]
        const { from, to, indices } = ranges[pieceIndex]
        const hasThreads = pinned[pieceIndex] ?? false
        const hasMatch = matches[pieceIndex] ?? false
        const chosen = chosenRange !== null && chosenRange[1] >= from && chosenRange[0] <= to
        return <GridRows split={split}
          activeSearchMatch={activeSearchMatch >= from && activeSearchMatch <= to && indices.includes(activeSearchMatch) ? activeSearchMatch : -1}
          allowComments={allowComments}
          blameEnabled={blameEnabled}
          chosenFrom={chosen ? Math.max(chosenRange[0], from) : -1}
          chosenTo={chosen ? Math.min(chosenRange[1], to) : -1}
          folds={folds}
          gapExpansion={piece.some((row) => (row.gap && row.gap.count > 0) || row.after) ? gapExpansion : undefined}
          // Lines opened in a gap can be marked too, which the lines around it do not tell.
          marked={marked && piece.some((row) => (row.gap && row.gap.count > 0) || row.after || isMarked(marked, 'old', row.left?.oldLine) || isMarked(marked, 'new', row.right?.newLine)) ? marked : null}
          origins={origin?.sides}
          rows={piece}
          searchMatchIndices={hasMatch ? searchMatchIndices : NO_MATCHES}
          searchTerm={hasMatch ? searchTerm : ''}
          selectedPosition={selectedPosition && piece.some((row) => (row.left && matchesPosition(row.left, selectedPosition)) || (row.right && matchesPosition(row.right, selectedPosition))) ? selectedPosition : undefined}
          selection={selection}
          startIndex={startIndex}
          threadView={hasThreads ? threadView : undefined}
          threadsAbove={blameEnabled && pinned[pieceIndex - 1] === true && rowHasThreads(pieces[pieceIndex - 1].at(-1)!, threadView)}
          tokens={tokens}
        />
      }}
      </WindowedList>
    </div>
  )
}

/** A piece of a split page; it renders again only when what it shows changes. */
const GridRows = memo(function GridRows({ split, activeSearchMatch, allowComments, blameEnabled, chosenFrom, chosenTo, folds, gapExpansion, marked, origins, rows, searchMatchIndices, searchTerm, selectedPosition, selection, startIndex, threadView, threadsAbove, tokens }: { split: boolean; activeSearchMatch: number; allowComments: boolean; blameEnabled: boolean; chosenFrom: number; chosenTo: number; folds: LineFolds; gapExpansion?: GapExpansion; marked: OriginMark | null; /** The sides whose line numbers show the origin of their lines. */ origins?: OriginSides; rows: GridRow[]; searchMatchIndices: ReadonlySet<number>; searchTerm: string; selectedPosition?: Position; selection: RowSelection; startIndex: number; threadView?: ThreadView; /** Comments are between the first row and the piece above. */ threadsAbove: boolean; tokens: DiffTokenStore }) {
  const t = useT()
  const splitNumber = (number: number | undefined, side: Side) => number === undefined ? '' : canShowOrigin(origins, side) ? originNumber(number, side, number, t) : number
  const cellTarget = (number: number | undefined, side: Side) => number !== undefined && canShowOrigin(origins, side) ? originTarget(side, number) : undefined
  // An unchanged line has two numbers, and one origin: that of the new side, as its blame.
  const unifiedNumber = (line: ParsedLine, number: number | undefined, second = false) => {
    const side = line.kind === 'remove' ? 'old' : 'new'
    const own = side === 'old' ? line.oldLine : line.newLine
    return canShowOrigin(origins, side) && number !== undefined && own !== undefined
      ? originNumber(number, side, own, t, { className: styles.diffNumber, marked: isMarked(marked, side, own), second })
      : <span className={styles.diffNumber} data-diff-number="">{number}</span>
  }
  const cell = (shownLine: ParsedLine | undefined, side: Side, lineIndex: number | undefined, above: readonly (GridRow | undefined)[]) => {
    // A side folded away is left empty, while the line paired with it is still shown.
    const line = lineIndex !== undefined && folds.hidden.has(lineIndex) ? undefined : shownLine
    // Context rows offer one comment action, on the new side, with both line numbers.
    const showAction = line && allowComments && (line.kind !== 'context' || side === 'new')
    const position = showAction ? linePosition(line) : undefined
    const number = side === 'old' ? line?.oldLine : line?.newLine
    const kind = !line ? 'empty' : line.kind
    const label = side === 'old' && line?.kind === 'remove'
      ? t('review.diff.commentOnOldLine', { path: line.oldPath, line: String(line.oldLine) })
      : line ? t('review.diff.commentOnLine', { path: line.newPath, line: String(line.newLine ?? line.oldLine) }) : ''
    const chosen = allowComments && lineIndex !== undefined && chosenFrom >= 0 && lineIndex >= chosenFrom && lineIndex <= chosenTo
    return <>
      {blameEnabled ? <BlameCell above={above.map((row) => blamePlace(row, side, folds))} line={number} side={side} /> : null}
      <span className={styles.splitNumber} data-split-number="" data-kind={kind} data-line-index={line ? lineIndex : undefined} data-marked={isMarked(marked, side, number) ? 'true' : undefined} data-range={chosen ? 'true' : undefined} data-side={side} {...cellTarget(number, side)}>
        {splitNumber(number, side)}
        {line && lineIndex !== undefined && (line.kind !== 'context' || side === 'new') ? foldToggle(lineIndex, folds, t) : null}
        {position && lineIndex !== undefined ? lineAction(lineIndex, label, selection, t) : null}
      </span>
      <span className={styles.splitCode} data-split-code="" data-kind={kind} data-search-match={lineIndex !== undefined && searchMatchIndices.has(lineIndex) ? 'true' : undefined}>{line && lineIndex !== undefined ? <TokenCode store={tokens} index={lineIndex - startIndex} text={line.text} query={searchTerm} /> : ''}{lineEnding(line, t)}{line && lineIndex !== undefined && (line.kind !== 'context' || side === 'new') ? foldSummary(lineIndex, folds, t) : null}</span>
    </>
  }
  const unified = (line: ParsedLine, code: React.ReactNode, above: readonly (BlamePlace | undefined)[], index?: number) => <>
    {blameEnabled ? <BlameCell above={above} line={line.kind === 'remove' ? line.oldLine : line.newLine} side={line.kind === 'remove' ? 'old' : 'new'} /> : null}
    <span className={styles.diffGutter} data-diff-gutter="">
      {unifiedNumber(line, line.oldLine, line.kind !== 'remove')}
      {unifiedNumber(line, line.newLine)}
      {index !== undefined ? foldToggle(index, folds, t) : null}
      {allowComments && index !== undefined && linePosition(line) ? lineAction(index, t('review.diff.commentOnLine', { path: line.newPath, line: String(line.newLine ?? line.oldLine) }), selection, t) : null}
    </span>
    <span className={styles.diffCode} data-diff-code=""><span className={styles.diffPrefix}>{line.prefix}</span> {code}{lineEnding(line, t)}{index !== undefined ? foldSummary(index, folds, t) : null}</span>
  </>
  // Opened unchanged lines: the same text on both sides, outside paging and search.
  const openedRows = (opened: OpenedLine[], openedTokens: SyntaxToken[][]) => opened.map(({ line, newLine }, index) => {
    const code = line ? renderCode(openedTokens[index] ?? [{ text: line.text }], '') : null
    const above = (side: Side) => {
      const places: BlamePlace[] = []
      for (const other of [opened[index - 1]?.line, opened[index - 2]?.line]) {
        const number = side === 'old' ? other?.oldLine : other?.newLine
        // Comments between two lines end the run, as between the rows of a hunk.
        if (number === undefined || lineHasThreads(other, threadView)) break
        places.push({ line: number, side })
      }
      return places
    }
    return <Fragment key={`opened-${newLine}`}>
      {line ? <CodeGrid layout={split ? "split" : "unified"} data-kind="context" data-file-anchor={line.newLine} data-opened="" data-testid="diff-opened-line" {...(!split && line.newLine !== undefined && canShowOrigin(origins, 'new') ? originTarget('new', line.newLine) : undefined)}>
        {split ? <>
        {blameEnabled ? <BlameCell above={above('old')} line={line.oldLine} side="old" /> : null}
        <span className={styles.splitNumber} data-split-number="" data-kind="context" data-marked={isMarked(marked, 'old', line.oldLine) ? 'true' : undefined} data-side="old" {...cellTarget(line.oldLine, 'old')}>{splitNumber(line.oldLine, 'old')}</span>
        <span className={styles.splitCode} data-split-code="" data-kind="context">{code}</span>
        {blameEnabled ? <BlameCell above={above('new')} line={line.newLine} side="new" /> : null}
        <span className={styles.splitNumber} data-split-number="" data-kind="context" data-marked={isMarked(marked, 'new', line.newLine) ? 'true' : undefined} data-side="new" {...cellTarget(line.newLine, 'new')}>{splitNumber(line.newLine, 'new')}</span>
        <span className={styles.splitCode} data-split-code="" data-kind="context">{code}</span>
        </> : unified(line, code, above('new'))}
      </CodeGrid> : null}
      <LineThreads line={line ?? { newLine }} named={!line} view={threadView} />
    </Fragment>
  })
  const commented = threadView ? commentedLines(threadView) : []
  const gapRow = (gap: DiffGapInfo | undefined) => gap && gap.count > 0 ? <DiffGap commented={commented} expansion={gapExpansion} gap={gap} renderLines={openedRows} /> : null
  const threadsBelow = (row: GridRow) => row === rows[0].previous ? threadsAbove : rowHasThreads(row, threadView)
  // One element for all the rows, as in UnifiedRows.
  return <div>
    {rows.map((row) => {
      const selected = Boolean(selectedPosition && ((row.left && matchesPosition(row.left, selectedPosition)) || (row.right && matchesPosition(row.right, selectedPosition))))
      const activeSearch = row.leftIndex === activeSearchMatch || row.rightIndex === activeSearchMatch
      const hasSearchMatch = (row.leftIndex !== undefined && searchMatchIndices.has(row.leftIndex)) || (row.rightIndex !== undefined && searchMatchIndices.has(row.rightIndex))
      if (rowHidden(row, folds)) return <Fragment key={row.key}>{gapRow(row.after)}</Fragment>
      const above = blameEnabled ? rowsAbove(row, folds, threadsBelow) : []
      return <Fragment key={row.key}>
        {gapRow(row.gap)}
        <CodeGrid layout={split ? 'split' : 'unified'} data-window-row={row.leftIndex ?? row.rightIndex} data-line-index={split ? undefined : row.leftIndex} data-kind={split ? undefined : row.left?.kind} data-range={!split && allowComments && row.leftIndex !== undefined && chosenFrom >= 0 && row.leftIndex >= chosenFrom && row.leftIndex <= chosenTo ? 'true' : undefined} data-line-id={selected && selectedPosition ? positionLineId(selectedPosition) : undefined} data-search-active={activeSearch ? 'true' : undefined} data-search-match={hasSearchMatch ? 'true' : undefined} data-selected={selected ? 'true' : undefined} data-testid={split ? 'diff-split-row' : 'diff-line'} data-file-anchor={row.right?.newLine ?? row.left?.newLine} tabIndex={-1} {...rowTarget(row, origins)}>
          {split ? <>{cell(row.left, 'old', row.leftIndex, above)}{cell(row.right, 'new', row.rightIndex, above)}</>
            : unified(row.left!, <TokenCode store={tokens} index={row.leftIndex! - startIndex} text={row.left!.text} query={searchTerm} />, above.map((other) => blamePlace(other, 'unified', folds)), row.leftIndex)}
        </CodeGrid>
        {row.leftIndex !== undefined && folds.hidden.has(row.leftIndex) ? null : <LineThreads line={row.left} view={threadView} />}
        {row.right !== row.left && !(row.rightIndex !== undefined && folds.hidden.has(row.rightIndex)) ? <LineThreads line={row.right} view={threadView} /> : null}
        {gapRow(row.after)}
      </Fragment>
    })}
  </div>
})

const lineEndingClass = `${styles.lineEnding} ${textClass('meta', { line: 'inherit', tone: 'muted' })}`
const lineActionClass = `${styles.diffAction} ${textClass('lead', { weight: 'heavy', line: 16 })}`
