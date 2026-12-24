import { syntaxColors } from '../../components/syntaxColors'
import { scrollController } from '../../ui/scrollController'
import { useScrollElement } from '../../ui/useScrollElement'
import { Button } from '../../ui/Button'
import { Surface } from '../../ui/Surface'
import { Fragment, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { MarkdownBody } from '../../components/MarkdownBody'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { markdownBody } from '../../components/markdownTypography'
import { useT } from '../../i18n/useT'
import { RepositoryMedia } from '../../components/RepositoryMedia'
import { HtmlPreview } from '../../components/HtmlPreview'
import { useMarkdownLinks } from '../../components/markdownLinksContext'
import { renderedFileKind } from '../../lib/renderedFiles'
import { TokenCode } from './TokenCode'
import { useDiffTokenStore } from './useDiffTokens'
import { BlameCell, type BlamePlace } from './BlamePanel'
import grid from './CodeGrid.module.css'
import { CodeGrid } from './CodeGrid'
import { ChangeMarker } from './ChangeMarker'
import { MarkdownChange } from './MarkdownChange'
import { markdownReview } from './markdownDiff'
import { WindowedList } from '../../components/WindowedList'
import { splitFileLines, type ParsedLine } from './diffParser'
import type { FindMatch } from './diffFind'
import { diffLineId, renderCode } from './diffShared'
import { firstVisibleFileLine, registerMarkdownBlocks, revealMarkdown } from './diffPositions'
import styles from './FullFileView.module.css'
import { foldSummary, foldToggle } from './LineFold'
import { StatusText } from '../../ui/Text'
import { cssVars } from '../../ui/cssVars'
import { textClass } from '../../ui/textClass'
import { foldRanges, useLineFolds } from './lineFolds'
import { holdsLine } from './lineGroup'
import { originNumber } from './LineNumber'
import { canShowOrigin, LineOriginContext, originTarget } from './lineOriginTarget'
import { annotateFullFile, type RemovedFileLines } from './fullFileAnnotations'
import type { ChangeBand, MarkdownReview } from '../../lib/markdownReview'
import type { MarkdownRepositoryFile } from '../../lib/markdownLinks'

// Rendered Markdown without diff marks still labels its blocks with their source lines, so switching views keeps the place.
const NO_CHANGES: MarkdownReview = { changes: [], oldBody: '' }

/** The blocks of a change keep the type of the text around them. */
const markdownChange = (blameEnabled: boolean) => (change: ChangeBand, children: ReactNode) =>
  <MarkdownChange {...change} blame={!blameEnabled ? undefined : change.kind === 'add' ? 'blocks' : 'first'}><div className={markdownBody('body1')}>{children}</div></MarkdownChange>
const plainChange = markdownChange(false)
const blamedChange = markdownChange(true)
const blockBlame = (line: number, above: readonly number[]) => <BlameCell above={above.map((line) => ({ line, side: 'new' }))} block line={line} side="new" />

function RemovedFullFileLines({ activeLine, blameEnabled = false, item, searchTerm }: { /** The old line the search is at. */ activeLine?: number; blameEnabled?: boolean; item: RemovedFileLines; searchTerm: string }) {
  const t = useT()
  const origin = useContext(LineOriginContext)
  const label = item.oldStart === item.oldEnd ? String(item.oldStart) : t('review.lineRange', { start: String(item.oldStart), end: String(item.oldEnd) })
  const texts = item.text.split('\n')
  const found = (text: string, index: number) => {
    const line = item.oldStart + index
    return <span data-search-active={line === activeLine || undefined} data-window-row={-line} tabIndex={-1}>{renderCode([{ text }], searchTerm)}</span>
  }
  const deletion = <Surface divider="left" lineTone="error" lineWidth={3} aria-label={t('review.fullFile.removedLines', { lines: label })} className={grid.deletion} data-file-anchor={item.anchorLine} data-window-row={searchTerm ? undefined : -item.oldStart} tabIndex={-1} data-testid="file-deletion" {...(canShowOrigin(origin?.sides, 'old') ? originTarget('old', item.oldStart, item.oldEnd) : undefined)}>
    <ChangeMarker firstLine={item.oldStart} kind="remove" lastLine={item.oldEnd} title={t('review.fullFile.removedTitle', { lines: label })} />
    {blameEnabled
      ? texts.map((text, index) => <pre className={removedCodeClass} key={item.oldStart + index}>{searchTerm ? found(text, index) : text}</pre>)
      : <pre className={removedCodeClass}>{searchTerm ? texts.map((text, index) => <Fragment key={item.oldStart + index}>{index > 0 ? '\n' : null}{found(text, index)}</Fragment>) : item.text}</pre>}
  </Surface>
  // Beside Blame each removed line is a row of its own, under the row of the marker, with the commit that wrote it.
  // The gutters stay continuous, so removed code lines up with the file's code column.
  return blameEnabled
    ? <div className={grid.removedRow} style={cssVars({ '--rows': texts.length + 1 })}>
      <span className={grid.blameCell} data-blame-cell="" />
      {texts.map((_, index) => <BlameCell above={[index - 1, index - 2].map((at) => at < 0 ? undefined : { line: item.oldStart + at, side: 'old' })} key={item.oldStart + index} line={item.oldStart + index} side="old" />)}
      <Surface divider="right" className={grid.numberRoom} />
      {deletion}
    </div>
    : deletion
}

/** What the button between a file's rendered and source forms says. */
const SOURCE_TOGGLE = {
  html: { render: 'review.fullFile.renderHtml', rendered: 'review.fullFile.html', showSource: 'review.fullFile.showHtmlSource' },
  markdown: { render: 'review.fullFile.renderMarkdown', rendered: 'review.fullFile.markdown', showSource: 'review.fullFile.showMarkdownSource' },
  svg: { render: 'review.fullFile.renderImage', rendered: 'review.fullFile.image', showSource: 'review.fullFile.showImageSource' },
} as const

/** The line number, then the fold toggle. */
const codeClass = `${textClass('code')} ${grid.fileCode}`

export function FullFileView({ activeMatch = null, blameEnabled = false, content, diffLines, language, loading, oldRepository, onShowSourceChange, path, searching = false, searchTerm = '', showSource: chosenSource, targetLine, targetTop, wrap = true }: { /** The found line the search is at. */ activeMatch?: FindMatch | null; blameEnabled?: boolean; /** Text is being searched for, so a rendered form gives way to its source. */ searching?: boolean; /** Marked in the lines. */ searchTerm?: string; /** Whether a Markdown, HTML or SVG file shows its source, when the choice is held by the caller. */ showSource?: boolean; onShowSourceChange?: (source: boolean) => void; content?: string | null; diffLines?: ParsedLine[]; language: string | null; loading: boolean; /** The version before the change, for the links and images of removed text. */ oldRepository?: MarkdownRepositoryFile; path?: string | null; targetLine?: number; /** Where on screen `targetLine` is put, as it was in the view switched from; centred without it. */ targetTop?: number; /** Long lines wrap; otherwise the code scrolls sideways under the line numbers, as in the diff. */ wrap?: boolean }) {
  const t = useT()
  const origin = useContext(LineOriginContext)
  const marked = origin?.marked?.side === 'new' ? origin.marked.range : null
  const scroll = useScrollElement()
  const lines = useMemo(() => content === null || content === undefined ? [] : splitFileLines(content), [content])
  const contentKey = content ?? '__missing__'
  const kind = renderedFileKind(path)
  const { repository } = useMarkdownLinks()
  const markdown = kind === 'markdown'
  const html = kind === 'html'
  const svg = kind === 'svg' && repository !== undefined
  const renderable = markdown || html || svg
  const annotations = useMemo(() => content !== null && content !== undefined && diffLines && diffLines.length ? annotateFullFile(diffLines, content) : null, [content, diffLines])
  const changeMarkers = annotations?.consistent ? annotations : null
  const [ownSource, setOwnSource] = useState(false)
  const showSource = searching || (chosenSource ?? ownSource)
  const renderedMarkdown = markdown && !showSource
  // Null when the file is not the one the diff was made from.
  const review = useMemo(() => renderedMarkdown && content && diffLines?.length ? markdownReview(diffLines, content) : NO_CHANGES, [content, diffLines, renderedMarkdown])
  const setShowSource = onShowSourceChange ?? setOwnSource
  const rootRef = useRef<HTMLDivElement>(null)
  const lastPositioned = useRef<{ content: string | null | undefined; line: number; source: boolean } | null>(null)
  // The line shown at the top when the Markdown source/render toggle was used, kept at that place after the switch.
  const keepVisible = useRef<{ line: number; top: number } | null>(null)
  const lineFoldRanges = useMemo(() => foldRanges(lines, markdown), [lines, markdown])
  const foundAt = activeMatch?.at
  const folds = useLineFolds(lineFoldRanges, `${path ?? ''}\0${contentKey}`, useMemo(() => [targetLine, foundAt].flatMap((line) => line ? [line - 1] : []), [foundAt, targetLine]))
  const sourceLines = useMemo(() => renderable && !showSource ? [] : lines.map(text => ({ kind: 'context' as const, text })), [lines, renderable, showSource])
  const visibleTokens = useDiffTokenStore(sourceLines, language, sourceLines.length > 0)
  const oldLines = useMemo(() => {
    const mapping = new Map<number, number>()
    for (const line of diffLines ?? []) {
      if (line.newLine && line.oldLine) mapping.set(line.newLine, line.oldLine)
    }
    return mapping
  }, [diffLines])
  const searched = searchTerm !== ''
  const items = useMemo(() => Array.from({ length: Math.ceil(lines.length / 50) }, (_, i) => {
    const start = i * 50
    const count = Math.min(50, lines.length - start)
    const rows = new Map<number, string[]>()
    for (let j = start; j < start + count; j++) {
      if (folds.hidden.has(j)) continue
      const ids = [diffLineId(path ?? '', 'new', j + 1)]
      const old = oldLines.get(j + 1)
      if (old) ids.push(diffLineId(path ?? '', 'old', old))
      rows.set(j + 1, ids)
    }
    const lastAnchor = start + count === lines.length ? lines.length + 1 : start + count
    for (let anchor = start + 1; anchor <= lastAnchor; anchor++) {
      if (folds.hidden.has(anchor - 1)) continue
      for (const removed of changeMarkers?.removedByAnchor.get(anchor) ?? []) {
        const ids = Array.from({ length: removed.oldEnd - removed.oldStart + 1 }, (_, n) => diffLineId(path ?? '', 'old', removed.oldStart + n))
        // Removed lines share one row, and have one each only while they are searched, to scroll to the one found.
        if (searched) ids.forEach((id, n) => rows.set(-(removed.oldStart + n), [id]))
        else rows.set(-removed.oldStart, ids)
      }
    }
    return { start, lines: count, rows }
  }), [lines.length, folds.hidden, path, oldLines, changeMarkers, searched])

  useLayoutEffect(() => {
    const host = scroll?.current ?? rootRef.current?.closest<HTMLElement>('[data-scroll-area]')
    if (!content || !host) return
    const kept = keepVisible.current
    const previous = lastPositioned.current
    if (!kept && previous?.content === content && previous.line === targetLine && previous.source === showSource) return
    const line = kept?.line ?? targetLine
    if (!line) return
    keepVisible.current = null
    if (targetLine) lastPositioned.current = { content, line: targetLine, source: showSource }
    const offset = kept?.top ?? targetTop
    if (renderable && !showSource) {
      revealMarkdown(host, 'block', line, offset)
    } else if (lines.length) {
      scrollController(host).reveal(diffLineId(path ?? '', 'new', Math.min(line, lines.length)),
        offset === undefined ? { align: 'center' } : { offset })
    }
  }, [content, lines.length, path, renderable, scroll, showSource, targetLine, targetTop])

  const toggleSource = () => {
    const host = scroll?.current
    keepVisible.current = host ? firstVisibleFileLine(host) : null
    setShowSource(!showSource)
  }

  // Not text, so its lines are never read.
  if (kind === 'image' || kind === 'video') return <div className={styles.image}><RepositoryMedia file={repository} /></div>
  if (loading) return <StatusText className={styles.message}>{t('review.fullFile.loading')}</StatusText>
  if (content === null || content === undefined) return <StatusText className={styles.message}>{t('review.fullFile.notLoaded')}</StatusText>

  // The cells above a line's in the Blame column: the lines removed right before it, or the line before it that is not
  // folded away.
  const rightAbove = (line: number): BlamePlace | undefined => {
    const removed = changeMarkers?.removedByAnchor.get(line)?.at(-1)
    if (removed) return { line: removed.oldEnd, side: 'old' }
    let at = line - 1
    while (at > 0 && folds.hidden.has(at - 1)) at -= 1
    return at > 0 ? { line: at, side: 'new' } : undefined
  }
  const blamedAbove = (line: number) => {
    const nearest = rightAbove(line)
    if (nearest?.side !== 'old') return [nearest, nearest && rightAbove(nearest.line)]
    // Removed lines begin with the row of their marker, which has no blame.
    const first = changeMarkers?.removedByAnchor.get(line)?.at(-1)?.oldStart === nearest.line
    return [nearest, first ? undefined : { ...nearest, line: nearest.line - 1 }]
  }
  const foundNew = activeMatch?.side === 'new' ? activeMatch.line : undefined
  const foundOld = activeMatch?.side === 'old' ? activeMatch.line : undefined
  const labels = SOURCE_TOGGLE[html ? 'html' : svg ? 'svg' : 'markdown']
  return <div className={!blameEnabled ? undefined : renderedMarkdown ? grid.fragmentBlame : grid.blame} ref={rootRef}>
    {renderable && !searching ? <Surface divider="bottom" className={styles.toolbar}>
      <Button aria-label={t(showSource ? labels.render : labels.showSource)} onClick={toggleSource} variant="outline">{t(showSource ? labels.rendered : 'review.fullFile.source')}</Button>
    </Surface> : null}
    {annotations && (!annotations.consistent || !review) ? <StatusText as="span" className={styles.notice} role="status" size="sm" tone="warning">{t('review.fullFile.inconsistent')}</StatusText> : null}
    {!content ? <StatusText className={styles.message}>{t('review.fullFile.empty')}</StatusText>
      : svg && !showSource ? <div className={styles.image}><RepositoryMedia file={repository} /></div>
      : html && !showSource ? <HtmlPreview content={content} title={t('review.fullFile.htmlPreview')} />
      : renderedMarkdown ? <MarkdownLinkProvider oldRepository={oldRepository}><div aria-label={t('review.fullFile.markdownPreview')} className={styles.markdown}><MarkdownBody registerBlocks={nodes => {
        const host = scroll?.current ?? nodes[0]?.closest<HTMLElement>('[data-scroll-area]')
        if (host) return registerMarkdownBlocks(host, nodes)
      }} body={content} renderBlame={blameEnabled ? blockBlame : undefined} renderChange={blameEnabled ? blamedChange : plainChange} review={review ?? NO_CHANGES} size="body1" /></div></MarkdownLinkProvider>
        : <>
          <div className={[syntaxColors, grid.folds, grid.lines, !wrap && grid.unwrapped, !wrap && blameEnabled && grid.besideBlame].filter(Boolean).join(' ')} data-testid="file-lines"><WindowedList className={grid.fileRows} items={items} heights={items.map(item => item.rows.size * 24)} keep={[]}>
          {i => {
            const { start, lines: count } = items[i]
            return <>{lines.slice(start, start + count).map((line, index) => {
                const fileLine = start + index + 1
                if (folds.hidden.has(fileLine - 1)) return null
                const additions = changeMarkers?.addedLines.has(fileLine)
                return <Fragment key={fileLine}>
                  {(changeMarkers?.removedByAnchor.get(fileLine) ?? []).map((item, removedIndex) => <RemovedFullFileLines activeLine={foundOld} blameEnabled={blameEnabled} item={item} key={`${item.oldStart}:${removedIndex}`} searchTerm={searchTerm} />)}
                  <CodeGrid layout="file" data-change={additions ? 'add' : undefined} data-file-line={fileLine} data-search-active={fileLine === foundNew || undefined} data-window-row={fileLine} tabIndex={-1} data-testid="file-line" {...(origin ? originTarget('new', fileLine) : undefined)}>{blameEnabled ? <BlameCell above={blamedAbove(fileLine)} line={fileLine} side="new" /> : null}<Surface renderAs="span" divider="right" data-file-number="" data-marked={marked && holdsLine(marked, fileLine) ? 'true' : undefined} className={`${textClass('code', { tone: 'muted' })} ${grid.fileNumber}`}>{origin ? originNumber(fileLine, 'new', fileLine, t) : fileLine}{foldToggle(fileLine - 1, folds, t)}</Surface><span className={codeClass} data-file-code=""><TokenCode query={searchTerm} store={visibleTokens} index={start + index} text={line} />{foldSummary(fileLine - 1, folds, t)}</span></CodeGrid>
                </Fragment>
              })}
          {i === items.length - 1 ? (changeMarkers?.removedByAnchor.get(lines.length + 1) ?? []).map((item, index) => <RemovedFullFileLines activeLine={foundOld} blameEnabled={blameEnabled} item={item} key={`last:${item.oldStart}:${index}`} searchTerm={searchTerm} />) : null}
            </>
          }}
          </WindowedList></div>
        </>}
  </div>
}

const removedCodeClass = `${textClass('code', { weight: 'regular', line: 24 })} ${grid.removedCode}`
