import { scrollController } from '../../ui/scrollController'
import iconStyles from '../../ui/icon.module.css'
import ErrorOutlineRoundedIcon from '../../ui/icons/ErrorOutlineRounded'
import styles from './DiffViewer.module.css'
import { Body, StatusText } from '../../ui/Text'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FileQuery } from '../../types/gitlab'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import type { GapExpansion } from './DiffGap'
import { DiffRows, type RowSelection } from './DiffRows'
import { diffGaps } from './diffGaps'
import { lineHasThreads } from './diffLineThreads'
import { foldRanges, useLineFolds } from './lineFolds'
import { FullFileView } from './FullFileView'
import { useDiffTokenStore } from './useDiffTokens'
import { BlameProvider } from './BlamePanel'
import { LineOriginLayout, LineOriginPanel } from './LineOriginPanel'
import type { OriginPick } from './lineOriginTarget'
import { useOriginLines, type OriginSource } from './useLineOrigin'
import { FetchedMarkdownDiffPreview, MarkdownDiffPreview } from './MarkdownDiffPreview'
import { FetchedHtmlDiff, HtmlDiff, MediaDiff } from './RenderedDiff'
import { useDismiss } from '../../app/commands/useCommands'
import { markdownDiffNeedsFile } from './markdownDiff'
import { lineKey, pendingDraftsByLine, threadsByLine } from './diffLineThreads'
import { languageForPath } from '../../lib/syntaxHighlight'
import { type ParsedLine } from './diffParser'
import { OmittedDiffReader } from './omittedDiff'
import { positionLines, threadsOffLines } from './diffLineThreads'
import { FileThreads } from './DiffThreads'
import { positionIndexRange, rangePosition } from './suggestions'
import { useT } from '../../i18n/useT'
import { Button } from '../../ui/Button'
import type { OlderDiscussions } from './DiscussionList'
import { isMissingOlder } from './discussionStatus'
import { Row } from '../../ui/Row'
import { LineViewport } from './LineViewport'
import { useDiffSession } from './DiffSession'

const NO_SHOWN_GAPS: ReadonlyMap<string, number> = new Map()
/** Why a file of a local clone has no lines, or lines that look the same. */
const NOTES = {
  binary: 'review.diff.note.binary',
  empty: 'review.diff.note.empty',
  encoding: 'review.diff.note.encoding',
  lineEndings: 'review.diff.note.lineEndings',
  mode: 'review.diff.note.mode',
  moved: 'review.diff.note.moved',
} as const

