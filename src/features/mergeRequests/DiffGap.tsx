import { ActionLink } from '../../ui/TextLink'
import grid from './CodeGrid.module.css'
import UnfoldMoreRoundedIcon from '../../ui/icons/UnfoldMoreRounded'
import { useMemo, type ReactNode } from 'react'

import { useDiffTokens } from './useDiffTokens'
import type { SyntaxToken } from '../../lib/syntaxHighlight'
import type { FileQuery } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { ParsedLine } from './diffParser'
import { GAP_STEP, gapLines, gapParts, type DiffGapInfo } from './diffGaps'
import { useT } from '../../i18n/useT'
import { textClass } from '../../ui/textClass'

export interface GapExpansion {
  /** Hidden lines shown so far, by gap. */
  shown: ReadonlyMap<string, number>
  onExpand: (key: string, shown: number) => void
  /** The file as the diff's new side has it, when it is already loaded. */
  content?: string
  /** Otherwise the file is read on demand, sharing the cache of the whole-file view. */
  query?: FileQuery | null
  sessionId?: string | null
  language: string | null
}

/** An opened line, or only its number where a comment is on a line that could not be read. */
export interface OpenedLine { newLine: number; line?: ParsedLine }

type RenderLines = (lines: OpenedLine[], tokens: SyntaxToken[][]) => ReactNode

const NO_LINES: ParsedLine[] = []

/**
 * The 「変更のないn行」 row. When the file can be read it opens the hidden lines,
 * keeping the row for the rest when the gap is longer than one step. The lines
 * around a commented one are always open.
 */
export function DiffGap({ commented, expansion, gap, renderLines }: { /** New-side numbers of the lines that hold comments. */ commented: number[]; expansion?: GapExpansion; gap: DiffGapInfo; renderLines: RenderLines }) {
  const parts = gapParts(gap, commented)
  const start = gap.start?.newLine ?? 0
  // A gap opened before a comment came into it stays open on both sides of the comment.
  const opened = expansion?.shown.get(String(start)) ?? 0
  return <>{parts.map((part) => {
    const at = part.gap.start?.newLine ?? 0
    return <GapPart commented={part.commented} expansion={expansion} gap={part.gap} key={at} lengthKnown={parts.length > 1} renderLines={renderLines} shown={Math.max(expansion?.shown.get(String(at)) ?? 0, opened - (at - start))} />
  })}</>
}

function GapPart({ commented, expansion, gap, lengthKnown, renderLines, shown }: { commented: number[]; expansion?: GapExpansion; gap: DiffGapInfo; /** The file is read anyway, for a comment in the same gap. */ lengthKnown: boolean; renderLines: RenderLines; shown: number }) {
  const t = useT()
  const start = gap.start?.newLine
  const open = commented.length > 0
  const readable = Boolean(expansion && start !== undefined && (expansion.content !== undefined || (expansion.query && expansion.sessionId)))
  if (!open && !readable) return gap.toEnd ? null : <div aria-hidden className={gapClass}><span>{t('review.gap.unchanged', { count: gap.count })}</span></div>
  // Never more than the part has, so that what opens before a comment does not count for the lines after it.
  const expand = () => expansion?.onExpand(String(start), Math.min(gap.count, shown + GAP_STEP))
  if (!open && shown <= 0 && !(gap.toEnd && (lengthKnown || expansion?.content !== undefined))) return <GapButton count={gap.count} onClick={expand} />
  const lines = { commented, gap, language: expansion?.language ?? null, onMore: expand, renderLines, shown: open ? gap.count : Math.max(0, shown) }
  if (!readable || expansion?.content !== undefined) return <GapLines content={readable ? expansion?.content : undefined} {...lines} />
  return <FetchedGapLines query={expansion!.query!} sessionId={expansion!.sessionId!} {...lines} />
}

function GapButton({ count, error, onClick }: { count: number; error?: string; onClick: () => void }) {
  const t = useT()
  return <div className={gapClass}>
    <ActionLink aria-label={count === Infinity ? t('review.gap.showAfter') : t('review.gap.show', { count })} onClick={onClick} title={t('review.gap.showTitle')}><UnfoldMoreRoundedIcon aria-hidden /><span>{count === Infinity ? t('review.gap.after') : t('review.gap.unchanged', { count })}</span></ActionLink>
    {error ? <span className={grid.diffGapError} role="status">{error}</span> : null}
  </div>
}

interface GapLinesProps { commented: number[]; gap: DiffGapInfo; language: string | null; onMore: () => void; renderLines: RenderLines; shown: number }

function FetchedGapLines({ query, sessionId, ...rest }: GapLinesProps & { query: FileQuery; sessionId: string }) {
  const result = useGitLabQuery<FileQuery>(sessionId, query)
  return <GapLines content={result.data?.content} onRetry={result.error ? result.refresh : undefined} reading={!result.error} {...rest} />
}

/** Opened lines, or why there are none. One component for both, so a comment keeps its place and focus while its lines are read. */
function GapLines({ commented, content, gap, language, onMore, onRetry, reading = false, renderLines, shown }: GapLinesProps & { content?: string; onRetry?: () => void; reading?: boolean }) {
  const t = useT()
  const { count, newPath, oldPath, toEnd } = gap
  // The gap is rebuilt on every render, so memoize on its values.
  const besideLine = gap.beside?.newLine
  const besideText = gap.beside?.text
  const startNew = gap.start?.newLine
  const startOld = gap.start?.oldLine
  const read = useMemo(() => content === undefined ? null : gapLines(content, {
    beside: besideLine === undefined || besideText === undefined ? undefined : { newLine: besideLine, text: besideText },
    count,
    newPath,
    oldPath,
    start: startNew === undefined || startOld === undefined ? undefined : { newLine: startNew, oldLine: startOld },
    toEnd,
  }, shown), [besideLine, besideText, content, count, newPath, oldPath, shown, startNew, startOld, toEnd])
  const lines = read?.lines ?? NO_LINES
  const tokens = useDiffTokens(lines, language, lines.length > 0)
  const opened: OpenedLine[] = lines.map((line) => ({ line, newLine: line.newLine! }))
  for (const newLine of commented) if (!opened.some((line) => line.newLine === newLine)) opened.push({ newLine })
  const label = count === Infinity ? t('review.gap.after') : t('review.gap.unchanged', { count })
  // The rest of a file that was not asked for says nothing until it can be offered.
  const status = read || shown === 0 ? null
    : onRetry && content === undefined ? <GapButton count={count} error={t('review.gap.fetchError')} onClick={onRetry} />
      : reading && content === undefined ? <div className={gapClass} role="status"><span>{count === Infinity ? t('review.gap.loadingAfter') : t('review.gap.loading', { count })}</span></div>
        : content === undefined ? <div aria-hidden className={gapClass}><span>{label}</span></div>
          : <div className={gapClass}><span>{label}</span><span className={grid.diffGapError} role="status">{t('review.gap.mismatch')}</span></div>
  return <>
    {status}
    {renderLines(opened, tokens)}
    {read && read.count > lines.length ? <GapButton count={read.count - lines.length} onClick={onMore} /> : null}
  </>
}

const gapClass = `${grid.diffGap} ${textClass('meta', { line: 24 })}`
