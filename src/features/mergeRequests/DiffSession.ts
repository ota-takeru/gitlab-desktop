import { createPreference, usePreference } from '../../app/preferences/store'
import { createContext, useContext, useCallback, useDeferredValue, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Diff, Discussion, Draft, Position } from '../../types/gitlab'
import { columnWidths } from '../../tokens'
import { fileListPreference } from './diffFileOrder'
import { matchesFilePath } from './filePathSearch'
import { diffOutline, outlineEntryAt, type DiffOutline, type OutlineEntry } from './diffOutline'
import { firstVisibleFileLine, matchesPosition, diffLineId, scrollNearestBy } from './diffShared'
import type { HistoryCursor } from './lineHistory'
import { useCommands, useDismiss } from '../../app/commands/useCommands'
import { useScreenActive } from '../../app/stack/context'
import { isHtmlFilePath } from '../../lib/htmlFiles'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { firstChangedFileLine } from './fullFileAnnotations'
import type { ThreadActions } from './DiffThreads'
import { threadCountsByFile } from './diffLineThreads'
import { countDiffLines, ignoreWhitespace as ignoreWhitespaceChanges, parseDiff, type DiffHunk, type DiffLineCounts, type ParsedDiff, type ParsedLine } from './diffParser'
import { canReadOmittedDiff, isDiffOmitted, type OmittedDiffRead } from './omittedDiff'
import type { SuggestionActions } from './SuggestionBlock'
import { useReviewedFiles, type ReviewedFileContext } from './useReviewedFiles'
import { scrollController, type ScrollAnchor } from '../../ui/scrollController'
import { useMaximize } from '../../app/shell/useMaximize'
import { type ShownPlace, useDiffShownPlaces, useDiffViewPrefs } from './diffViewPrefs'
import { displayFeatures, type FileDisplay } from './fileDisplay'

const EMPTY_PARSED_DIFF: ParsedDiff = { lines: [], status: 'valid' }

export interface DiffViewerProps {
  allowComments?: boolean
  /** Whether the whole-file view can be chosen; without a readable file source it is hidden. */
  allowFileView?: boolean
  diffs: Diff[]
  fileContent?: string | null
  fileLoading?: boolean
  onComment: (position: Position) => void
  onSelectFile: (path: string) => void
  selectedFile: string | null
  selectedPosition: Position | undefined
  view: 'diff' | 'file'
  onViewChange: (view: 'diff' | 'file') => void
  reviewContext?: ReviewedFileContext
  /** Line comments to show under their lines, as on GitLab. Only threads on `discussionHeadSha` are placed. */
  discussions?: Discussion[]
  discussionHeadSha?: string
  /** Older discussions exist that are not loaded, so some line comments may be missing. */
  discussionsIncomplete?: boolean
  onOpenDiscussion?: (discussionId: string) => void
  /** Unpublished line comments of the pending review, shown under their lines. */
  pendingDrafts?: Draft[]
  /** A comment editor shown right under the line it comments on, as on GitLab. */
  lineComposer?: { position: Position; node: React.ReactNode }
  /** Replying to and resolving the threads shown in the diff. */
  threadActions?: ThreadActions
  /**
   * Where the shown version of the files is read (MR head or the selected
   * commit), to open unchanged lines between hunks. Without it they open only
   * from `fileContent`.
   */
  fileSource?: { sessionId: string; projectId: string; sha: string; beforeSha?: string; /** The MR's; line history reads commit diffs through it. */ iid?: string; /** The project's GitLab page, for opening a commit there. */ projectUrl?: string }
  /** Applying the suggestions in the threads shown under the lines. */
  suggestionActions?: SuggestionActions
  /** Shown before the file and line counts; with it or `summaryEnd`, the summary line stays in view above the files. */
  summaryLead?: React.ReactNode
  /** Shown at the right end of the summary line. */
  summaryEnd?: React.ReactNode
  /** Which diff this is (the MR, a commit, a range, a local scope), so a file's place is put back only in the same one. */
  revision?: string
  /** A chosen file that is not among `diffs` is said to be missing, rather than the first file shown in its place. */
  showMissingSelection?: boolean
}

