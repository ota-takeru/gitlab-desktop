import { createPreference, usePreference } from '../../app/preferences/store'
import { createContext, useContext, useCallback, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Diff, Discussion, Draft, Position } from '../../types/gitlab'
import { columnWidths } from '../../tokens'
import { diffFileOrder, fileListPreference, useShownFile } from './diffFileOrder'
import { matchesFilePath } from './filePathSearch'
import { diffOutline, outlineEntryAt, type DiffOutline, type OutlineEntry } from './diffOutline'
import { matchesPosition, diffLineId } from './diffShared'
import { firstVisibleFileLine, anchorLine, revealMarkdown } from './diffPositions'
import type { HistoryCursor } from './lineHistory'
import { useCommands, useDismiss } from '../../app/commands/useCommands'
import { returnFocus } from '../../app/commands/returnFocus'
import { useScreenActive } from '../../app/stack/context'
import { isEditableTarget } from '../../lib/eventTargets'
import type { MarkdownRepositoryFile } from '../../lib/markdownLinks'
import { renderedFileKind } from '../../lib/renderedFiles'
import { firstChangedFileLine } from './fullFileAnnotations'
import type { ThreadActions } from './DiffThreads'
import type { OlderDiscussions } from './DiscussionList'
import { threadCountsByFile, threadAt } from './diffLineThreads'
import { revealThread } from './discussionScroll'
import { nextMatch, sameMatch, selectedCode, useFindMatches, type FindMatch } from './diffFind'
import { countDiffLines, ignoreWhitespace as ignoreWhitespaceChanges, parseDiff, type DiffHunk, type DiffLineCounts, type ParsedDiff, type ParsedLine } from './diffParser'
import { canReadOmittedDiff, isDiffOmitted, type OmittedDiffRead } from './omittedDiff'
import type { SuggestionActions } from './SuggestionBlock'
import { useReviewedFiles, type ReviewedFileContext } from './useReviewedFiles'
import { scrollController, type ScrollAnchor } from '../../ui/scrollController'
import { useMaximize } from '../../app/shell/useMaximize'
import { type ShownPlace, useDiffShownPlaces, useDiffViewPrefs, type DiffViewPrefs } from './diffViewPrefs'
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
  /** The discussions before the loaded ones: while there are any, some line comments may be missing. */
  olderDiscussions?: OlderDiscussions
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
  /**
   * The linked clone, for a diff of its local changes: images of the two versions are read from it. `before` is the
   * commit compared from, `after` a commit; without it the changes end in the working tree.
   */
  localSource?: { sessionId: string; projectId: string; sourceBranch?: string; before?: string; after?: string }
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
  const { allowComments = true, discussions, fileContent, fileLoading, fileSource, lineComposer, localSource, onSelectFile, onViewChange, reviewContext, revision = '', selectedPosition, showMissingSelection = false } = props
  const [fileListMode, changeFileListMode] = usePreference(fileListPreference)
  // In the order of the file list on screen, which the keys, the counts and the search follow.
  const diffs = useMemo(() => diffFileOrder(props.diffs, fileListMode), [props.diffs, fileListMode])
  const selectedFile = useShownFile(diffs, props.selectedFile, revision)
  const selectedDiffIndex = diffs.findIndex((diff) => (diff.newPath || diff.oldPath) === selectedFile)
  const selectionMissing = showMissingSelection && selectedFile !== null && selectedDiffIndex < 0 && diffs.length > 0
  const displayedIndex = selectedDiffIndex >= 0 ? selectedDiffIndex : diffs.length > 0 && !selectionMissing ? 0 : -1
  const selectedDiff = displayedIndex >= 0 ? diffs[displayedIndex] : undefined
  // A deleted file has no whole form: its diff holds every line of it. The view chosen stays for the other files.
  const view = selectedDiff?.deletedFile ? 'diff' : props.view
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
  const renderedKind = renderedFileKind(displayedPath)
  // Compared here and not passed on: React Compiler would not keep an object made from the call's result.
  const imageOnly = renderedKind === 'image'
  const svgFile = renderedKind === 'svg'
  const htmlFile = renderedKind === 'html'
  const markdownDiff = renderedKind === 'markdown'
  const versions = selectedDiff ? fileVersionSources(selectedDiff, fileSource, localSource) : NO_VERSIONS
  const imageReadable = Boolean(versions.before || versions.after)
  // An image other than an SVG is not text, so there is nothing to compare its lines from.
  const omittedKey = selectedDiff && !(imageOnly && imageReadable) && isDiffOmitted(selectedDiff) && canReadOmittedDiff(selectedDiff, fileSource) ? `${fileSource?.sessionId}\0${fileSource?.projectId}\0${fileSource?.beforeSha ?? ''}\0${fileSource?.sha}\0${selectedDiff.oldPath}\0${selectedDiff.newPath}` : null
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
  // The rendered form this diff can be switched to and from; another image is always shown as one.
  const htmlReadable = Boolean(fileSource || typeof fileContent === 'string' || fileLoading || selectedDiff?.newFile || selectedDiff?.deletedFile)
  const diffPreview: DiffPreviewKind | null = markdownDiff ? 'markdown' : htmlFile && htmlReadable ? 'html' : svgFile && imageReadable ? 'svg' : null
  const [markdownModes, setMarkdownModes] = useState(() => new Map<string, 'preview' | 'source'>())
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  const [findOpen, setFindOpen] = useState(false)
  /** Kept while the search is closed, to be there when it opens again. */
  const [findText, setFindText] = useState('')
  const diffSearch = findOpen ? findText : ''
  const searching = Boolean(diffSearch.trim())
  const positionKey = selectedPosition ? `${selectedPosition.newPath}:${selectedPosition.oldPath}:${selectedPosition.oldLine ?? ''}:${selectedPosition.newLine ?? ''}` : ''
  const markdownModeKey = `${diffKey}\0${positionKey}`
  const commentTargetsFile = Boolean(selectedPosition && displayedPath && (selectedPosition.newPath === displayedPath || selectedPosition.oldPath === displayedPath))
  const markdownMode = markdownModes.get(markdownModeKey)
  // An incoming line-comment link opens the source diff; normal Markdown files
  // open a rendered, change-only preview. Explicit mode choices take precedence.
  const diffPreviewed = diffPreview !== null
    && (markdownMode ? markdownMode === 'preview' : !commentTargetsFile && !prefersSource(viewPrefs, diffPreview))
  const previewed = diffPreviewed && !searching
  /** Whether the file shows a rendered form of its text while nothing is searched for: that form has no lines to find. */
  const renderedAtRest = view === 'file' ? renderedKind !== null && !imageOnly && !viewPrefs.fileSource : diffPreviewed
  const renderedMarkdownDiff = markdownDiff && previewed && parsed.status === 'valid'
  const renderedImageDiff = imageReadable && (imageOnly || (svgFile && previewed))
  const renderedHtmlDiff = htmlFile && previewed && parsed.status === 'valid' && (comparedDiff !== null || !isDiffOmitted(selectedDiff))
  const selectedLineIndex = parsed.status === 'valid' && selectedPosition ? displayLines.findIndex((line) => matchesPosition(line, selectedPosition)) : -1
  const [fileSearch, setFileSearch] = useState('')
  const whole = view === 'file' && displayedPath !== null ? { path: displayedPath, content: fileContent, diffLines: parsed.status === 'valid' ? parsed.lines : NO_LINES } : null
  const { query: searchQuery, matches: searchMatches } = useFindMatches({
    text: diffSearch, diffs, whitespaceIgnored,
    compared: comparedDiff === null ? null : { index: displayedIndex, lines: displayLines },
    file: whole,
  })
  /** The match shown last. A new object for each step, so that stepping to the only match shows it again. */
  const [activeSearch, setActiveSearch] = useState<{ query: string; match: FindMatch } | null>(null)
  const activeMatch = activeSearch?.query === searchQuery ? activeSearch.match : null
  const activeSearchResultIndex = activeMatch ? searchMatches.findIndex((match) => sameMatch(match, activeMatch)) : -1
  const shownMatch = activeSearchResultIndex >= 0 && activeMatch?.path === displayedPath ? activeMatch : null
  const currentSearchMatch = shownMatch?.side === 'diff' ? shownMatch.line : -1
  // A file chosen again, or shown again in a diff made anew for the same revision, opens where it was left,
  // unless a comment link or a search hit points into it.
  const [placedKey, setPlacedKey] = useState<string | null>(null)
  // A comment's position is gone to once. After that the place is the reader's: another file, tab or option does not lead back to it.
  const [placedPosition, setPlacedPosition] = useState<Position>()
  const reachedPosition = useRef<Position>(undefined)
  // A comment on the whole file, or on a line the diff leaves out, is gone to by its thread.
  const selectedThreadId = selectedPosition && commentTargetsFile && selectedLineIndex < 0 ? threadAt(discussions, selectedPosition)?.id : undefined
  const positionIsNew = view === 'diff' && (selectedLineIndex >= 0 || selectedThreadId !== undefined) && selectedPosition !== placedPosition
  if (positionIsNew) setPlacedPosition(selectedPosition)
  if (placedKey !== placeKey) {
    setPlacedKey(placeKey)
    const place = placeKey && !positionIsNew && currentSearchMatch < 0 ? shownPlaces.get(placeKey) : undefined
    if (displayedPath && place) {
      if (view === 'file') setFileAnchor({ path: displayedPath, ...place })
      else setPlaceToRestore({ path: displayedPath, ...place })
    }
  }
  const lineIndices = useMemo(() => {
    const indices = new Map<string, number>()
    if (displayedPath) displayLines.forEach((line, index) => {
      if (line.oldLine) indices.set(diffLineId(displayedPath, 'old', line.oldLine), index)
      if (line.newLine) indices.set(diffLineId(displayedPath, 'new', line.newLine), index)
    })
    return indices
  }, [displayLines, displayedPath])
  const reviewState = useReviewedFiles(reviewContext, diffs)
  const fileSearchMatches = useMemo(() => {
    const query = fileSearch.trim().toLocaleLowerCase()
    return diffs.map((diff, index) => ({ diff, index, path: diff.newPath || diff.oldPath }))
      .filter(({ path }) => matchesFilePath(path, query))
  }, [diffs, fileSearch])
  const [layout, setLayout] = usePreference(diffLayoutPreference)
  const layoutAnchor = useRef<ScrollAnchor | null>(null)
  const changeLayout = (next: DiffLayout) => {
    if (next === layout) return
    const body = bodyRef.current
    layoutAnchor.current = body ? scrollController(body).save('top', id => lineIndices.has(id)) : null
    setLayout(next)
  }
  const revealRow = useCallback((index: number, align: 'start' | 'center', focus = false) => {
    const line = displayLines[index]
    const host = bodyRef.current
    if (!line || !host || !displayedPath) return
    const number = line.newLine ?? line.oldLine
    if (number) scrollController(host).reveal(diffLineId(displayedPath, line.newLine ? 'new' : 'old', number), { align, focus })
  }, [displayLines, displayedPath])
  const fileDisplay: FileDisplay = !selectedDiff ? { kind: 'unavailable', reason: 'none-selected' }
    : view === 'file' ? { kind: 'file', render: imageOnly ? 'image' : viewPrefs.fileSource || searching ? 'source' : markdownDiff ? 'markdown' : htmlFile ? 'html' : svgFile ? 'image' : 'source' }
    : renderedImageDiff ? { kind: 'diff', render: 'image' }
    : comparedDiff === null && isDiffOmitted(selectedDiff) ? { kind: 'unavailable', reason: selectedDiff.tooLarge ? 'too-large' : 'omitted' }
    : parsed.status !== 'valid' ? { kind: 'unavailable', reason: 'unparsed' }
    : renderedMarkdownDiff ? { kind: 'diff', render: 'markdown' } : renderedHtmlDiff ? { kind: 'diff', render: 'html' } : { kind: 'diff', render: 'lines', layout }
  const display: FileDisplay = historyStart ? { kind: 'history', start: historyStart } : fileDisplay
  const features = displayFeatures(display)
  // The file stays mounted behind history with its editors and blame provider intact.
  const fileFeatures = displayFeatures(fileDisplay)
  // Which switch the heading has. A string, so that the heading keeps its buttons while the display is worked out again.
  const previewSwitch = display.kind === 'diff' && !searching ? diffPreview : null
  const toggleDiffPreview = () => {
    if (!diffPreview) return
    setMarkdownModes(current => new Map(current).set(markdownModeKey, previewed ? 'source' : 'preview'))
    setViewPrefs(sourceChoice(diffPreview, previewed))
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

  /** The matches are not those of the text yet, or the whole file is still being read. */
  const matchesPending = searchQuery !== diffSearch || (view === 'file' && fileLoading)
  /** A step asked for before the matches were there. */
  const waitingStep = useRef<-1 | 1 | null>(null)
  const stepFind = (direction: -1 | 1) => {
    if (matchesPending) {
      waitingStep.current = direction
      return
    }
    // A file chosen since the last match is searched from where it is on screen.
    const from = activeMatch && activeMatch.path === chosenPath.current ? activeMatch : null
    const match = nextMatch(searchMatches, direction, from, { path: chosenPath.current, at: chosenPath.current === displayedPath ? placeOnScreen() : 0 }, diffs.map((diff) => diff.newPath || diff.oldPath))
    if (!match) return
    setActiveSearch({ query: searchQuery, match })
    if (historyStart) {
      // The match comes into view in place of what the history was opened from.
      historyScroll.current = null
      setHistory(null)
    }
    if (match.path !== displayedPath) selectFile(match.path)
  }
  const placeOnScreen = () => {
    const host = bodyRef.current
    if (!host || historyStart) return 0
    if (view === 'file') return firstVisibleFileLine(host)?.line ?? 0
    const edge = scrollController(host).edgeItem('top', id => lineIndices.has(id))
    return edge ? lineIndices.get(edge.id)! : 0
  }
  const takeWaitingStep = useEffectEvent(() => {
    const direction = waitingStep.current
    if (direction === null || matchesPending) return
    waitingStep.current = null
    stepFind(direction)
  })
  useLayoutEffect(() => { takeWaitingStep() }, [diffSearch, matchesPending])

  /** Counts the requests to search, each of which puts the keyboard in the field again. */
  const [findRequest, setFindRequest] = useState(0)
  const findBarRef = useRef<HTMLDivElement>(null)
  /** What had the keyboard when the search was opened. */
  const beforeFind = useRef<HTMLElement | null>(null)
  const changeFind = (open: boolean, text: string) => {
    // A rendered form shows its source while it is searched, at the same place, and comes back there.
    if ((open && Boolean(text.trim())) !== searching && renderedAtRest && bodyRef.current && displayedPath) {
      const visible = firstVisibleFileLine(bodyRef.current)
      if (visible && view === 'file') setFileAnchor({ path: displayedPath, line: visible.line, top: visible.top })
      else if (visible) {
        restoreDiffAnchor.current = { path: displayedPath, line: visible.line, top: visible.top }
        setWholeFileLine({ diffKey, line: visible.line })
      }
    }
    if (!open || text !== findText) {
      setActiveSearch(null)
      waitingStep.current = null
    }
    setFindOpen(open)
    setFindText(text)
  }
  const openFind = () => {
    const focused = document.activeElement
    if (focused instanceof HTMLElement && !findBarRef.current?.contains(focused)) beforeFind.current = focused
    changeFind(true, selectedCode(bodyRef.current) || findText)
    setFindRequest(count => count + 1)
  }
  const closeFind = () => {
    const before = beforeFind.current
    // A comment being written gets the keyboard back while it is on screen; otherwise it goes on from the line found.
    const line = shownMatch && bodyRef.current ? scrollController(bodyRef.current).element(matchLineId(shownMatch, displayLines)) : null
    returnFocus(before?.isConnected && isEditableTarget(before) ? before : line ?? before, findBarRef.current)
    beforeFind.current = null
    changeFind(false, findText)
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
    if (!renderedMarkdownDiff) return revealRow(entry.lineIndex, 'start')
    if (bodyRef.current) revealMarkdown(bodyRef.current, 'change', entry.anchorLine, 0)
  })
  useLayoutEffect(() => {
    if (outlineTarget) scrollToOutlineTarget(outlineTarget)
  }, [outlineTarget])
  const jumpToLine = useCallback((lineIndex: number) => setOutlineTarget({ diffKey, entry: { anchorLine: displayLines[lineIndex]?.newLine ?? null, lineIndex } }), [diffKey, displayLines])
  const locateOutlineEntry = useCallback((): number | null => {
    const host = bodyRef.current
    if (!host) return null
    const edge = scrollController(host).edgeItem('top', id => renderedMarkdownDiff ? id.startsWith('change:') : lineIndices.has(id))
    if (!edge) return host.scrollTop === 0 ? 0 : null
    if (renderedMarkdownDiff) return outlineEntryAt(outline.entries, anchorLine(edge.id), 'anchorLine')
    return outlineEntryAt(outline.entries, lineIndices.get(edge.id)!, 'lineIndex')
  }, [lineIndices, outline, renderedMarkdownDiff])

  const active = useScreenActive()
  const composerOpen = Boolean(lineComposer)
  // A newly chosen file starts at its top, with the panel in view where the page around it scrolls. The effects below
  // then move to a comment's line, a match or where the file was left.
  const fileTopRef = useRef<HTMLDivElement>(null)
  const shownPath = useRef(displayedPath)
  useLayoutEffect(() => {
    if (shownPath.current === displayedPath) return
    shownPath.current = displayedPath
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0
      bodyRef.current.scrollLeft = 0
    }
    const top = fileTopRef.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView?.({ behavior: 'auto', block: 'start' })
  }, [displayedPath])

  useLayoutEffect(() => {
    if (!active || view !== 'diff' || !placedPosition || selectedPosition !== placedPosition || reachedPosition.current === placedPosition) return
    if (selectedLineIndex >= 0) {
      reachedPosition.current = placedPosition
      revealRow(selectedLineIndex, 'center', !composerOpen)
    } else if (selectedThreadId !== undefined && bodyRef.current && revealThread(bodyRef.current, selectedThreadId, true)) reachedPosition.current = placedPosition
  }, [active, composerOpen, placedPosition, revealRow, selectedLineIndex, selectedPosition, selectedThreadId, view])

  useLayoutEffect(() => {
    if (currentSearchMatch >= 0 && view === 'diff') revealRow(currentSearchMatch, 'center')
  }, [activeSearch, currentSearchMatch, layout, revealRow, view])

  useLayoutEffect(() => {
    if (view !== 'file' || !activeSearch || activeSearch.match.side === 'diff' || activeSearch.match.path !== displayedPath || !bodyRef.current) return
    scrollController(bodyRef.current).reveal(matchLineId(activeSearch.match), { align: 'center' })
  }, [activeSearch, displayedPath, view])

  useLayoutEffect(() => {
    if (layoutAnchor.current && bodyRef.current && currentSearchMatch < 0) {
      scrollController(bodyRef.current).restore(layoutAnchor.current)
    }
    layoutAnchor.current = null
  }, [layout, currentSearchMatch])

  const screenActive = useRef(active)
  useLayoutEffect(() => { screenActive.current = active })
  // The line at the top of the file is noted as the page scrolls, as the file's rows are gone by the time another file is chosen.
  // The listener is swapped as the new file's rows go in, so a scroll they cause is not noted for the file before.
  useLayoutEffect(() => {
    const root = fileTopRef.current
    if (!placeKey || !root) return
    const note = () => {
      const body = bodyRef.current
      if (!body) return
      const edge = scrollController(body).save('top', id => id.startsWith('line:'))
      const place = edge ? { anchor: edge, line: anchorLine(edge.id), top: edge.offset } : firstVisibleFileLine(body)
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
    maximizeAnchor.current = body && scrollController(body).save('top', id => id.startsWith('line:') || id.startsWith('block:') || id.startsWith('change:'))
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
  // An open search closes before that, and before anything else while the keyboard is in it.
  useDismiss(findOpen ? closeFind : toggleMaximized, { when: findOpen || maximized })
  useDismiss(closeFind, { scope: findBarRef, when: findOpen })
  // The webview has a search of its own for these keys, which reaches only the rows that are rendered. They are taken
  // from it even over a dialog or a menu, where they do nothing.
  const overScreen = (event: KeyboardEvent) => event.target instanceof Element && event.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null
  useCommands(null, [
    { id: 'find', run: event => { if (!overScreen(event)) openFind() } },
    { id: 'findNext', run: event => {
      if (overScreen(event)) return
      const direction = event.shiftKey ? -1 : 1
      if (findOpen) return stepFind(direction)
      openFind()
      waitingStep.current = direction
    } },
  ])

  // Marking a file reviewed opens the next file still to review, after it in the list and then from the top.
  const toggleReviewed = () => {
    if (!selectedDiff || !displayedPath) return
    const marking = !reviewState.isReviewed(displayedPath)
    reviewState.toggleReviewed(selectedDiff)
    if (!marking) return
    for (let step = 1; step < diffs.length; step += 1) {
      const candidate = diffs[(displayedIndex + step) % diffs.length]
      const path = candidate.newPath || candidate.oldPath
      if (reviewState.reviewablePaths.has(path) && !reviewState.isReviewed(path)) { selectFile(path); return }
    }
  }

  const changeFileView = (next: 'diff' | 'file') => {
    if (next === 'file' && displayedPath) {
      const visible = bodyRef.current && firstVisibleFileLine(bodyRef.current)
      const line = visible?.line ?? (commentTargetsFile ? selectedPosition?.newLine : undefined) ?? firstChangedFileLine(displayLines)
      setFileAnchor({ path: displayedPath, line, top: visible?.top })
      // The content is read for the file chosen, which the one the diff opened on is not yet.
      onSelectFile(displayedPath)
    }
    if (next === 'diff' && view === 'file' && displayedPath) {
      // The whole file may have been scrolled since it opened, so the line shown at the top now is kept, not the line it opened on.
      const visible = bodyRef.current && firstVisibleFileLine(bodyRef.current)
      restoreDiffAnchor.current = visible ? { path: displayedPath, ...visible } : fileAnchor?.path === displayedPath ? { path: displayedPath, line: fileAnchor.line } : null
      if (restoreDiffAnchor.current) setWholeFileLine({ diffKey, line: restoreDiffAnchor.current.line })
    }
    onViewChange(next)
  }

  useLayoutEffect(() => {
    const place = placeToRestore !== restoredPlace.current ? placeToRestore : null
    const wanted = restoreDiffAnchor.current ?? place
    if (view !== 'diff' || !wanted || wanted.path !== displayedPath || (wanted === restoreDiffAnchor.current && wholeFileLine?.diffKey !== diffKey)) return
    if (place?.anchor && wanted === place && bodyRef.current && lineIndices.has(place.anchor.id) && !renderedMarkdownDiff) {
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
          ? { align: 'center' } : { offset: wanted.top })
      }
      restoreDiffAnchor.current = null
      restoredPlace.current = placeToRestore
      return
    }
    if (bodyRef.current) revealMarkdown(bodyRef.current, 'change', wanted.line, wanted.top)
    restoreDiffAnchor.current = null
    restoredPlace.current = placeToRestore
  }, [diffKey, displayLines, displayedPath, layout, lineIndices, placeToRestore, renderedMarkdownDiff, view, wholeFileLine])

  useLayoutEffect(() => {
    if (historyStart || historyScroll.current === null || !bodyRef.current) return
    historyScroll.current()
    historyScroll.current = null
  }, [historyStart])

  return {
    ...props, diffs, selectedFile, view, allowFileView: (props.allowFileView ?? true) && !selectedDiff?.deletedFile,
    displayedIndex, displayedPath, selectedDiff, selectionMissing, selectFile, selectRelative, collapsed, setCollapsed,
    reviewState, threadCount, isReviewed, reviewedCount, fileSearch, setFileSearch, fileSearchMatches,
    fileLineCounts, fileListMode, changeFileListMode, lineTotals, summaryPinned,
    treeHidden, treeWidth, commitTreeWidth, treeButtonRef, treePopoverOpen, setTreeOpened, toggleTree,
    outline, outlineAvailable, outlineButtonRef, outlinePopoverOpen, setOutlineOpened, toggleOutline, outlineHidden,
    selectOutlineEntry, locateOutlineEntry, shownOutlineTarget, jumpToLine, fileTopRef, bodyRef, lineIndices,
    display, features, fileFeatures, layout, changeLayout, wrapLines, toggleWrapLines, whitespaceIgnored, toggleWhitespace,
    renderedMarkdownDiff, renderedImageDiff, renderedHtmlDiff, markdownDiff, previewSwitch, previewed, toggleDiffPreview, versions, viewPrefs, setViewPrefs, canBlame, blameOpen,
    openHistory, closeHistory, historyStart, setHistory, maximized, setMaximized, toggleMaximized, toggleReviewed, changeFileView,
    findOpen, findText, findRequest, findBarRef, openFind, closeFind, stepFind, changeFindText: (text: string) => changeFind(true, text),
    searching, searchQuery, searchMatches, activeSearchResultIndex, shownMatch, currentSearchMatch, selectedLineIndex, diffKey, displayLines, parsed, hunks, fileAnchor,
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
const NO_LINES: ParsedLine[] = []

/** The scroll area's name for a found line. */
function matchLineId(match: FindMatch, diffLines: readonly ParsedLine[] = []): string {
  if (match.side !== 'diff') return diffLineId(match.path, match.side, match.line)
  const line = diffLines[match.line]
  return diffLineId(match.path, line?.newLine ? 'new' : 'old', line?.newLine ?? line?.oldLine ?? 0)
}

/** The kinds of file whose diff has both a rendered and a source form, and where the reader's choice is kept. */
type DiffPreviewKind = 'markdown' | 'html' | 'svg'
const SOURCE_PREFERENCE = { html: 'htmlSource', markdown: 'markdownSource', svg: 'svgSource' } as const
const prefersSource = (prefs: DiffViewPrefs, kind: DiffPreviewKind) => prefs[SOURCE_PREFERENCE[kind]]
/** Apart from the hook, as React Compiler does not compile one that computes a property's name. */
const sourceChoice = (kind: DiffPreviewKind, source: boolean) => ({ [SOURCE_PREFERENCE[kind]]: source })

interface FileVersionSources { before?: MarkdownRepositoryFile; after?: MarkdownRepositoryFile }
const NO_VERSIONS: FileVersionSources = {}

/** Where the two versions of a changed file are read from; a new file has no earlier one and a deleted file no later one. */
function fileVersionSources(diff: Diff, source: DiffViewerProps['fileSource'], local: DiffViewerProps['localSource']): FileVersionSources {
  const oldPath = diff.oldPath || diff.newPath
  const newPath = diff.newPath || diff.oldPath
  if (source) return {
    before: !diff.newFile && source.beforeSha ? { path: oldPath, projectId: source.projectId, ref: source.beforeSha } : undefined,
    after: diff.deletedFile ? undefined : { path: newPath, projectId: source.projectId, ref: source.sha },
  }
  if (!local) return NO_VERSIONS
  const { after, before, projectId, sourceBranch } = local
  return {
    before: !diff.newFile && before ? { local: { revision: before, sourceBranch }, path: oldPath, projectId, ref: sourceBranch } : undefined,
    after: diff.deletedFile ? undefined : { local: { revision: after, sourceBranch }, path: newPath, projectId, ref: sourceBranch },
  }
}

const NO_OUTLINE: DiffOutline = { entries: [], omitted: 0 }
/** One object: one made in the render would leave React Compiler unable to keep the memos that read the diff. */
const OMITTED_LOADING: OmittedDiffRead = { status: 'loading' }

/** The length and a 32-bit FNV-1a hash of a text: short, and different for a changed text except in a rare collision. */
function textFingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  return `${text.length}:${hash >>> 0}`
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
