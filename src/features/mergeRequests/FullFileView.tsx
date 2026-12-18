import { scrollController } from '../../ui/scrollController'
import { useScrollElement } from '../../ui/useScrollElement'
import { Button } from '../../ui/Button'
import { Surface } from '../../ui/Surface'
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { MarkdownBody } from '../../components/MarkdownBody'
import { useT } from '../../i18n/useT'
import { isHtmlFilePath } from '../../lib/htmlFiles'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { TokenCode } from './TokenCode'
import { useDiffTokenStore } from './useDiffTokens'
import { BlameCell } from './BlamePanel'
import grid from './CodeGrid.module.css'
import { CodeGrid } from './CodeGrid'
import { ChangeMarker } from './ChangeMarker'
import markerStyles from './ChangeMarker.module.css'
import { WindowedList } from '../../components/WindowedList'
import { splitFileLines, type ParsedLine } from './diffParser'
import { diffLineId, firstVisibleFileLine, scrollNearestBy } from './diffShared'
import shared from './diffShared.module.css'
import styles from './FullFileView.module.css'
import { foldSummary, foldToggle } from './LineFold'
import { StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { foldRanges, useLineFolds } from './lineFolds'
import { annotateFullFile, type FullFileDiffAnnotations, type RemovedFileLines } from './fullFileAnnotations'

// Rendered Markdown without diff marks still labels its blocks with their source lines, so switching views keeps the place.
const NO_FILE_ANNOTATIONS: FullFileDiffAnnotations = { addedLines: new Set(), consistent: true, removedByAnchor: new Map() }

function RemovedFullFileLines({ blameEnabled = false, item }: { blameEnabled?: boolean; item: RemovedFileLines }) {
  const t = useT()
  const label = item.oldStart === item.oldEnd ? String(item.oldStart) : t('review.lineRange', { start: String(item.oldStart), end: String(item.oldEnd) })
  const deletion = <Surface divider="left" lineTone="error" lineWidth={3} aria-label={t('review.fullFile.removedLines', { lines: label })} className={grid.deletion} data-file-anchor={item.anchorLine} data-window-row={-item.oldStart} tabIndex={-1} data-testid="file-deletion">
    <ChangeMarker firstLine={item.oldStart} kind="remove" lastLine={item.oldEnd} title={t('review.fullFile.removedTitle', { lines: label })} />
    <pre className={removedCodeClass}>{item.text}</pre>
  </Surface>
  // Keep the blame and line-number gutters continuous so removed code lines up with the file's code column.
  return blameEnabled
    ? <div className={grid.removedRow}><span className={grid.blameCell} data-blame-cell="" /><Surface divider="right" className={grid.numberRoom} />{deletion}</div>
    : deletion
}

/**
 * The file's own HTML in a sandbox without scripts, same-origin access, forms or navigation of the app.
 * The frame also keeps the app's CSP, so remote images, stylesheets and scripts are not loaded.
 */
function HtmlPreview({ content, title }: { content: string; title: string }) {
  return <iframe className={styles.html} sandbox="" srcDoc={content} title={title} />
}

/** The line number, then the fold toggle. */
const codeClass = `${textClass('code')} ${grid.fileCode}`

export function FullFileView({ blameEnabled = false, content, diffLines, language, loading, onShowSourceChange, path, showSource: chosenSource, targetLine, targetTop, wrap = true }: { blameEnabled?: boolean; /** Whether a Markdown or HTML file shows its source, when the choice is held by the caller. */ showSource?: boolean; onShowSourceChange?: (source: boolean) => void; content?: string | null; diffLines?: ParsedLine[]; language: string | null; loading: boolean; path?: string | null; targetLine?: number; /** Where on screen `targetLine` is put, as it was in the view switched from; centred without it. */ targetTop?: number; /** Long lines wrap; otherwise the code scrolls sideways under the line numbers, as in the diff. */ wrap?: boolean }) {
  const t = useT()
  const scroll = useScrollElement()
  const lines = useMemo(() => content === null || content === undefined ? [] : splitFileLines(content), [content])
  const contentKey = content ?? '__missing__'
  const markdown = isMarkdownFilePath(path)
  const html = isHtmlFilePath(path)
  const renderable = markdown || html
  const annotations = useMemo(() => content !== null && content !== undefined && diffLines && diffLines.length ? annotateFullFile(diffLines, content) : null, [content, diffLines])
  const changeMarkers = annotations?.consistent ? annotations : null
  const [ownSource, setOwnSource] = useState(false)
  const showSource = chosenSource ?? ownSource
  const setShowSource = onShowSourceChange ?? setOwnSource
  const rootRef = useRef<HTMLDivElement>(null)
  const lastPositioned = useRef<{ content: string | null | undefined; line: number; source: boolean } | null>(null)
  // The line shown at the top when the Markdown source/render toggle was used, kept at that place after the switch.
  const keepVisible = useRef<{ line: number; top: number } | null>(null)
  const lineFoldRanges = useMemo(() => foldRanges(lines, markdown), [lines, markdown])
  const folds = useLineFolds(lineFoldRanges, `${path ?? ''}\0${contentKey}`, useMemo(() => targetLine ? [targetLine - 1] : [], [targetLine]))
  const sourceLines = useMemo(() => renderable && !showSource ? [] : lines.map(text => ({ kind: 'context' as const, text })), [lines, renderable, showSource])
  const visibleTokens = useDiffTokenStore(sourceLines, language, sourceLines.length > 0)
  const oldLines = useMemo(() => {
    const mapping = new Map<number, number>()
    for (const line of diffLines ?? []) {
      if (line.newLine && line.oldLine) mapping.set(line.newLine, line.oldLine)
    }
    return mapping
  }, [diffLines])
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
        rows.set(-removed.oldStart, Array.from({ length: removed.oldEnd - removed.oldStart + 1 }, (_, n) => diffLineId(path ?? '', 'old', removed.oldStart + n)))
      }
    }
    return { start, lines: count, rows }
  }), [lines.length, folds.hidden, path, oldLines, changeMarkers])

  useLayoutEffect(() => {
    const kept = keepVisible.current
    if (!kept || !rootRef.current) return
    keepVisible.current = null
    // Takes the place of the move to `targetLine` below, which would undo it.
    if (targetLine) lastPositioned.current = { content, line: targetLine, source: showSource }
    const host = scroll?.current
    if (showSource && host) {
      scrollController(host).reveal(diffLineId(path ?? '', 'new', kept.line), { offset: kept.top - host.getBoundingClientRect().top })
      return
    }
    const target = nearestFileLine(rootRef.current, kept.line)
    if (target) scrollNearestBy(scroll?.current, target, target.getBoundingClientRect().top - kept.top)
  }, [content, path, scroll, showSource, targetLine])

  useLayoutEffect(() => {
    if (!content || !targetLine || !rootRef.current) return
    const previous = lastPositioned.current
    if (previous?.content === content && previous.line === targetLine && previous.source === showSource) return
    const host = scroll?.current
    if (host && (!renderable || showSource) && targetLine <= lines.length) {
      lastPositioned.current = { content, line: targetLine, source: showSource }
      scrollController(host).reveal(diffLineId(path ?? '', 'new', targetLine), targetTop === undefined
        ? { align: 'center' } : { offset: targetTop - host.getBoundingClientRect().top })
      return
    }
    const candidates = Array.from(rootRef.current.querySelectorAll<HTMLElement>('[data-file-line], [data-file-anchor], [data-source-start]'))
    const rank = (element: HTMLElement): number => {
      const exactLine = Number(element.dataset.fileLine)
      const removalAnchor = Number(element.dataset.fileAnchor)
      if (exactLine === targetLine || removalAnchor === targetLine) return 0
      const start = Number(element.dataset.sourceStart)
      const end = Number(element.dataset.sourceEnd)
      if (start > 0 && end >= start && start <= targetLine && targetLine <= end) return (end - start + 1) / 1000
      const nearest = exactLine || removalAnchor || start
      return nearest > 0 ? 1 + Math.abs(nearest - targetLine) : Number.POSITIVE_INFINITY
    }
    const target = candidates.reduce<HTMLElement | null>((best, element) => !best || rank(element) < rank(best) ? element : best, null)
    if (target) {
      lastPositioned.current = { content, line: targetLine, source: showSource }
      if (targetTop !== undefined) scrollNearestBy(scroll?.current, target, target.getBoundingClientRect().top - targetTop)
      else target.scrollIntoView?.({ behavior: 'auto', block: 'center' })
    }
  }, [content, lines.length, path, renderable, scroll, showSource, targetLine, targetTop])

  const toggleSource = () => {
    const root = rootRef.current
    const visible = root ? firstVisibleFileLine(root, Math.max(0, root.getBoundingClientRect().top)) : null
    keepVisible.current = visible
    setShowSource(!showSource)
  }

  if (loading) return <StatusText className={styles.message}>{t('review.fullFile.loading')}</StatusText>
  if (content === null || content === undefined) return <StatusText className={styles.message}>{t('review.fullFile.notLoaded')}</StatusText>

  return <div className={blameEnabled ? grid.blame : undefined} ref={rootRef}>
    {renderable ? <Surface divider="bottom" className={styles.toolbar}>
      <Button aria-label={html ? (showSource ? t('review.fullFile.renderHtml') : t('review.fullFile.showHtmlSource')) : showSource ? t('review.fullFile.renderMarkdown') : t('review.fullFile.showMarkdownSource')} onClick={toggleSource} kind="secondary">{showSource ? t(html ? 'review.fullFile.html' : 'review.fullFile.markdown') : t('review.fullFile.source')}</Button>
    </Surface> : null}
    {annotations && !annotations.consistent ? <StatusText as="span" className={styles.notice} role="status" size="sm" tone="warning">{t('review.fullFile.inconsistent')}</StatusText> : null}
    {!content ? <StatusText className={styles.message}>{t('review.fullFile.empty')}</StatusText>
      : html && !showSource ? <HtmlPreview content={content} title={t('review.fullFile.htmlPreview')} />
      : markdown && !showSource ? <div aria-label={t('review.fullFile.markdownPreview')} className={`${styles.markdown} ${markerStyles.reviewMarkers}`}><MarkdownBody body={content} renderBlame={blameEnabled ? (line) => <BlameCell line={line} side="new" /> : undefined} review={changeMarkers ?? NO_FILE_ANNOTATIONS} size="body1" /></div>
        : <>
          <div className={[shared.syntax, grid.folds, grid.lines, !wrap && grid.unwrapped, !wrap && blameEnabled && grid.besideBlame].filter(Boolean).join(' ')} data-testid="file-lines"><WindowedList className={grid.fileRows} items={items} heights={items.map(item => item.rows.size * 24)} keep={[]}>
          {i => {
            const { start, lines: count } = items[i]
            return <>{lines.slice(start, start + count).map((line, index) => {
                const fileLine = start + index + 1
                if (folds.hidden.has(fileLine - 1)) return null
                const additions = changeMarkers?.addedLines.has(fileLine)
                return <Fragment key={fileLine}>
                  {(changeMarkers?.removedByAnchor.get(fileLine) ?? []).map((item, removedIndex) => <RemovedFullFileLines blameEnabled={blameEnabled} item={item} key={`${item.oldStart}:${removedIndex}`} />)}
                  <CodeGrid layout="file" data-change={additions ? 'add' : undefined} data-file-line={fileLine} data-window-row={fileLine} tabIndex={-1} data-testid="file-line">{blameEnabled ? <BlameCell line={fileLine} side="new" /> : null}<Surface renderAs="span" divider="right" data-file-number="" className={`${textClass('code', { tone: 'muted' })} ${grid.fileNumber}`}>{fileLine}{foldToggle(fileLine - 1, folds, t)}</Surface><span className={codeClass} data-file-code=""><TokenCode store={visibleTokens} index={start + index} text={line} />{foldSummary(fileLine - 1, folds, t)}</span></CodeGrid>
                </Fragment>
              })}
          {i === items.length - 1 ? (changeMarkers?.removedByAnchor.get(lines.length + 1) ?? []).map((item, index) => <RemovedFullFileLines blameEnabled={blameEnabled} item={item} key={`last:${item.oldStart}:${index}`} />) : null}
            </>
          }}
          </WindowedList></div>
        </>}
  </div>
}

/** The whole-file line, or the rendered block holding it, closest to `line`. */
function nearestFileLine(root: HTMLElement, line: number): HTMLElement | null {
  let best: HTMLElement | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  let bestSpan = Number.POSITIVE_INFINITY
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('[data-file-line], [data-source-start]'))) {
    const start = Number(node.dataset.fileLine ?? node.dataset.sourceStart)
    const end = Number(node.dataset.fileLine ?? node.dataset.sourceEnd) || start
    const distance = line < start ? start - line : line > end ? line - end : 0
    // The innermost rendered block holding the line, not the list or quote around it.
    if (distance < bestDistance || (distance === bestDistance && end - start < bestSpan)) { best = node; bestDistance = distance; bestSpan = end - start }
  }
  return best
}

const removedCodeClass = `${textClass('code', { weight: 'regular', line: 24 })} ${grid.removedCode}`