export function useSessionState(props: DiffViewerProps) {
  const { allowComments = true, diffs, discussions, fileSource, lineComposer, onSelectFile, onViewChange, reviewContext, revision = '', selectedFile, selectedPosition, showMissingSelection = false, view } = props
  const selectedDiffIndex = diffs.findIndex((diff) => (diff.newPath || diff.oldPath) === selectedFile)
  const selectionMissing = showMissingSelection && selectedFile !== null && selectedDiffIndex < 0 && diffs.length > 0
  const displayedIndex = selectedDiffIndex >= 0 ? selectedDiffIndex : diffs.length > 0 && !selectionMissing ? 0 : -1
  const selectedDiff = displayedIndex >= 0 ? diffs[displayedIndex] : undefined
  const displayedPath = selectedDiff ? selectedDiff.newPath || selectedDiff.oldPath : null
  /** Where the shown file's place is kept: the same path in another diff has other lines. */
  const placeKey = displayedPath === null ? null : `${revision}\0${displayedPath}`
  /** The line the whole file opens on, and where the diff showed it on screen when it was measured there. */
  const [fileAnchor, setFileAnchor] = useState<{ path: string; line: number; top?: number } | null>(null)
  /** The line to show after returning to the diff, and where it was on screen when measured. */
  const restoreDiffAnchor = useRef<{ path: string; line: number; top?: number } | null>(null)
  /** The diff a line kept from the whole file is shown in, and that line, rendered so it can be found. */
  const [wholeFileLine, setWholeFileLine] = useState<{ diffKey: string; line: number } | null>(null)
  /** Where a file chosen again was left, put back once its rows are rendered. */
  const [placeToRestore, setPlaceToRestore] = useState<({ path: string } & ShownPlace) | null>(null)
  const restoredPlace = useRef<object | null>(null)
  // A file GitLab left the diff of out is compared here from its two versions. It stays read-only: GitLab has not stored these lines.
  const omittedKey = selectedDiff && isDiffOmitted(selectedDiff) && canReadOmittedDiff(selectedDiff, fileSource) ? `${fileSource?.sessionId}\0${fileSource?.projectId}\0${fileSource?.beforeSha ?? ''}\0${fileSource?.sha}\0${selectedDiff.oldPath}\0${selectedDiff.newPath}` : null
  const [omittedRead, setOmittedRead] = useState<{ key: string; read: OmittedDiffRead } | null>(null)
  const omitted: OmittedDiffRead | null = omittedKey ? omittedRead?.key === omittedKey ? omittedRead.read : OMITTED_LOADING : null
  const reportOmitted = (read: OmittedDiffRead) => { if (omittedKey) setOmittedRead({ key: omittedKey, read }) }
  const comparedDiff = omitted?.status === 'ready' ? omitted.diff : null
  const parsed = useMemo(() => selectedDiff ? parseDiff(comparedDiff ?? selectedDiff.diff, selectedDiff.oldPath, selectedDiff.newPath) : EMPTY_PARSED_DIFF, [comparedDiff, selectedDiff])
  // Blame and the source/rendered choices stay as they are from file to file, and from diff to diff when held above.
  const [viewPrefs, setViewPrefs] = useDiffViewPrefs()
  const shownPlaces = useDiffShownPlaces()
  const blameOpen = viewPrefs.blame
  /** The lines whose history replaces the diff, for the file it was opened from. */
  const [history, setHistory] = useState<{ path: string; start: HistoryCursor } | null>(null)
  const historyStart = history && history.path === displayedPath ? history.start : null
  /** The file's own scroll area, below its header and search: the code, the whole file or the history scroll here. */
  const bodyRef = useRef<HTMLDivElement | null>(null)
  /** The top of the scroll area, where the first line on screen starts. */
  const viewTop = () => Math.max(0, bodyRef.current?.getBoundingClientRect().top ?? 0)
  /** Where the file was scrolled when the history replaced it, put back when it closes. */
  const historyScroll = useRef<(() => void) | null>(null)
  const openHistory = fileSource && displayedPath ? (start: HistoryCursor) => {
    const body = bodyRef.current
    historyScroll.current = body && scrollController(body).snapshot()
    setHistory({ path: displayedPath, start })
    // The history opens at the top of the file panel, as the diff did.
    if (fileTopRef.current && fileTopRef.current.getBoundingClientRect().top < 0) fileTopRef.current.scrollIntoView({ block: 'start' })
  } : undefined
  const closeHistory = () => setHistory(null)

  // GitLab's diff API has no whitespace option, so whitespace-only changes are folded here.
  const [whitespaceIgnored, setWhitespaceIgnored] = usePreference(ignoreWhitespacePreference)
  const toggleWhitespace = () => {
    setWhitespaceIgnored(!whitespaceIgnored)
  }
  const [wrapLines, setWrapLines] = usePreference(wrapLinesPreference)
  const toggleWrapLines = () => {
    setWrapLines(!wrapLines)
  }
  // Counted as the rows show them, so the totals agree with the file on screen; null where GitLab left the diff out.
  const fileLineCounts = useMemo(() => new Map(diffs.map((diff) => [diff.newPath || diff.oldPath, isDiffOmitted(diff) ? null : fileLinesCounted(diff, whitespaceIgnored)])), [diffs, whitespaceIgnored])
  const lineTotals = useMemo(() => {
    const totals = { added: 0, removed: 0, uncounted: 0 }
    for (const counts of fileLineCounts.values()) {
      if (!counts) totals.uncounted += 1
      else {
        totals.added += counts.added
        totals.removed += counts.removed
      }
    }
    return totals
  }, [fileLineCounts])
  const folded = useMemo(() => whitespaceIgnored ? ignoreWhitespaceChanges(parsed.lines) : null, [parsed, whitespaceIgnored])
  const displayLines = folded?.lines ?? parsed.lines
  const whitespaceOnlyFile = Boolean(folded && !folded.changed && parsed.lines.some((line) => line.kind !== 'context'))
  const shownDiffText = selectedDiff ? comparedDiff ?? selectedDiff.diff : null
  // A short fingerprint of the text stands for it, so the key does not copy the whole diff on every render.
  const shownDiffId = shownDiffText === null ? '' : textFingerprint(shownDiffText)
  const diffKey = selectedDiff ? `${displayedPath}\0${shownDiffId}\0${whitespaceIgnored}` : ''
  const markdownDiff = Boolean(displayedPath && isMarkdownFilePath(displayedPath))
  const [markdownModes, setMarkdownModes] = useState(() => new Map<string, 'preview' | 'source'>())
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  const [diffSearch, setDiffSearch] = useState('')
  const positionKey = selectedPosition ? `${selectedPosition.newPath}:${selectedPosition.oldPath}:${selectedPosition.oldLine ?? ''}:${selectedPosition.newLine ?? ''}` : ''
  const markdownModeKey = `${diffKey}\0${positionKey}`
  const commentTargetsFile = Boolean(selectedPosition && displayedPath && (selectedPosition.newPath === displayedPath || selectedPosition.oldPath === displayedPath))
  const markdownMode = markdownModes.get(markdownModeKey)
  // An incoming line-comment link opens the source diff; normal Markdown files
  // open a rendered, change-only preview. Explicit mode choices take precedence.
  const renderedMarkdownDiff = markdownDiff && parsed.status === 'valid' && !diffSearch.trim()
    && (markdownMode ? markdownMode === 'preview' : !commentTargetsFile && !viewPrefs.markdownSource)
  const selectedLineIndex = parsed.status === 'valid' && selectedPosition ? displayLines.findIndex((line) => matchesPosition(line, selectedPosition)) : -1
  const [fileSearch, setFileSearch] = useState('')
  const [activeSearch, setActiveSearch] = useState<{ query: string; path: string; lineIndex: number } | null>(null)
  // The search scans every line of the page, so it follows typing a step behind and the field keeps up.
  const searchQuery = useDeferredValue(diffSearch)
  // Parse and lowercase the whole page only while searching, and only once per
  // page of diffs rather than on every keystroke.
  const searching = Boolean(searchQuery.trim())
  const searchableLines = useMemo(() => searching
    ? diffs.map((diff) => {
      const lines = parseDiff(diff.diff, diff.oldPath, diff.newPath).lines
      return (whitespaceIgnored ? ignoreWhitespaceChanges(lines).lines : lines).map((line) => line.text.toLocaleLowerCase())
    })
    : [], [diffs, searching, whitespaceIgnored])
  const searchMatches = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase()
    if (!query) return [] as Array<{ path: string; lineIndex: number }>
    const matches: Array<{ path: string; lineIndex: number }> = []
    searchableLines.forEach((lines, fileIndex) => {
      const path = diffs[fileIndex].newPath || diffs[fileIndex].oldPath
      lines.forEach((text, lineIndex) => {
        if (text.includes(query)) matches.push({ lineIndex, path })
      })
    })
    return matches
  }, [diffs, searchQuery, searchableLines])
  const activeSearchResultIndex = activeSearch?.query === searchQuery
    ? searchMatches.findIndex((match) => match.path === activeSearch.path && match.lineIndex === activeSearch.lineIndex)
    : -1
  const currentSearchMatch = activeSearch?.query === searchQuery && activeSearch.path === displayedPath
    ? activeSearch.lineIndex
    : -1
  // A file chosen again, or shown again in a diff made anew for the same revision, opens where it was left,
  // unless a comment link or a search hit points into it.
  const [placedKey, setPlacedKey] = useState<string | null>(null)
  if (placedKey !== placeKey) {
    setPlacedKey(placeKey)
    const place = placeKey && !commentTargetsFile && currentSearchMatch < 0 ? shownPlaces.get(placeKey) : undefined
    if (displayedPath && place) {
      if (view === 'file') setFileAnchor({ path: displayedPath, ...place })
      else setPlaceToRestore({ path: displayedPath, ...place })
    }
  }
  const diffScrollRef = useRef<HTMLDivElement | null>(null)
  const reviewState = useReviewedFiles(reviewContext, diffs)
  const fileSearchMatches = useMemo(() => {
    const query = fileSearch.trim().toLocaleLowerCase()
    return diffs.map((diff, index) => ({ diff, index, path: diff.newPath || diff.oldPath }))
      .filter(({ path }) => matchesFilePath(path, query))
  }, [diffs, fileSearch])
  const displayedFileMatchIndex = fileSearchMatches.findIndex(({ path }) => path === displayedPath)
  const [layout, setLayout] = usePreference(diffLayoutPreference)
  const layoutAnchor = useRef<ScrollAnchor | null>(null)
  const changeLayout = (next: DiffLayout) => {
    if (next === layout) return
    const body = bodyRef.current
    layoutAnchor.current = body ? scrollController(body).save() : null
    setLayout(next)
  }
  const revealRow = useCallback((index: number, align: 'start' | 'center', focus = false) => {
    const line = displayLines[index]
    const host = bodyRef.current
    if (!line || !host || !displayedPath) return
    const number = line.newLine ?? line.oldLine
    if (number) scrollController(host).reveal(diffLineId(displayedPath, line.newLine ? 'new' : 'old', number), { align, focus })
  }, [displayLines, displayedPath])
  const [fileListMode, changeFileListMode] = usePreference(fileListPreference)
  const fileDisplay: FileDisplay = !selectedDiff ? { kind: 'unavailable', reason: 'none-selected' }
    : view === 'file' ? { kind: 'file', render: viewPrefs.fileSource ? 'source' : markdownDiff ? 'markdown' : displayedPath && isHtmlFilePath(displayedPath) ? 'html' : 'source' }
    : comparedDiff === null && isDiffOmitted(selectedDiff) ? { kind: 'unavailable', reason: selectedDiff.tooLarge ? 'too-large' : 'omitted' }
    : parsed.status !== 'valid' ? { kind: 'unavailable', reason: 'unparsed' }
    : renderedMarkdownDiff ? { kind: 'diff', render: 'markdown' } : { kind: 'diff', render: 'lines', layout }
  const display: FileDisplay = historyStart ? { kind: 'history', start: historyStart } : fileDisplay
  const features = displayFeatures(display)
  // The file stays mounted behind history with its editors and blame provider intact.
  const fileFeatures = displayFeatures(fileDisplay)
  const toggleMarkdown = () => {
    setMarkdownModes(current => new Map(current).set(markdownModeKey, renderedMarkdownDiff ? 'source' : 'preview'))
    setViewPrefs({ markdownSource: renderedMarkdownDiff })
  }
  const canBlame = fileFeatures.blame && Boolean(fileSource && displayedPath && selectedDiff && !selectedDiff.collapsed && !selectedDiff.tooLarge && (!selectedDiff.deletedFile || fileSource?.beforeSha))
  const lineCounts = linesCounted(displayLines)
  const commentable = fileFeatures.comments && allowComments && !selectedDiff?.collapsed && !selectedDiff?.tooLarge && parsed.status === 'valid'
  // Folded whitespace changes move lines, so new line comments wait until whitespace is shown again.
  const commentsEnabled = commentable && !whitespaceIgnored
  const { maximized, setMaximized } = useMaximize()
  const hunks = parsed.hunks ?? NO_HUNKS
  const threadCounts = threadCountsByFile(discussions, diffs)
  // The file list renders again only when what it shows changes, not for every render of the diff.
  const threadCount = (path: string) => threadCounts.get(path)
  const { reviewedPaths } = reviewState
  const isReviewed = (path: string) => reviewedPaths.has(path)
  // The file chosen last: its diff renders in a transition, and the next key moves on from it, not from the file still on screen.
  // Choices can reach the screen one by one, so one chosen here on its way there does not take the keys back to it.
  const chosenPath = useRef(displayedPath)
  const choicesOnTheWay = useRef<(string | null)[]>([])
  useLayoutEffect(() => {
    const reached = choicesOnTheWay.current.lastIndexOf(displayedPath)
    if (reached >= 0) {
      choicesOnTheWay.current.splice(0, reached + 1)
      return
    }
    choicesOnTheWay.current = []
    chosenPath.current = displayedPath
  }, [displayedPath])
  const [treePopoverOpen, setTreeOpened] = useState(false)
  const selectFile = useCallback((path: string) => {
    chosenPath.current = path
    choicesOnTheWay.current.push(path)
    setTreeOpened(false)
    onSelectFile(path)
  }, [onSelectFile])
  const reviewedCount = reviewState.reviewedPaths.size
  const navigateSearch = (direction: -1 | 1) => {
    if (searchMatches.length === 0) return
    let nextIndex: number
    if (activeSearchResultIndex < 0) nextIndex = direction > 0 ? 0 : searchMatches.length - 1
    else nextIndex = (activeSearchResultIndex + direction + searchMatches.length) % searchMatches.length
    const match = searchMatches[nextIndex]
    setActiveSearch({ query: searchQuery, path: match.path, lineIndex: match.lineIndex })
    onViewChange('diff')
    if (match.path !== displayedPath) selectFile(match.path)
  }

  const navigateFileSearch = (direction: -1 | 1) => {
    if (!fileSearch.trim() || fileSearchMatches.length === 0) return
    let nextIndex: number
    if (displayedFileMatchIndex < 0) nextIndex = direction > 0 ? 0 : fileSearchMatches.length - 1
    else nextIndex = (displayedFileMatchIndex + direction + fileSearchMatches.length) % fileSearchMatches.length
    selectFile(fileSearchMatches[nextIndex].path)
  }

  const [treeHidden, setTreeHidden] = usePreference(treeHiddenPreference)
  const [treeWidth, commitTreeWidth] = usePreference(treeWidthPreference)
  const treeButtonRef = useRef<HTMLButtonElement>(null)
  const [outlineHidden, setOutlineHidden] = usePreference(outlineHiddenPreference)
  const outlineButtonRef = useRef<HTMLButtonElement>(null)
  const [outlineOpened, setOutlineOpened] = useState(false)
  const outlineAvailable = features.toc && displayLines.length > 0
  const outlinePopoverOpen = outlineAvailable && outlineOpened
  const toggleTree = () => setTreeHidden(!treeHidden)
  const toggleOutline = () => setOutlineHidden(!outlineHidden)
  const outline = useMemo(() => outlineAvailable ? diffOutline(displayLines, hunks, markdownDiff) : NO_OUTLINE, [displayLines, hunks, markdownDiff, outlineAvailable])
  // An outline entry, or a line chosen in the overview ruler.
  const [outlineTarget, setOutlineTarget] = useState<{ diffKey: string; entry: Pick<OutlineEntry, 'anchorLine' | 'lineIndex'> } | null>(null)
  const shownOutlineTarget = outlineTarget?.diffKey === diffKey ? outlineTarget.entry : null
  const selectOutlineEntry = useCallback((entry: OutlineEntry) => {
    setOutlineTarget({ diffKey, entry })
    setOutlineOpened(false)
  }, [diffKey])
  // Only for this choice of an entry, not for later changes of the file shown.
  const scrollToOutlineTarget = useEffectEvent((choice: NonNullable<typeof outlineTarget>) => {
    if (choice.diffKey !== diffKey) return
    const { entry } = choice
    const root = fileTopRef.current
    if (!renderedMarkdownDiff) return revealRow(entry.lineIndex, 'start')
    const target = markdownBlockFor(Array.from(root?.querySelectorAll<HTMLElement>('[data-file-anchor]') ?? []), entry.anchorLine)
    target?.scrollIntoView?.({ behavior: 'auto', block: 'start', inline: 'nearest' })
  })
  useLayoutEffect(() => {
    if (outlineTarget) scrollToOutlineTarget(outlineTarget)
  }, [outlineTarget])
  const jumpToLine = useCallback((lineIndex: number) => setOutlineTarget({ diffKey, entry: { anchorLine: displayLines[lineIndex]?.newLine ?? null, lineIndex } }), [diffKey, displayLines])
  /** The entry at the top of the view, read from what is on screen at that point: one lookup per frame, however long the file is. */
  const locateOutlineEntry = useCallback((): number | null => {
    const panel = fileTopRef.current?.getBoundingClientRect()
    const body = bodyRef.current?.getBoundingClientRect()
    if (!panel || !body) return null
    // Above the first line, as at the top of the page, the search field is at the point rather than a line.
    // The piece, not its first row: a row in a piece off screen has no layout to read, and asking would force one on every frame.
    const start = fileTopRef.current?.querySelector('[data-window-piece], [data-file-anchor]')
    if (start && start.getBoundingClientRect().top > body.top) return 0
    // All the elements at the point, as the popover's backdrop lies over the diff while it is open.
    const shown = document.elementsFromPoint?.(panel.left + panel.width / 2, body.top + 1) ?? []
    const nearest = (selector: string) => shown.map((node) => node.closest<HTMLElement>(selector)).find(Boolean)
    if (renderedMarkdownDiff) {
      const line = Number(nearest('[data-file-anchor]')?.dataset.fileAnchor)
      return Number.isSafeInteger(line) ? outlineEntryAt(outline.entries, line, 'anchorLine') : null
    }
    const row = nearest('[data-diff-row]')
    const index = Number((row?.dataset.lineIndex ? row : row?.querySelector<HTMLElement>('[data-line-index]'))?.dataset.lineIndex)
    return Number.isSafeInteger(index) ? outlineEntryAt(outline.entries, index, 'lineIndex') : null
  }, [outline, renderedMarkdownDiff])

  const active = useScreenActive()
  const composerOpen = Boolean(lineComposer)
  useLayoutEffect(() => {
    if (!active || !selectedPosition || view !== 'diff' || selectedLineIndex < 0) return
    revealRow(selectedLineIndex, 'center', !composerOpen)
  }, [active, composerOpen, layout, positionKey, revealRow, selectedLineIndex, selectedPosition, view])

  useLayoutEffect(() => {
    if (currentSearchMatch >= 0 && view === 'diff') revealRow(currentSearchMatch, 'center')
  }, [currentSearchMatch, layout, revealRow, view])

  useLayoutEffect(() => {
    if (layoutAnchor.current && bodyRef.current && !selectedPosition && currentSearchMatch < 0) {
      scrollController(bodyRef.current).restore(layoutAnchor.current)
    }
    layoutAnchor.current = null
  }, [layout, selectedPosition, currentSearchMatch])

  // A newly chosen file starts at its top, with the panel in view where the page around it scrolls
  // (and then moves to where it was left, as set when the file was chosen).
  const fileTopRef = useRef<HTMLDivElement>(null)
  const shownPath = useRef(displayedPath)
  useLayoutEffect(() => {
    if (shownPath.current === displayedPath) return
    shownPath.current = displayedPath
    if (bodyRef.current && !selectedPosition && currentSearchMatch < 0) {
      bodyRef.current.scrollTop = 0
      bodyRef.current.scrollLeft = 0
    }
    const top = fileTopRef.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView?.({ behavior: 'auto', block: 'start' })
  }, [displayedPath, selectedPosition, currentSearchMatch])

  const screenActive = useRef(active)
  useLayoutEffect(() => { screenActive.current = active })
  // The line at the top of the file is noted as the page scrolls, as the file's rows are gone by the time another file is chosen.
  // The listener is swapped as the new file's rows go in, so a scroll they cause is not noted for the file before.
  useLayoutEffect(() => {
    const root = fileTopRef.current
    if (!placeKey || !root) return
    const note = () => {
      const top = viewTop()
      const anchor = bodyRef.current && scrollController(bodyRef.current).save()
      if (anchor) {
        const line = Number(anchor.id.slice(anchor.id.lastIndexOf(':') + 1))
        shownPlaces.set(placeKey, { anchor, line, top: top + anchor.offset })
        return
      }
      const place = view === 'file' ? firstVisibleFileLine(root, top) : firstVisibleDiffLine(root, top)
      if (place) shownPlaces.set(placeKey, place)
    }
    let last = 0
    let pending: ReturnType<typeof setTimeout> | undefined
    // The file's own scroll area, or a box around it that scrolls the page, reports here.
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !(event.target.contains(root) || root.contains(event.target))) return
      // A tab left for another stays under it while that one fades in (see ScreenStack): the scroll is the other tab's,
      // and measuring here would lay out every diff row in the middle of the switch.
      if (!screenActive.current) return
      clearTimeout(pending)
      const now = Date.now()
      if (now - last >= SHOWN_PLACE_INTERVAL) { last = now; note() }
      else pending = setTimeout(() => { last = Date.now(); note() }, SHOWN_PLACE_INTERVAL)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      clearTimeout(pending)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [placeKey, shownPlaces, view])

  // A summary with controls of the screen around it is one line above the panel.
  const summaryPinned = Boolean(props.summaryLead || props.summaryEnd)


  /** The row under the file heading when the view changes size, and how far below the heading it starts. */
  const maximizeAnchor = useRef<ScrollAnchor | null>(null)
  const toggleMaximized = () => {
    const body = bodyRef.current
    maximizeAnchor.current = body && scrollController(body).save()
    setMaximized(value => !value)
  }
  useLayoutEffect(() => {
    const anchor = maximizeAnchor.current
    const body = bodyRef.current
    maximizeAnchor.current = null
    if (!anchor || !body) return
    const controller = scrollController(body)
    controller.hold(anchor)
    return () => controller.release()
  }, [maximized])
  const selectRelative = (delta: number) => {
    const chosen = diffs.findIndex((diff) => (diff.newPath || diff.oldPath) === chosenPath.current)
    const next = diffs[(chosen >= 0 ? chosen : displayedIndex) + delta]
    if (!next) return false
    selectFile(next.newPath || next.oldPath)
    return true
  }

  // A layer above the app's Esc, which would return to the list: Esc restores a maximized diff once what has the
  // focus is done with it (a line choice being extended from its button ends first). ] and [ step through the files,
  // as the header buttons do.
  useCommands(null, [{ id: 'nextFile', run: event => selectRelative(event.key === ']' ? 1 : -1) }])
  useDismiss(toggleMaximized, { when: maximized })

  // Marking a file reviewed opens the next file still to review, after it in the list and then from the top.
  const toggleReviewed = () => {
    if (!selectedDiff || !displayedPath) return
    const marking = !reviewState.isReviewed(displayedPath)
    reviewState.toggleReviewed(selectedDiff)
    if (!marking) return
    for (let step = 1; step < diffs.length; step += 1) {
      const candidate = diffs[(displayedIndex + step) % diffs.length]
      const path = candidate.newPath || candidate.oldPath
      if (!reviewState.isReviewed(path)) { selectFile(path); return }
    }
  }

  const changeFileView = (next: 'diff' | 'file') => {
    if (next === 'file' && displayedPath) {
      // The viewport can be on the third Markdown change block or on a later
      // source-diff hunk. Capture that actual section before unmounting it.
      const top = viewTop()
      const bottom = globalThis.innerHeight || 1000
      const anchors = Array.from(fileTopRef.current?.querySelectorAll<HTMLElement>('[data-file-anchor]') ?? [])
      const visible = anchors.find((node) => {
        const rect = node.getBoundingClientRect()
        return rect.bottom > top + 2 && rect.top < bottom - 2
      })
      const visibleLine = visible ? Number(visible.dataset.fileAnchor) : NaN
      const measured = Number.isSafeInteger(visibleLine) && visibleLine > 0
      const line = measured ? visibleLine : selectedPosition?.newLine ?? firstChangedFileLine(displayLines)
      setFileAnchor({ path: displayedPath, line, top: measured ? visible?.getBoundingClientRect().top : undefined })
    }
    if (next === 'diff' && view === 'file' && displayedPath) {
      // The whole file may have been scrolled since it opened, so the line shown at the top now is kept, not the line it opened on.
      const top = viewTop()
      const visible = fileTopRef.current ? firstVisibleFileLine(fileTopRef.current, top) : null
      restoreDiffAnchor.current = visible ? { path: displayedPath, ...visible } : fileAnchor?.path === displayedPath ? { path: displayedPath, line: fileAnchor.line } : null
      if (restoreDiffAnchor.current) setWholeFileLine({ diffKey, line: restoreDiffAnchor.current.line })
    }
    onViewChange(next)
  }

  useLayoutEffect(() => {
    const place = placeToRestore !== restoredPlace.current ? placeToRestore : null
    const wanted = restoreDiffAnchor.current ?? place
    if (view !== 'diff' || !wanted || wanted.path !== displayedPath || (wanted === restoreDiffAnchor.current && wholeFileLine?.diffKey !== diffKey)) return
    if (place?.anchor && wanted === place && bodyRef.current && !renderedMarkdownDiff) {
      scrollController(bodyRef.current).restore(place.anchor)
      restoredPlace.current = place
      return
    }
    if (!renderedMarkdownDiff && bodyRef.current && displayedPath) {
      const row = displayLines[lineIndexAtOrAfter(displayLines, wanted.line)]
      const number = row?.newLine ?? row?.oldLine
      if (number) {
        const id = diffLineId(displayedPath, row.newLine ? 'new' : 'old', number)
        scrollController(bodyRef.current).reveal(id, wanted.top === undefined
          ? { align: 'center' } : { offset: wanted.top - viewTop() })
      }
      restoreDiffAnchor.current = null
      restoredPlace.current = placeToRestore
      return
    }
    const candidates = Array.from(fileTopRef.current?.querySelectorAll<HTMLElement>('[data-file-anchor]') ?? [])
    const target = candidates.reduce<HTMLElement | null>((best, node) => {
      const distance = Math.abs(Number(node.dataset.fileAnchor) - wanted.line)
      const bestDistance = best ? Math.abs(Number(best.dataset.fileAnchor) - wanted.line) : Number.POSITIVE_INFINITY
      return distance < bestDistance ? node : best
    }, null)
    if (target && wanted.top !== undefined) scrollNearestBy(bodyRef.current, target, target.getBoundingClientRect().top - wanted.top)
    else target?.scrollIntoView?.({ behavior: 'auto', block: 'center' })
    restoreDiffAnchor.current = null
    restoredPlace.current = placeToRestore
  }, [diffKey, displayLines, displayedPath, layout, placeToRestore, renderedMarkdownDiff, view, wholeFileLine])

  useLayoutEffect(() => {
    if (historyStart || historyScroll.current === null || !bodyRef.current) return
    historyScroll.current()
    historyScroll.current = null
  }, [historyStart])

  return {
    ...props, allowFileView: props.allowFileView ?? true,
    displayedIndex, displayedPath, selectedDiff, selectionMissing, selectFile, selectRelative, collapsed, setCollapsed,
    reviewState, threadCount, isReviewed, reviewedCount, fileSearch, setFileSearch, fileSearchMatches, displayedFileMatchIndex,
    fileLineCounts, navigateFileSearch, fileListMode, changeFileListMode, lineTotals, summaryPinned,
    treeHidden, treeWidth, commitTreeWidth, treeButtonRef, treePopoverOpen, setTreeOpened, toggleTree,
    outline, outlineAvailable, outlineButtonRef, outlinePopoverOpen, setOutlineOpened, toggleOutline, outlineHidden,
    selectOutlineEntry, locateOutlineEntry, shownOutlineTarget, jumpToLine, fileTopRef, bodyRef, diffScrollRef,
    display, features, fileFeatures, layout, changeLayout, wrapLines, toggleWrapLines, whitespaceIgnored, toggleWhitespace,
    renderedMarkdownDiff, markdownDiff, toggleMarkdown, viewPrefs, setViewPrefs, canBlame, blameOpen,
    openHistory, closeHistory, historyStart, setHistory, maximized, setMaximized, toggleMaximized, toggleReviewed, changeFileView,
    diffSearch, setDiffSearch, searchQuery, searchMatches, activeSearchResultIndex, setActiveSearch, navigateSearch,
    currentSearchMatch, selectedLineIndex, diffKey, displayLines, parsed, hunks, fileAnchor,
    omittedKey, omitted, reportOmitted, comparedDiff, lineCounts, commentable, commentsEnabled, whitespaceOnlyFile,
  }
}

