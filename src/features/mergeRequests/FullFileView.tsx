import { Button } from '../../ui/Button'
import { hairline } from '../../ui/lines'
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { MockMarkdown } from '../../components/mock/MockMarkdown'
import { useT } from '../../i18n/useT'
import { isHtmlFilePath } from '../../lib/htmlFiles'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { highlightLines } from '../../lib/syntaxHighlight'
import { BlameCell } from './BlamePanel'
import blameStyles from './blameLines.module.css'
import { ChangeMarker } from './ChangeMarker'
import markerStyles from './ChangeMarker.module.css'
import { DiffScrollbar } from './DiffScrollbar'
import { PageControls } from './DiffPageControls'
import { splitFileLines, type ParsedLine } from './diffParser'
import { FILE_PAGE_SIZE, firstVisibleFileLine, renderCode, scrollNearestBy } from './diffShared'
import shared from './diffShared.module.css'
import styles from './FullFileView.module.css'
import { foldSummary, foldToggle } from './LineFold'
import foldStyles from './LineFold.module.css'
import { StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { foldRanges, useLineFolds } from './lineFolds'
import { annotateFullFile, filePageStart, type FullFileDiffAnnotations, type RemovedFileLines } from './fullFileAnnotations'

// Rendered Markdown without diff marks still labels its blocks with their source lines, so switching views keeps the place.
const NO_FILE_ANNOTATIONS: FullFileDiffAnnotations = { addedLines: new Set(), consistent: true, removedByAnchor: new Map() }

function RemovedFullFileLines({ blameEnabled = false, item }: { blameEnabled?: boolean; item: RemovedFileLines }) {
  const t = useT()
  const label = item.oldStart === item.oldEnd ? String(item.oldStart) : t('review.lineRange', { start: String(item.oldStart), end: String(item.oldEnd) })
  const deletion = <div aria-label={t('review.fullFile.removedLines', { lines: label })} className={deletionClass} data-file-anchor={item.anchorLine} data-testid="file-deletion">
    <ChangeMarker firstLine={item.oldStart} kind="remove" lastLine={item.oldEnd} title={t('review.fullFile.removedTitle', { lines: label })} />
    <pre className={removedCodeClass}>{item.text}</pre>
  </div>
  // Keep the blame and line-number gutters continuous so removed code lines up with the file's code column.
  return blameEnabled
    ? <div className={styles.removedRow}><span className="blame-cell" /><div className={numberRoomClass} />{deletion}</div>
    : deletion
}

/**
 * The file's own HTML in a sandbox without scripts, same-origin access, forms or navigation of the app.
 * The frame also keeps the app's CSP, so remote images, stylesheets and scripts are not loaded.
 */
function HtmlPreview({ content, title }: { content: string; title: string }) {
  return <iframe className={styles.html} sandbox="" srcDoc={content} title={title} />
}

const deletionClass = `${hairline('left', { tone: 'error', width: 3 })} ${styles.deletion}`
const numberRoomClass = `${hairline('right')} ${styles.numberRoom}`
/** The line number, then the fold toggle. */
const numberClass = `${hairline('right')} file-number ${textClass('code', { tone: 'muted' })} ${styles.number}`
const codeClass = `file-code ${textClass('code')} ${styles.code}`

export function FullFileView({ blameEnabled = false, content, diffLines, language, loading, onShowSourceChange, path, showSource: chosenSource, targetLine, targetTop, wrap = true }: { blameEnabled?: boolean; /** Whether a Markdown or HTML file shows its source, when the choice is held by the caller. */ showSource?: boolean; onShowSourceChange?: (source: boolean) => void; content?: string | null; diffLines?: ParsedLine[]; language: string | null; loading: boolean; path?: string | null; targetLine?: number; /** Where on screen `targetLine` is put, as it was in the view switched from; centred without it. */ targetTop?: number; /** Long lines wrap; otherwise the code scrolls sideways under the line numbers, as in the diff. */ wrap?: boolean }) {
  const t = useT()
  const linesRef = useRef<HTMLDivElement>(null)
  const lines = useMemo(() => content === null || content === undefined ? [] : splitFileLines(content), [content])
  const contentKey = content ?? '__missing__'
  const focus = targetLine ?? 0
  const markdown = isMarkdownFilePath(path)
  const html = isHtmlFilePath(path)
  const renderable = markdown || html
  const annotations = useMemo(() => content !== null && content !== undefined && diffLines && diffLines.length ? annotateFullFile(diffLines, content) : null, [content, diffLines])
  const changeMarkers = annotations?.consistent ? annotations : null
  const firstOffset = targetLine ? filePageStart(targetLine, lines.length, FILE_PAGE_SIZE) : 0
  const [filePaging, setFilePaging] = useState({ contentKey: '', focus: 0, offset: 0 })
  const [ownSource, setOwnSource] = useState(false)
  const showSource = chosenSource ?? ownSource
  const setShowSource = onShowSourceChange ?? setOwnSource
  const rootRef = useRef<HTMLDivElement>(null)
  const lastPositioned = useRef<{ content: string | null | undefined; line: number; source: boolean } | null>(null)
  // The line shown at the top when the Markdown source/render toggle was used, kept at that place after the switch.
  const keepVisible = useRef<{ line: number; top: number } | null>(null)
  const offset = filePaging.contentKey === contentKey && filePaging.focus === focus ? filePaging.offset : firstOffset
  const updateOffset = (update: (current: number) => number): void => {
    setFilePaging((current) => {
      const currentOffset = current.contentKey === contentKey && current.focus === focus ? current.offset : firstOffset
      return { contentKey, focus, offset: update(currentOffset) }
    })
  }
  const nextPage = () => updateOffset((current) => Math.min(current + FILE_PAGE_SIZE, Math.max(0, lines.length - 1)))
  const previousPage = () => updateOffset((current) => Math.max(0, current - FILE_PAGE_SIZE))
  // Turning the page from below its last line starts reading the new page at its top.
  const turnPageFromBottom = (turn: () => void) => {
    turn()
    rootRef.current?.scrollIntoView?.({ behavior: 'auto', block: 'start' })
  }
  const visibleLines = useMemo(() => lines.slice(offset, offset + FILE_PAGE_SIZE), [lines, offset])
  const lineFoldRanges = useMemo(() => foldRanges(lines, markdown), [lines, markdown])
  const folds = useLineFolds(lineFoldRanges, `${path ?? ''}\0${contentKey}`, useMemo(() => targetLine ? [targetLine - 1] : [], [targetLine]))
  const visibleTokens = useMemo(() => renderable && !showSource ? [] : highlightLines(visibleLines, language), [language, renderable, showSource, visibleLines])

  useLayoutEffect(() => {
    const kept = keepVisible.current
    if (!kept || !rootRef.current) return
    keepVisible.current = null
    // Takes the place of the move to `targetLine` below, which would undo it.
    if (targetLine) lastPositioned.current = { content, line: targetLine, source: showSource }
    const target = nearestFileLine(rootRef.current, kept.line)
    if (target) scrollNearestBy(target, target.getBoundingClientRect().top - kept.top)
  }, [content, offset, showSource, targetLine])

  useLayoutEffect(() => {
    if (!content || !targetLine || !rootRef.current) return
    const previous = lastPositioned.current
    if (previous?.content === content && previous.line === targetLine && previous.source === showSource) return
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
      if (targetTop !== undefined) scrollNearestBy(target, target.getBoundingClientRect().top - targetTop)
      else target.scrollIntoView?.({ behavior: 'auto', block: 'center' })
    }
  }, [content, markdown, offset, showSource, targetLine, targetTop])

  const toggleSource = () => {
    const root = rootRef.current
    const visible = root ? firstVisibleFileLine(root, Math.max(0, root.getBoundingClientRect().top)) : null
    keepVisible.current = visible
    // A rendered line past the shown page of source lines opens that page.
    if (visible && !showSource && (visible.line <= offset || visible.line > offset + FILE_PAGE_SIZE)) updateOffset(() => filePageStart(visible.line, lines.length, FILE_PAGE_SIZE))
    setShowSource(!showSource)
  }

  if (loading) return <StatusText className={styles.message}>{t('review.fullFile.loading')}</StatusText>
  if (content === null || content === undefined) return <StatusText className={styles.message}>{t('review.fullFile.notLoaded')}</StatusText>

  return <div className={blameEnabled ? blameStyles.blame : undefined} ref={rootRef}>
    {renderable ? <div className={`${hairline('bottom')} ${styles.toolbar}`}>
      <Button aria-label={html ? (showSource ? t('review.fullFile.renderHtml') : t('review.fullFile.showHtmlSource')) : showSource ? t('review.fullFile.renderMarkdown') : t('review.fullFile.showMarkdownSource')} onClick={toggleSource} kind="secondary">{showSource ? t(html ? 'review.fullFile.html' : 'review.fullFile.markdown') : t('review.fullFile.source')}</Button>
    </div> : null}
    {annotations && !annotations.consistent ? <StatusText as="span" className={styles.notice} role="status" size="sm" tone="warning">{t('review.fullFile.inconsistent')}</StatusText> : null}
    {!content ? <StatusText className={styles.message}>{t('review.fullFile.empty')}</StatusText>
      : html && !showSource ? <HtmlPreview content={content} title={t('review.fullFile.htmlPreview')} />
      : markdown && !showSource ? <div aria-label={t('review.fullFile.markdownPreview')} className={`${styles.markdown} ${markerStyles.reviewMarkers}`}><MockMarkdown body={content} renderBlame={blameEnabled ? (line) => <BlameCell line={line} side="new" /> : undefined} review={changeMarkers ?? NO_FILE_ANNOTATIONS} size="body1" /></div>
        : <>
          <PageControls offset={offset} pageSize={FILE_PAGE_SIZE} total={lines.length} onNext={nextPage} onPrevious={previousPage} />
          <div className={[shared.syntax, foldStyles.folds, styles.lines, !wrap && styles.unwrapped, !wrap && blameEnabled && styles.besideBlame].filter(Boolean).join(' ')} data-testid="file-lines" ref={linesRef}><div className="file-rows">{visibleLines.map((line, index) => {
            const fileLine = offset + index + 1
            if (folds.hidden.has(fileLine - 1)) return null
            const additions = changeMarkers?.addedLines.has(fileLine)
            return <Fragment key={fileLine}>
              {(changeMarkers?.removedByAnchor.get(fileLine) ?? []).map((item, removedIndex) => <RemovedFullFileLines blameEnabled={blameEnabled} item={item} key={`${item.oldStart}:${removedIndex}`} />)}
              <div className={styles.line} data-change={additions ? 'add' : undefined} data-file-line={fileLine} data-testid="file-line">{blameEnabled ? <BlameCell line={fileLine} side="new" /> : null}<span className={numberClass}>{fileLine}{foldToggle(fileLine - 1, folds)}</span><span className={codeClass}>{renderCode(visibleTokens[index] ?? [{ text: line }], '')}{foldSummary(fileLine - 1, folds)}</span></div>
            </Fragment>
          })}
          {offset + visibleLines.length >= lines.length ? (changeMarkers?.removedByAnchor.get(lines.length + 1) ?? []).map((item, index) => <RemovedFullFileLines blameEnabled={blameEnabled} item={item} key={`last:${item.oldStart}:${index}`} />) : null}
          </div></div>
          {wrap ? null : <DiffScrollbar content={`${offset}:${contentKey.length}:${blameEnabled}`} target={linesRef} />}
          <PageControls offset={offset} pageSize={FILE_PAGE_SIZE} total={lines.length} onNext={() => turnPageFromBottom(nextPage)} onPrevious={() => turnPageFromBottom(previousPage)} />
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

const removedCodeClass = `${textClass('code', { weight: 'regular', line: 24 })} ${styles.removedCode}`