export function DiffFile() {
  const t = useT()
  const {
    fileSource, fileContent, fileLoading = false, lineComposer, onComment, pendingDrafts, threadActions, suggestionActions,
    onOpenDiscussion, discussionHeadSha, discussions, olderDiscussions, selectedFile, selectedPosition, view,
    selectedDiff, displayedPath, displayLines, diffKey, markdownDiff, parsed, hunks, commentsEnabled, commentable,
    searching, searchMatches, searchQuery, shownMatch, currentSearchMatch, selectedLineIndex, bodyRef,
    setMaximized, features, renderedMarkdownDiff, renderedMediaDiff, renderedHtmlDiff, versions, localSource, layout, wrapLines, blameOpen, canBlame,
    origin, fileAnchor, viewPrefs, setViewPrefs, selectionMissing,
    omitted, omittedKey, reportOmitted, comparedDiff, whitespaceOnlyFile, whitespaceIgnored,
    shownOutlineTarget,
  } = useDiffSession()
  const language = displayedPath ? languageForPath(displayedPath) : null
  // The diff key names the path, the diff text and the whitespace setting, which together decide the lines.
  const rowTokens = useDiffTokenStore(displayLines, language, features.ruler, diffKey || null)
  const pageSearchMatches = new Set(searchMatches.filter((match) => match.side === 'diff' && match.path === displayedPath).map((match) => match.line))
  const lineThreads = threadsByLine(discussions, selectedDiff, discussionHeadSha)
  const composer = useMemo(() => commentsEnabled && lineComposer ? { key: lineKey(lineComposer.position), node: lineComposer.node, position: lineComposer.position } : undefined, [commentsEnabled, lineComposer])
  const draftsByLine = pendingDraftsByLine(pendingDrafts, selectedDiff, discussionHeadSha)
  const threadSessionId = fileSource?.sessionId
  // A discussion opens in the tab under the maximized diff.
  const openDiscussion = onOpenDiscussion && ((id: string) => { setMaximized(false); onOpenDiscussion(id) })
  const threadParts = { actions: threadActions, onOpen: openDiscussion, sessionId: threadSessionId, suggestionActions }
  const threadView = (discussions || composer || draftsByLine.size) && parsed.status === 'valid' ? { ...threadParts, composer, drafts: draftsByLine, threads: lineThreads.byLine } : undefined
  // Which lines hold something below them, apart from the handlers: the caller passes new ones with every render, and folds
  // or the ruler made from them would render every row again (all of a long file's, when a kept tab shows again).
  const threadsShown = threadView !== undefined
  const threadPlaces = useMemo(() => threadsShown ? { composer, drafts: draftsByLine, threads: lineThreads.byLine } : undefined, [composer, draftsByLine, lineThreads.byLine, threadsShown])

  // Lines chosen for a comment: the open editor's lines, or a range being chosen
  // with Shift+click, Shift+↑/↓ on the 「+」 buttons, or by dragging over the gutter.
  const [lineChoice, setLineChoice] = useState<{ diffKey: string; anchor: number; focus: number | null } | null>(null)
  const choice = lineChoice?.diffKey === diffKey ? lineChoice : null
  const composerPosition = composer && selectedDiff && (composer.position.newPath === selectedDiff.newPath || composer.position.oldPath === selectedDiff.oldPath) ? composer.position : undefined
  const composerRange = useMemo(() => composerPosition ? positionIndexRange(displayLines, composerPosition) : null, [composerPosition, displayLines])
  const chosenRange: [number, number] | null = choice && choice.focus !== null ? [Math.min(choice.anchor, choice.focus), Math.max(choice.anchor, choice.focus)] : composerRange
  const sameHunk = (first: number, second: number) => {
    const left = displayLines[first]
    const right = displayLines[second]
    return Boolean(left?.commentable && right?.commentable && left.hunk !== undefined && left.hunk === right.hunk)
  }
  const commentOnLines = (first: number, second: number) => {
    const position = rangePosition(displayLines, hunks, Math.min(first, second), Math.max(first, second))
    if (position) onComment(position)
  }
  const dragStart = useRef<number | null>(null)
  const focusAfterRender = useRef<number | null>(null)
  const latestChoice = useRef({ choice, commentOnLines, diffKey })
  useLayoutEffect(() => { latestChoice.current = { choice, commentOnLines, diffKey } })
  useLayoutEffect(() => {
    const target = focusAfterRender.current
    if (target === null) return
    focusAfterRender.current = null
    if (bodyRef.current) scrollController(bodyRef.current).reveal('action:' + target, { align: 'nearest', focus: true })
  })
  useEffect(() => {
    // A drag over several lines comments on them when the button is released.
    const finishDrag = () => {
      const start = dragStart.current
      dragStart.current = null
      const { choice: current, commentOnLines: comment, diffKey: key } = latestChoice.current
      if (start === null || !current || current.anchor !== start || current.focus === null || current.focus === start) return
      setLineChoice({ anchor: start, diffKey: key, focus: null })
      comment(start, current.focus)
    }
    window.addEventListener('mouseup', finishDrag)
    return () => window.removeEventListener('mouseup', finishDrag)
  }, [])
  const rowSelection: RowSelection = {
    onAction: (index, event) => {
      // Enter on the last line of a range chosen with Shift+↑/↓ comments on the range.
      if (choice && choice.focus === index && choice.anchor !== index && sameHunk(choice.anchor, index)) {
        setLineChoice({ anchor: choice.anchor, diffKey, focus: null })
        commentOnLines(choice.anchor, index)
        return
      }
      const anchor = event.shiftKey ? choice?.anchor ?? composerRange?.[1] : undefined
      if (anchor !== undefined && anchor !== index && sameHunk(anchor, index)) {
        setLineChoice({ anchor, diffKey, focus: null })
        commentOnLines(anchor, index)
        return
      }
      setLineChoice({ anchor: index, diffKey, focus: null })
      commentOnLines(index, index)
    },
    onDragStart: (index, event) => {
      if (event.button !== 0 || event.shiftKey) return
      // Dragging over the gutter must not select the code text.
      event.preventDefault()
      dragStart.current = index
    },
    onDragOver: (index) => {
      const start = dragStart.current
      if (start === null || !sameHunk(start, index)) return
      if (choice?.anchor !== start || choice.focus !== index) setLineChoice({ anchor: start, diffKey, focus: index })
    },
    onKeyDown: (index, event) => {
      if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      event.preventDefault()
      const anchor = choice && choice.focus === index ? choice.anchor : index
      const next = index + (event.key === 'ArrowUp' ? -1 : 1)
      if (!sameHunk(anchor, next)) return
      setLineChoice({ anchor, diffKey, focus: next === anchor ? null : next })
      focusAfterRender.current = next
    },
  }
  const pendingRangeLabel = choice && choice.focus !== null ? rangePosition(displayLines, hunks, Math.min(choice.anchor, choice.focus), Math.max(choice.anchor, choice.focus)) : undefined
  useDismiss(() => {
    if (choice) setLineChoice({ anchor: choice.anchor, diffKey, focus: null })
  }, { when: choice?.focus != null })

  // Unchanged lines between hunks open from the shown version of the file.
  const [shownGaps, setShownGaps] = useState<{ diffKey: string; shown: ReadonlyMap<string, number> }>({ diffKey: '', shown: NO_SHOWN_GAPS })
  const sourceSessionId = fileSource?.sessionId
  const sourceProjectId = fileSource?.projectId
  const sourceSha = fileSource?.sha
  // Images are read from the shown version, and those of removed Markdown lines from the version before it.
  const imageSessionId = sourceSessionId ?? localSource?.sessionId
  const markdownRepository = versions.after ?? versions.before
  // The same query as the whole-file view, so both share one cached read.
  const gapQuery = useMemo<FileQuery | null>(() => sourceProjectId && sourceSha && displayedPath ? { kind: 'file', path: displayedPath, projectId: sourceProjectId, sha: sourceSha } : null, [displayedPath, sourceProjectId, sourceSha])
  const gapsExpandable = features.gaps && Boolean(selectedDiff && !selectedDiff.deletedFile && (comparedDiff !== null || (!selectedDiff.collapsed && !selectedDiff.tooLarge)) && parsed.status === 'valid')
  const expandGap = useCallback((key: string, shown: number) => setShownGaps((current) => ({ diffKey, shown: new Map(current.diffKey === diffKey ? current.shown : []).set(key, shown) })), [diffKey])
  const gapShown = shownGaps.diffKey === diffKey ? shownGaps.shown : NO_SHOWN_GAPS
  const gapReadable = Boolean(gapQuery && sourceSessionId)
  const gapExpansion = useMemo<GapExpansion | undefined>(() => gapsExpandable && (gapReadable || typeof fileContent === 'string') ? {
    content: gapReadable ? undefined : fileContent ?? undefined,
    language,
    onExpand: expandGap,
    query: gapQuery,
    sessionId: sourceSessionId,
    shown: gapShown,
  } : undefined, [expandGap, fileContent, gapQuery, gapReadable, gapShown, gapsExpandable, language, sourceSessionId])
  // A rendered Markdown edit reads the lines before it (a table header, an open fence) from the whole new file,
  // which is read only when the diff does not show them.
  const markdownSource = parsed.status === 'valid' ? { content: fileContent, diffLines: parsed.lines } : undefined
  const markdownNeedsFile = renderedMarkdownDiff && parsed.status === 'valid' && typeof fileContent !== 'string' && markdownDiffNeedsFile(displayLines, parsed.lines)
  const originSource: OriginSource | null = canBlame && fileSource && selectedDiff ? { ...fileSource, newPath: selectedDiff.newPath, oldPath: selectedDiff.oldPath } : null
  const originLines = useOriginLines(originSource, origin.choice, view === 'file' ? parsed.lines : displayLines, markdownDiff)
  // Lines chosen for a comment are followed as they were chosen.
  const pickOrigin = (pick: OriginPick) => origin.choose(pick, view === 'diff' && chosenRange ? chosenLineRange(displayLines.slice(chosenRange[0], chosenRange[1] + 1)) : undefined)
  // Folds run within a hunk, as the lines GitLab left out between hunks could close any block.
  const lineFoldRanges = useMemo(() => {
    const gaps = diffGaps(displayLines, 0)
    return foldRanges(displayLines.map((line) => line.text), markdownDiff, (index) => displayLines[index].hunk !== displayLines[index - 1].hunk || gaps[index].count > 0)
  }, [displayLines, markdownDiff])
  const lineHoldsThreads = (index: number) => lineHasThreads(displayLines[index], threadPlaces)
  const folds = useLineFolds(lineFoldRanges, diffKey, [selectedLineIndex, currentSearchMatch, chosenRange?.[0] ?? -1, chosenRange?.[1] ?? -1, shownOutlineTarget?.lineIndex ?? -1], lineHoldsThreads)
  const renderedHtml = (isNew: boolean, deleted: boolean) => gapQuery && sourceSessionId && typeof fileContent !== 'string' && !isNew && !deleted
    ? <FetchedHtmlDiff deleted={deleted} isNew={isNew} lines={parsed.lines} query={gapQuery} sessionId={sourceSessionId} />
    : <HtmlDiff content={fileContent} deleted={deleted} isNew={isNew} lines={parsed.lines} loading={fileLoading} />
  // The rendered forms have no lines to put a thread under, as before a line comment is followed into the source.
  const rowsShown = !renderedMarkdownDiff && !renderedHtmlDiff && !renderedMediaDiff
  const offLines = useMemo(() => rowsShown ? threadsOffLines(lineThreads.byLine, parsed.status === 'valid' ? displayLines : []) : [], [displayLines, lineThreads.byLine, parsed.status, rowsShown])
  const fileThreads = lineThreads.onFile.length || offLines.length ? <FileThreads threads={[...lineThreads.onFile, ...offLines]} view={threadParts} /> : null
  const diffContent = selectedDiff?.note && displayLines.length === 0 ? <div className={styles.message}><StatusText>{t(NOTES[selectedDiff.note])}</StatusText></div>
    : renderedMarkdownDiff
    ? <MarkdownLinkProvider repository={markdownRepository} sessionId={imageSessionId}>{markdownNeedsFile && gapQuery && sourceSessionId && !selectedDiff?.deletedFile
      ? <FetchedMarkdownDiffPreview blameEnabled={blameOpen && canBlame} layout={layout} lines={displayLines} oldRepository={versions.before} query={gapQuery} sessionId={sourceSessionId} source={markdownSource} />
      : <MarkdownDiffPreview blameEnabled={blameOpen && canBlame} layout={layout} lines={displayLines} oldRepository={versions.before} source={markdownSource} />}</MarkdownLinkProvider>
    : renderedHtmlDiff && selectedDiff ? renderedHtml(selectedDiff.newFile, selectedDiff.deletedFile)
    : <DiffRows split={layout === 'split'} path={displayedPath ?? ''} key={displayedPath ?? ''} activeSearchMatch={currentSearchMatch} allowComments={commentsEnabled} blameEnabled={blameOpen && canBlame} chosenRange={chosenRange} folds={folds} lines={displayLines} selection={rowSelection} searchMatchIndices={pageSearchMatches} searchTerm={searchQuery.trim()} selectedPosition={selectedPosition} startIndex={0} threadView={threadView} tokens={rowTokens} gapExpansion={gapExpansion} wrap={wrapLines} />
  return (
    <LineOriginLayout marked={originLines.marked} onPick={pickOrigin} sides={!originSource ? null : originSource.beforeSha ? 'both' : 'new'} split={view === 'diff' && layout === 'split'} panel={origin.choice && originSource ? <LineOriginPanel choice={origin.choice} onClose={origin.close} onNarrow={origin.narrow} panelRef={origin.panelRef} source={originSource} state={originLines} /> : null}>
    <LineViewport threadPlaces={threadPlaces} pageSearchMatches={pageSearchMatches}>
      {omittedKey && selectedDiff && fileSource ? <OmittedDiffReader key={omittedKey} diff={selectedDiff} onRead={reportOmitted} source={fileSource} /> : null}
      {omitted?.status === 'loading' ? <StatusText as="span" size="sm" className={`${styles.notice} ${styles.block}`} role="status">{t('review.diff.omitted.loading')}</StatusText> : null}
      {omitted?.status === 'ready' ? <StatusText as="span" size="sm" className={`${styles.notice} ${styles.block}`} role="note">{t(omitted.diff ? 'review.diff.omitted.notice' : 'review.diff.omitted.noChange')}</StatusText> : null}
      {selectedDiff?.tooLarge && !renderedMediaDiff && omitted?.status !== 'ready' && omitted?.status !== 'loading' ? <div className={styles.message}><Row gap={8}><ErrorOutlineRoundedIcon className={`${iconStyles.lg} ${iconStyles.warning}`} /><Body>{t('review.diff.tooLarge')}</Body></Row></div> : null}
      {selectedDiff?.collapsed && !renderedMediaDiff && omitted?.status !== 'ready' && omitted?.status !== 'loading' ? <div className={styles.message}><StatusText>{t('review.diff.collapsed')}</StatusText></div> : null}
      {omitted?.status === 'notComparable' ? <StatusText as="span" size="sm" className={styles.omittedFailure} role="status" tone="warning">{t('review.diff.omitted.notComparable')}</StatusText> : null}
      {omitted?.status === 'failed' ? <StatusText as="span" size="sm" className={styles.omittedFailure} role="status" tone="warning">{t('review.diff.omitted.failed', { message: omitted.message })}</StatusText> : null}
      {searchQuery.trim() && searchMatches.length === 0 && (view === 'diff' || typeof fileContent === 'string') ? <StatusText as="span" size="sm" className={`${styles.notice} ${styles.block}`} role="status">{t(view === 'file' ? 'review.diff.search.noMatchInFile' : 'review.diff.search.noMatch')}</StatusText> : null}
      {selectionMissing ? <div className={styles.message}><StatusText role="status">{t('review.diff.notInChanges', { path: selectedFile ?? '' })}</StatusText></div> : view === 'file' ? <MarkdownLinkProvider repository={versions.after} sessionId={imageSessionId}>{canBlame && fileSource && selectedDiff
        ? <BlameProvider beforeSha={fileSource.beforeSha} enabled={blameOpen} key={`${fileSource.sha}:${fileSource.beforeSha ?? ''}:${displayedPath}:full`} newPath={selectedDiff.newPath} oldPath={selectedDiff.oldPath} projectId={fileSource.projectId} sessionId={fileSource.sessionId} sha={fileSource.sha}>
            <FullFileView blameEnabled={blameOpen} content={fileContent} diffLines={parsed.status === 'valid' ? parsed.lines : undefined} language={language} loading={fileLoading} oldRepository={versions.before} path={displayedPath} targetLine={fileAnchor?.path === displayedPath ? fileAnchor.line : undefined} targetTop={fileAnchor?.path === displayedPath ? fileAnchor.top : undefined} onShowSourceChange={(fileSource) => setViewPrefs({ fileSource })} activeMatch={shownMatch} searching={searching} searchTerm={searchQuery.trim()} showSource={viewPrefs.fileSource} wrap={wrapLines} />
          </BlameProvider>
        : <FullFileView key={displayedPath ?? ''} content={fileContent} diffLines={parsed.status === 'valid' ? parsed.lines : undefined} language={language} loading={fileLoading} oldRepository={versions.before} path={displayedPath} targetLine={fileAnchor?.path === displayedPath ? fileAnchor.line : undefined} targetTop={fileAnchor?.path === displayedPath ? fileAnchor.top : undefined} onShowSourceChange={(fileSource) => setViewPrefs({ fileSource })} activeMatch={shownMatch} searching={searching} searchTerm={searchQuery.trim()} showSource={viewPrefs.fileSource} wrap={wrapLines} />}</MarkdownLinkProvider>
        : renderedMediaDiff ? <>{fileThreads}<MarkdownLinkProvider sessionId={imageSessionId}><MediaDiff after={versions.after} before={versions.before} /></MarkdownLinkProvider></> : <>
        {parsed.status !== 'valid' ? <StatusText as="span" size="sm" className={styles.notice} role="status" tone="warning">{t('review.diff.invalid')}</StatusText> : null}
        {selectedDiff?.conflicted ? <StatusText as="span" size="sm" className={styles.notice} role="status" tone="warning">{t('review.diff.conflicted')}</StatusText> : null}
        {selectedDiff?.note && displayLines.length > 0 ? <StatusText as="span" size="sm" className={styles.notice} role="status" tone="inherit">{t(NOTES[selectedDiff.note])}</StatusText> : null}
        {whitespaceOnlyFile && !selectedDiff?.note ? <StatusText as="span" size="sm" className={styles.notice} role="status" tone="inherit">{t('review.diff.whitespaceOnly')}</StatusText> : null}
        {whitespaceIgnored && commentable ? <StatusText as="span" size="sm" className={styles.notice} role="status">{t('review.diff.whitespace.ignoredNotice')}</StatusText> : null}
        {pendingRangeLabel ? <StatusText as="span" size="sm" className={styles.notice} role="status" tone="primary">{t('review.diff.rangeSelected', { lines: positionLines(pendingRangeLabel, t) })}</StatusText> : null}
        {threadView && lineThreads.outdated > 0 ? <StatusText as="span" size="sm" className={styles.notice} role="status">{t('review.diff.outdatedHidden', { count: lineThreads.outdated })}</StatusText> : null}
        {threadView && olderDiscussions ? <OlderDiscussionsNotice older={olderDiscussions} /> : null}
        {fileThreads}
        {/* Always wrapped while Blame can be shown, so toggling it does not remount the diff and an open comment editor in it. */}
        {canBlame && fileSource && selectedDiff
          ? <BlameProvider beforeSha={fileSource.beforeSha} enabled={blameOpen} key={`${fileSource.sha}:${fileSource.beforeSha ?? ''}:${displayedPath}`} newPath={selectedDiff.newPath} oldPath={selectedDiff.oldPath} projectId={fileSource.projectId} sessionId={fileSource.sessionId} sha={fileSource.sha}>{diffContent}</BlameProvider>
          : diffContent}
      </>}
    </LineViewport>
    </LineOriginLayout>
  )
}