export const DiffSession = createContext<ReturnType<typeof useSessionState> | null>(null)

export function useDiffSession() {
  const session = useContext(DiffSession)
  if (!session) throw new Error('DiffSession provider required')
  return session
}

const NO_HUNKS: DiffHunk[] = []
const NO_OUTLINE: DiffOutline = { entries: [], omitted: 0 }
/** One object: one made in the render would leave React Compiler unable to keep the memos that read the diff. */
const OMITTED_LOADING: OmittedDiffRead = { status: 'loading' }

/** The length and a 32-bit FNV-1a hash of a text: short, and different for a changed text except in a rare collision. */
function textFingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  return `${text.length}:${hash >>> 0}`
}
/** The rendered change block nearest a line; with no new-side line left, the last, as what it removed ends the file. */
function markdownBlockFor(blocks: HTMLElement[], line: number | null): HTMLElement | null {
  if (line === null) return blocks.at(-1) ?? null
  return blocks.reduce<HTMLElement | null>((best, node) => !best || Math.abs(Number(node.dataset.fileAnchor) - line) < Math.abs(Number(best.dataset.fileAnchor) - line) ? node : best, null)
}
/** Each file's line counts, kept with its diff, so a page of the diff arriving counts only the files it brings. */
const countedLines = new WeakMap<Diff, DiffLineCounts>()
const countedLinesWithoutWhitespace = new WeakMap<Diff, DiffLineCounts>()

function fileLinesCounted(diff: Diff, whitespaceIgnored: boolean): DiffLineCounts {
  const cache = whitespaceIgnored ? countedLinesWithoutWhitespace : countedLines
  let counts = cache.get(diff)
  if (!counts) {
    counts = whitespaceIgnored ? linesCounted(ignoreWhitespaceChanges(parseDiff(diff.diff, diff.oldPath, diff.newPath).lines).lines) : countDiffLines(diff.diff)
    cache.set(diff, counts)
  }
  return counts
}
type DiffLayout = 'unified' | 'split'
export const DEFAULT_TREE_WIDTH = columnWidths.navigator
export const MIN_TREE_WIDTH = 160
export const MAX_TREE_WIDTH = 600

const treeHiddenPreference = createPreference('diff-file-tree-hidden', raw => raw === 'true', false, { scope: 'device' })
const treeWidthPreference = createPreference<number>('diff-file-tree-width', raw => {
  const width = Number(raw)
  return width >= MIN_TREE_WIDTH && width <= MAX_TREE_WIDTH ? width : undefined
}, DEFAULT_TREE_WIDTH, { scope: 'device' })
const outlineHiddenPreference = createPreference('diff-outline-hidden', raw => raw === 'true', false, { scope: 'device' })
const diffLayoutPreference = createPreference<DiffLayout>('diff-layout', raw => raw === 'split' ? 'split' : 'unified', 'unified', { scope: 'device' })
const ignoreWhitespacePreference = createPreference('diff-ignore-whitespace', raw => raw === 'true', false, { scope: 'device' })
const wrapLinesPreference = createPreference('diff-wrap-lines', raw => raw !== 'false', true, { scope: 'device' })