/** Says that line comments of discussions not loaded are missing, and loads them. */
function OlderDiscussionsNotice({ older }: { older: OlderDiscussions }) {
  const t = useT()
  if (!isMissingOlder(older)) return null
  return <Row className={styles.notice} gap={8}>
    {older.loading ? <StatusText as="span" size="sm" role="status">{t('review.discussion.older.loading')}</StatusText>
      : older.error ? <><StatusText as="span" size="sm" role="status" tone="danger">{t('review.discussion.older.error', { message: older.error })}</StatusText><Button onClick={older.onRetry} size="sm">{t('review.discussion.older.retry')}</Button></>
        : older.hasOlder ? <><StatusText as="span" size="sm" role="status">{t('review.diff.discussionsIncomplete')}</StatusText><Button onClick={older.onLoad} size="sm">{t('review.discussion.older.loadAll')}</Button></>
          : <StatusText as="span" size="sm" role="status">{t('review.discussion.older.limit')}</StatusText>}
  </Row>
}

/** The new-side lines among `lines`, or the removed ones when none are new. */
function chosenLineRange(lines: ParsedLine[]): { side: 'old' | 'new'; range: { start: number; end: number } } | undefined {
  for (const side of ['new', 'old'] as const) {
    const numbers = lines.flatMap((line) => (side === 'new' ? line.newLine : line.kind === 'remove' ? line.oldLine : undefined) ?? [])
    if (numbers.length) return { range: { end: Math.max(...numbers), start: Math.min(...numbers) }, side }
  }
  return undefined
}