function linesCounted(lines: ParsedLine[]): DiffLineCounts {
  const counts = { added: 0, removed: 0 }
  for (const line of lines) {
    if (line.kind === 'add') counts.added += 1
    else if (line.kind === 'remove') counts.removed += 1
  }
  return counts
}
/** The index of the first line at or after new-file line `line`, or the last line. */
export function lineIndexAtOrAfter(lines: ParsedLine[], line: number): number {
  const index = lines.findIndex((item) => (item.newLine ?? 0) >= line)
  return index < 0 ? lines.length - 1 : index
}

/** How often, at most, the line at the top is noted while the page scrolls, in milliseconds. */
const SHOWN_PLACE_INTERVAL = 100

/** The first diff row or rendered Markdown change on screen below `top` that has a new-side line, with where it is. */
function firstVisibleDiffLine(root: HTMLElement, top: number): ShownPlace | null {
  const bottom = globalThis.innerHeight || 1000
  const nodes = root.querySelectorAll<HTMLElement>('[data-file-anchor]')
  // The rows are in page order, so the first one reaching below `top` is found by halving rather than by measuring every row above it.
  let low = 0
  let high = nodes.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (nodes[middle].getBoundingClientRect().bottom > top + 2) high = middle
    else low = middle + 1
  }
  for (let index = low; index < nodes.length; index += 1) {
    const rect = nodes[index].getBoundingClientRect()
    if (rect.top >= bottom - 2) return null
    const line = Number(nodes[index].dataset.fileAnchor)
    if (Number.isSafeInteger(line) && line > 0) return { line, top: rect.top }
  }
  return null
}
