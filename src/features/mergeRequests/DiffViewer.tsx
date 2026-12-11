import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import ErrorOutlineRoundedIcon from '../../ui/icons/ErrorOutlineRounded'
import DoneRoundedIcon from '../../ui/icons/DoneRounded'
import VerticalSplitOutlinedIcon from '../../ui/icons/VerticalSplitOutlined'
import WrapTextRoundedIcon from '../../ui/icons/WrapTextRounded'
import ViewStreamOutlinedIcon from '../../ui/icons/ViewStreamOutlined'
import AccountTreeOutlinedIcon from '../../ui/icons/AccountTreeOutlined'
import KeyboardArrowLeftRoundedIcon from '../../ui/icons/KeyboardArrowLeftRounded'
import KeyboardArrowRightRoundedIcon from '../../ui/icons/KeyboardArrowRightRounded'
import ViewSidebarOutlinedIcon from '../../ui/icons/ViewSidebarOutlined'
import ViewListOutlinedIcon from '../../ui/icons/ViewListOutlined'
import TocRoundedIcon from '../../ui/icons/TocRounded'
import CloseFullscreenRoundedIcon from '../../ui/icons/CloseFullscreenRounded'
import OpenInFullRoundedIcon from '../../ui/icons/OpenInFullRounded'
import Box from '@mui/material/Box'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Popover from '@mui/material/Popover'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '../../ui/Tooltip'
import Typography from '@mui/material/Typography'
import InputAdornment from '@mui/material/InputAdornment'
import { memo, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { hairline, panelFrame } from '../../components/hairline'
import { gridLine } from '../../theme'
import type { Diff, Discussion, Draft, FileQuery, Position } from '../../types/gitlab'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { ColumnResizeHandle } from './ColumnResizeHandle'
import { DiffFileTree, FileThreadMark } from './DiffFileTree'
import { FILE_LIST_MODE_KEY, readFileListMode, splitPath, type FileListMode } from './diffFileOrder'
import { matchesFilePath } from './filePathSearch'
import type { GapExpansion } from './DiffGap'
import { SplitDiff, UnifiedDiff, type LineSelection, type RowSelection } from './DiffRows'
import { DiffOutlineList } from './DiffOutlineList'
import { DiffOverviewRuler } from './DiffOverviewRuler'
import { diffGaps } from './diffGaps'
import { lineHasThreads } from './diffLineThreads'
import { foldRanges, useLineFolds } from './lineFolds'
import { diffOutline, outlineEntryAt, type DiffOutline, type OutlineEntry } from './diffOutline'
import { firstVisibleFileLine, LineCounts, matchesPosition, positionLineId, scrollNearestBy } from './diffShared'
import { FullFileView } from './FullFileView'
import { PathTooltip } from './PathTooltip'
import { useDiffTokens } from './useDiffTokens'
import { BlameProvider } from './BlamePanel'
import type { HistoryCursor } from './lineHistory'
import { LineHistoryView } from './LineHistoryView'
import { FetchedMarkdownDiffPreview, MarkdownDiffPreview } from './MarkdownDiffPreview'
import { isEditableTarget, isInsideControlGroup, isInsideMenu } from '../../lib/eventTargets'
import { isHtmlFilePath } from '../../lib/htmlFiles'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { markdownDiffNeedsFile } from './markdownDiff'
import { firstChangedFileLine } from './fullFileAnnotations'
import type { ThreadActions } from './DiffThreads'
import { fileRowLabel, fileRowNotes, lineKey, pendingDraftsByLine, sameThreadCount, threadCountsByFile, threadsByLine, type FileThreadCount } from './diffLineThreads'
import { languageForPath } from '../../lib/syntaxHighlight'
import { countDiffLines, ignoreWhitespace as ignoreWhitespaceChanges, parseDiff, sameLineCounts, type DiffHunk, type DiffLineCounts, type ParsedDiff, type ParsedLine } from './diffParser'
import { canReadOmittedDiff, isDiffOmitted, OmittedDiffReader, type OmittedDiffRead } from './omittedDiff'
import { positionLines } from './diffLineThreads'
import type { SuggestionActions } from './SuggestionBlock'
import { positionIndexRange, rangePosition } from './suggestions'
import { useReviewedFiles, type ReviewedFileContext } from './useReviewedFiles'
import { useT } from '../../i18n/useT'
import { useStableCallback } from '../shared/useStableCallback'
import { Row } from '../../components/Row'
import { DiffMaximizeContext, MAXIMIZED_SX } from './diffMaximize'
import { type ShownPlace, useDiffShownPlaces, useDiffViewPrefs } from './diffViewPrefs'

/** Keep the file list and code inside the window so long diffs scroll in place. */
/** Below the MR header, which stays at the top of the detail while it scrolls. */
const BELOW_DETAIL_HEADER = 'calc(var(--detail-header-height, 0px) + 8px)'
/**
 * The height of the file list and the file panel, whose code scrolls inside it. A screen that gives the diff its own
 * height sets `--diff-panel-height: 0px`, and the panel takes what is left of it; elsewhere it is the window below the header.
 */
const PANEL_HEIGHT = 'var(--diff-panel-height, calc(100dvh - var(--detail-header-height, 0px) - 16px))'
const EMPTY_PARSED_DIFF: ParsedDiff = { lines: [], status: 'valid' }
const READER_MOVES = ['wheel', 'pointerdown', 'keydown'] as const

interface DiffViewerProps {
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

// Memoized: MergeRequestDetail renders often, and the diff, with its toolbar and rows, rendered with it (the toolbar alone
// 1,631 renders when Changes opened, in the render audit of 2026-12-11). ChangesTab holds its props still.
export const DiffViewer = memo(function DiffViewer({ allowComments = true, allowFileView = true, diffs, discussionHeadSha, discussions, discussionsIncomplete = false, fileContent, fileLoading = false, fileSource, lineComposer, onComment, pendingDrafts, threadActions, onOpenDiscussion, onSelectFile, onViewChange, reviewContext, revision = '', selectedFile, selectedPosition, showMissingSelection = false, suggestionActions, summaryEnd, summaryLead, view }: DiffViewerProps) {
  const t = useT()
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
  const [placeToRestore, setPlaceToRestore] = useState<{ path: string; line: number; top: number } | null>(null)
  const restoredPlace = useRef<object | null>(null)
  // A file GitLab left the diff of out is compared here from its two versions. It stays read-only: GitLab has not stored these lines.
  const omittedKey = selectedDiff && isDiffOmitted(selectedDiff) && canReadOmittedDiff(selectedDiff, fileSource) ? `${fileSource?.sessionId}\0${fileSource?.projectId}\0${fileSource?.beforeSha ?? ''}\0${fileSource?.sha}\0${selectedDiff.oldPath}\0${selectedDiff.newPath}` : null
  const [omittedRead, setOmittedRead] = useState<{ key: string; read: OmittedDiffRead } | null>(null)
  const omitted: OmittedDiffRead | null = omittedKey ? omittedRead?.key === omittedKey ? omittedRead.read : { status: 'loading' } : null
  const reportOmitted = useCallback((read: OmittedDiffRead) => { if (omittedKey) setOmittedRead({ key: omittedKey, read }) }, [omittedKey])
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
  const historyScroll = useRef<{ element: HTMLElement; top: number } | null>(null)
  const openHistory = fileSource && displayedPath ? (start: HistoryCursor) => {
    const element = bodyRef.current ?? scrollParentOf(fileTopRef.current)
    historyScroll.current = { element, top: element.scrollTop }
    setHistory({ path: displayedPath, start })
    // The history opens at the top of the file panel, as the diff did.
    if (fileTopRef.current && fileTopRef.current.getBoundingClientRect().top < 0) fileTopRef.current.scrollIntoView({ block: 'start' })
  } : undefined
  const closeHistory = () => setHistory(null)
  const canBlame = Boolean(fileSource && displayedPath && selectedDiff && !selectedDiff.collapsed && !selectedDiff.tooLarge && (!selectedDiff.deletedFile || fileSource?.beforeSha))
  // GitLab's diff API has no whitespace option, so whitespace-only changes are folded here.
  const [whitespaceIgnored, setWhitespaceIgnored] = useState(readIgnoreWhitespace)
  const toggleWhitespace = () => {
    setWhitespaceIgnored(!whitespaceIgnored)
    saveIgnoreWhitespace(!whitespaceIgnored)
  }
  const [wrapLines, setWrapLines] = useState(readWrapLines)
  const toggleWrapLines = () => {
    setWrapLines(!wrapLines)
    saveWrapLines(!wrapLines)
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
  const shownDiffId = useMemo(() => shownDiffText === null ? '' : textFingerprint(shownDiffText), [shownDiffText])
  const diffKey = selectedDiff ? `${displayedPath}\0${shownDiffId}\0${whitespaceIgnored}` : ''
  const markdownDiff = Boolean(displayedPath && isMarkdownFilePath(displayedPath))
  const [markdownMode, setMarkdownMode] = useState<{ key: string; mode: 'preview' | 'source' } | null>(null)
  const [diffSearch, setDiffSearch] = useState('')
  const positionKey = selectedPosition ? `${selectedPosition.newPath}:${selectedPosition.oldPath}:${selectedPosition.oldLine ?? ''}:${selectedPosition.newLine ?? ''}` : ''
  const markdownModeKey = `${diffKey}\0${positionKey}`
  const commentTargetsFile = Boolean(selectedPosition && displayedPath && (selectedPosition.newPath === displayedPath || selectedPosition.oldPath === displayedPath))
  // An incoming line-comment link opens the source diff; normal Markdown files
  // open a rendered, change-only preview. Explicit mode choices take precedence.
  const renderedMarkdownDiff = markdownDiff && parsed.status === 'valid' && !diffSearch.trim()
    && (markdownMode?.key === markdownModeKey ? markdownMode.mode === 'preview' : !commentTargetsFile && !viewPrefs.markdownSource)
  // The whole file shown rendered has no code lines to wrap.
  const renderedFile = Boolean(displayedPath && (markdownDiff || isHtmlFilePath(displayedPath))) && !viewPrefs.fileSource
  const selectedLineIndex = useMemo(() => parsed.status === 'valid' && selectedPosition ? displayLines.findIndex((line) => matchesPosition(line, selectedPosition)) : -1, [displayLines, parsed.status, selectedPosition])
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
  // The rows down to the line put back are rendered with the first ones, so it can be found.
  // A line past the last hunk (left in the whole file) goes to the last row.
  const placeRow = placeToRestore?.path === displayedPath ? lineIndexAtOrAfter(displayLines, placeToRestore.line) : -1
  const diffScrollRef = useRef<HTMLDivElement | null>(null)
  const reviewState = useReviewedFiles(reviewContext, diffs)
  const fileSearchMatches = useMemo(() => {
    const query = fileSearch.trim().toLocaleLowerCase()
    return diffs.map((diff, index) => ({ diff, index, path: diff.newPath || diff.oldPath }))
      .filter(({ path }) => matchesFilePath(path, query))
  }, [diffs, fileSearch])
  const displayedFileMatchIndex = fileSearchMatches.findIndex(({ path }) => path === displayedPath)
  const [layout, setLayout] = useState<DiffLayout>(readDiffLayout)
  const [fileListMode, setFileListMode] = useState<FileListMode>(readFileListMode)
  const changeFileListMode = (next: FileListMode) => {
    setFileListMode(next)
    try { globalThis.localStorage?.setItem(FILE_LIST_MODE_KEY, next) } catch { /* The choice still applies until the viewer is reopened. */ }
  }
  const changeLayout = (next: DiffLayout) => {
    setLayout(next)
    saveDiffLayout(next)
  }
  const language = displayedPath ? languageForPath(displayedPath) : null
  // The diff key names the path, the diff text and the whitespace setting, which together decide the lines.
  const rowTokens = useDiffTokens(displayLines, language, !renderedMarkdownDiff, diffKey || null)
  const pageSearchMatches = useMemo(() => new Set(searchMatches.filter((match) => match.path === displayedPath).map((match) => match.lineIndex)), [displayedPath, searchMatches])
  const lineCounts = useMemo(() => linesCounted(displayLines), [displayLines])
  const commentable = allowComments && !selectedDiff?.collapsed && !selectedDiff?.tooLarge && parsed.status === 'valid'
  // Folded whitespace changes move lines, so new line comments wait until whitespace is shown again.
  const commentsEnabled = commentable && !whitespaceIgnored
  const lineThreads = useMemo(() => threadsByLine(discussions, selectedDiff, discussionHeadSha), [discussionHeadSha, discussions, selectedDiff])
  const composer = useMemo(() => commentsEnabled && lineComposer ? { key: lineKey(lineComposer.position), node: lineComposer.node, position: lineComposer.position } : undefined, [commentsEnabled, lineComposer])
  const draftsByLine = useMemo(() => pendingDraftsByLine(pendingDrafts, selectedDiff, discussionHeadSha), [discussionHeadSha, pendingDrafts, selectedDiff])
  const threadSessionId = fileSource?.sessionId
  const sharedMaximize = useContext(DiffMaximizeContext)
  const [ownMaximized, setOwnMaximized] = useState(false)
  const maximized = sharedMaximize ? sharedMaximize.maximized : ownMaximized
  const setMaximized = sharedMaximize ? sharedMaximize.setMaximized : setOwnMaximized
  // A discussion opens in the tab under the maximized diff.
  const openDiscussion = useMemo(() => onOpenDiscussion && ((id: string) => { setMaximized(() => false); onOpenDiscussion(id) }), [onOpenDiscussion, setMaximized])
  const threadView = useMemo(() => (discussions || composer || draftsByLine.size) && parsed.status === 'valid' ? { actions: threadActions, composer, drafts: draftsByLine, onOpen: openDiscussion, sessionId: threadSessionId, suggestionActions, threads: lineThreads.byLine } : undefined, [composer, discussions, draftsByLine, lineThreads.byLine, openDiscussion, parsed.status, suggestionActions, threadActions, threadSessionId])
  // Which lines hold something below them, apart from the handlers: the caller passes new ones with every render, and folds
  // or the ruler made from them would render every row again (all of a long file's, when a kept tab shows again).
  const threadsShown = threadView !== undefined
  const threadPlaces = useMemo(() => threadsShown ? { composer, drafts: draftsByLine, threads: lineThreads.byLine } : undefined, [composer, draftsByLine, lineThreads.byLine, threadsShown])

  // Lines chosen for a comment: the open editor's lines, or a range being chosen
  // with Shift+click, Shift+↑/↓ on the 「+」 buttons, or by dragging over the gutter.
  const hunks = parsed.hunks ?? NO_HUNKS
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
    diffScrollRef.current?.querySelector<HTMLElement>(`[data-line-action="${target}"]`)?.focus()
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
  const lineSelection: LineSelection = {
    isChosen: (index) => chosenRange !== null && index >= chosenRange[0] && index <= chosenRange[1],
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
      if (event.key === 'Escape' && choice?.focus != null) {
        event.preventDefault()
        event.stopPropagation()
        setLineChoice({ anchor: choice.anchor, diffKey, focus: null })
        return
      }
      if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      event.preventDefault()
      const anchor = choice && choice.focus === index ? choice.anchor : index
      const next = index + (event.key === 'ArrowUp' ? -1 : 1)
      if (!sameHunk(anchor, next)) return
      setLineChoice({ anchor, diffKey, focus: next === anchor ? null : next })
      focusAfterRender.current = next
    },
  }
  // The rows get handlers of one identity that run the latest choice, so a piece of rows renders again only for what it shows.
  const onLineAction = useStableCallback(lineSelection.onAction)
  const onLineDragStart = useStableCallback(lineSelection.onDragStart)
  const onLineDragOver = useStableCallback(lineSelection.onDragOver)
  const onLineKeyDown = useStableCallback(lineSelection.onKeyDown)
  const rowSelection = useMemo<RowSelection>(() => ({ onAction: onLineAction, onDragOver: onLineDragOver, onDragStart: onLineDragStart, onKeyDown: onLineKeyDown }), [onLineAction, onLineDragOver, onLineDragStart, onLineKeyDown])
  const pendingRangeLabel = choice && choice.focus !== null ? rangePosition(displayLines, hunks, Math.min(choice.anchor, choice.focus), Math.max(choice.anchor, choice.focus)) : undefined
  const threadCounts = useMemo(() => threadCountsByFile(discussions, diffs), [diffs, discussions])
  // The file list renders again only when what it shows changes, not for every render of the diff.
  const threadCount = useCallback((path: string) => threadCounts.get(path), [threadCounts])
  const { reviewedPaths } = reviewState
  const isReviewed = useCallback((path: string) => reviewedPaths.has(path), [reviewedPaths])
  const selectFile = useStableCallback(onSelectFile)
  const reviewedCount = reviewState.reviewedPaths.size

  // Unchanged lines between hunks open from the shown version of the file.
  const [shownGaps, setShownGaps] = useState<{ diffKey: string; shown: ReadonlyMap<string, number> }>({ diffKey: '', shown: NO_SHOWN_GAPS })
  const sourceSessionId = fileSource?.sessionId
  const sourceProjectId = fileSource?.projectId
  const sourceSha = fileSource?.sha
  // Relative images in rendered Markdown are read from the shown version.
  const markdownRepository = useMemo(() => sourceProjectId && sourceSha && displayedPath ? { projectId: sourceProjectId, path: displayedPath, ref: sourceSha } : undefined, [displayedPath, sourceProjectId, sourceSha])
  // The same query as the whole-file view, so both share one cached read.
  const gapQuery = useMemo<FileQuery | null>(() => sourceProjectId && sourceSha && displayedPath ? { kind: 'file', path: displayedPath, projectId: sourceProjectId, sha: sourceSha } : null, [displayedPath, sourceProjectId, sourceSha])
  const gapsExpandable = Boolean(selectedDiff && !selectedDiff.deletedFile && (comparedDiff !== null || (!selectedDiff.collapsed && !selectedDiff.tooLarge)) && parsed.status === 'valid')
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
  const markdownSource = useMemo(() => parsed.status === 'valid' ? { content: fileContent, diffLines: parsed.lines } : undefined, [fileContent, parsed])
  const markdownNeedsFile = useMemo(() => renderedMarkdownDiff && parsed.status === 'valid' && typeof fileContent !== 'string' && markdownDiffNeedsFile(displayLines, parsed.lines), [displayLines, fileContent, parsed, renderedMarkdownDiff])

  const navigateSearch = (direction: -1 | 1) => {
    if (searchMatches.length === 0) return
    let nextIndex: number
    if (activeSearchResultIndex < 0) nextIndex = direction > 0 ? 0 : searchMatches.length - 1
    else nextIndex = (activeSearchResultIndex + direction + searchMatches.length) % searchMatches.length
    const match = searchMatches[nextIndex]
    setActiveSearch({ query: searchQuery, path: match.path, lineIndex: match.lineIndex })
    onViewChange('diff')
    if (match.path !== displayedPath) onSelectFile(match.path)
  }

  const navigateFileSearch = (direction: -1 | 1) => {
    if (!fileSearch.trim() || fileSearchMatches.length === 0) return
    let nextIndex: number
    if (displayedFileMatchIndex < 0) nextIndex = direction > 0 ? 0 : fileSearchMatches.length - 1
    else nextIndex = (displayedFileMatchIndex + direction + fileSearchMatches.length) % fileSearchMatches.length
    onSelectFile(fileSearchMatches[nextIndex].path)
  }

  // The file tree takes its width plus the 12px gap beside it; it shows only when the diff keeps enough room beside it at the default width,
  // more for the side-by-side layout, and the reader can hide it. A wider choice gives way to the diff when the pane narrows.
  const rootRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(root)
    return () => observer.disconnect()
  }, [])
  const [treeHidden, setTreeHidden] = useState(readTreeHidden)
  const diffRoom = view === 'diff' && layout === 'split' ? 848 : 568
  const treeFits = width >= DEFAULT_TREE_WIDTH + 12 + diffRoom
  const treeShown = treeFits && !treeHidden
  const [treeWidth, setTreeWidth] = useState(readTreeWidth)
  const treeWidthLimit = Math.min(MAX_TREE_WIDTH, Math.max(DEFAULT_TREE_WIDTH, width - 12 - diffRoom))
  const shownTreeWidth = Math.min(treeWidth, treeWidthLimit)
  const treeRef = useRef<HTMLDivElement>(null)
  const commitTreeWidth = (next: number) => {
    setTreeWidth(next)
    // The drag set the style itself; this render may give the same width and so leave it alone.
    if (treeRef.current) treeRef.current.style.flexBasis = `${next}px`
    try { globalThis.localStorage?.setItem(TREE_WIDTH_KEY, String(next)) } catch { /* The choice still applies until the viewer is reopened. */ }
  }
  // Where the tree does not fit beside the diff, the same button opens it over the diff.
  const [treeButton, setTreeButton] = useState<HTMLElement | null>(null)
  const treePopoverOpen = !treeFits && treeButton !== null
  const selectFileInPopover = useStableCallback((path: string) => {
    setTreeButton(null)
    onSelectFile(path)
  })
  const toggleTree = (event: React.MouseEvent<HTMLElement>) => {
    if (!treeFits) { setTreeButton(event.currentTarget); return }
    setTreeHidden(treeShown)
    try { globalThis.localStorage?.setItem(TREE_HIDDEN_KEY, String(treeShown)) } catch { /* The choice still applies until the viewer is reopened. */ }
  }
  // Beside the tree the field only filters it, so it needs no buttons to step through matches.
  const fileSearchField = (inTree: boolean) => <TextField
              fullWidth
              onChange={(event) => setFileSearch(event.target.value)}
              placeholder={inTree ? t('review.fileTree.filter') : t('review.fileTree.search')}
              size="dense"
              value={fileSearch}
              slotProps={{ htmlInput: { 'aria-label': t('review.fileTree.search') }, input: { endAdornment: inTree ? undefined : <InputAdornment position="end"><Typography aria-live="polite" color="textSecondary" sx={{ minWidth: 48, textAlign: 'center' }} variant="caption">{fileSearch.trim() ? `${displayedFileMatchIndex >= 0 ? displayedFileMatchIndex + 1 : 0}/${fileSearchMatches.length}` : ''}</Typography><Tooltip title={t('review.fileTree.previousMatch')}><span><IconButton label={t('review.fileTree.previousMatch')} disabled={!fileSearch.trim() || fileSearchMatches.length === 0} onClick={() => navigateFileSearch(-1)}><KeyboardArrowUpRoundedIcon /></IconButton></span></Tooltip><Tooltip title={t('review.fileTree.nextMatch')}><span><IconButton label={t('review.fileTree.nextMatch')} disabled={!fileSearch.trim() || fileSearchMatches.length === 0} onClick={() => navigateFileSearch(1)}><KeyboardArrowDownRoundedIcon /></IconButton></span></Tooltip></InputAdornment> } }}
            />

  // The table of contents takes 220px plus the 12px gap beside the diff, and shows beside it only when the code keeps a readable width.
  // Otherwise the same list opens from the button in the file heading.
  const [outlineHidden, setOutlineHidden] = useState(readOutlineHidden)
  const [outlineButton, setOutlineButton] = useState<HTMLElement | null>(null)
  const outlineAvailable = view === 'diff' && !historyStart && parsed.status === 'valid' && displayLines.length > 0
  const outlineFits = width - (treeShown ? shownTreeWidth + 12 : 0) - 232 >= (layout === 'split' ? 848 : 720)
  const outlineShown = outlineAvailable && outlineFits && !outlineHidden
  const outlinePopoverOpen = outlineAvailable && !outlineFits && outlineButton !== null
  const outline = useMemo(() => outlineShown || outlinePopoverOpen ? diffOutline(displayLines, hunks, markdownDiff) : NO_OUTLINE, [displayLines, hunks, markdownDiff, outlinePopoverOpen, outlineShown])
  // An outline entry, or a line chosen in the overview ruler.
  const [outlineTarget, setOutlineTarget] = useState<{ diffKey: string; entry: Pick<OutlineEntry, 'anchorLine' | 'lineIndex'> } | null>(null)
  const shownOutlineTarget = outlineTarget?.diffKey === diffKey ? outlineTarget.entry : null
  const selectOutlineEntry = useStableCallback((entry: OutlineEntry) => {
    setOutlineTarget({ diffKey, entry })
    setOutlineButton(null)
  })
  const toggleOutline = (event: React.MouseEvent<HTMLElement>) => {
    if (!outlineFits) { setOutlineButton(event.currentTarget); return }
    setOutlineHidden(outlineShown)
    try { globalThis.localStorage?.setItem(OUTLINE_HIDDEN_KEY, String(outlineShown)) } catch { /* The choice still applies until the viewer is reopened. */ }
  }
  useLayoutEffect(() => {
    if (!outlineTarget || outlineTarget.diffKey !== diffKey) return
    const { entry } = outlineTarget
    const root = fileTopRef.current
    const target = renderedMarkdownDiff
      ? markdownBlockFor(Array.from(root?.querySelectorAll<HTMLElement>('[data-file-anchor]') ?? []), entry.anchorLine)
      : root?.querySelector(`[data-line-index="${entry.lineIndex}"]`)?.closest('.diff-row, .split-row')
    target?.scrollIntoView?.({ behavior: 'auto', block: 'start', inline: 'nearest' })
    // Only for this choice of an entry, not for later changes of the file shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlineTarget])
  const jumpToLine = useStableCallback((lineIndex: number) => setOutlineTarget({ diffKey, entry: { anchorLine: displayLines[lineIndex]?.newLine ?? null, lineIndex } }))
  /** The entry at the top of the view, read from what is on screen at that point: one lookup per frame, however long the file is. */
  const locateOutlineEntry = useStableCallback((): number | null => {
    const panel = fileTopRef.current?.getBoundingClientRect()
    const body = bodyRef.current?.getBoundingClientRect()
    if (!panel || !body) return null
    // Above the first line, as at the top of the page, the search field is at the point rather than a line.
    // The piece, not its first row: a row in a piece off screen has no layout to read, and asking would force one on every frame.
    const start = fileTopRef.current?.querySelector('.diff-chunk, [data-file-anchor]')
    if (start && start.getBoundingClientRect().top > body.top) return 0
    // All the elements at the point, as the popover's backdrop lies over the diff while it is open.
    const shown = document.elementsFromPoint?.(panel.left + panel.width / 2, body.top + 1) ?? []
    const nearest = (selector: string) => shown.map((node) => node.closest<HTMLElement>(selector)).find(Boolean)
    if (renderedMarkdownDiff) {
      const line = Number(nearest('[data-file-anchor]')?.dataset.fileAnchor)
      return Number.isSafeInteger(line) ? outlineEntryAt(outline.entries, line, 'anchorLine') : null
    }
    const row = nearest('.diff-row, .split-row')
    const index = Number((row?.dataset.lineIndex ? row : row?.querySelector<HTMLElement>('[data-line-index]'))?.dataset.lineIndex)
    return Number.isSafeInteger(index) ? outlineEntryAt(outline.entries, index, 'lineIndex') : null
  })

  const fileTreeContents = (select: (path: string) => void, withFilter: boolean) => <>
          <Row spacing={1} sx={{ ...hairline('bottom'), flexShrink: 0, pl: 1.5, pr: 0.5, py: 0.5 }}>
            <Typography color="textSecondary" variant="overline">{t('review.fileTree.title')}</Typography>
            <Typography color="textSecondary" sx={{ flex: 1 }} variant="caption">{fileSearchMatches.length}/{diffs.length}</Typography>
            <ToggleButtonGroup aria-label={t('review.fileTree.mode')} exclusive onChange={(_, next: FileListMode | null) => { if (next) changeFileListMode(next) }} size="small" value={fileListMode}>
              <Tooltip title={t('review.fileTree.treeTooltip')}><ToggleButton aria-label={t('review.fileTree.tree')} sx={{ px: 1, py: 0.25 }} value="tree"><AccountTreeOutlinedIcon fontSize="small" /></ToggleButton></Tooltip>
              <Tooltip title={t('review.fileTree.listTooltip')}><ToggleButton aria-label={t('review.fileTree.list')} sx={{ px: 1, py: 0.25 }} value="list"><ViewListOutlinedIcon fontSize="small" /></ToggleButton></Tooltip>
            </ToggleButtonGroup>
          </Row>
          {reviewState.enabled ? <Typography color="textSecondary" component="div" sx={{ ...hairline('bottom'), flexShrink: 0, lineHeight: gridLine(5), px: 1.5 }} variant="caption">{t('review.fileTree.reviewedCount', { reviewed: reviewedCount, total: diffs.length })}</Typography> : null}
          {/* The file-name search filters the tree, so it sits on top of it. */}
          {withFilter ? <Box sx={{ ...hairline('bottom'), flexShrink: 0, p: 0.5 }}>{fileSearchField(true)}</Box> : null}
          {/* The rows are buttons, not list items. */}
          <List component="div" disablePadding sx={{ overflowY: 'auto', p: 0.5 }}>
            {fileListMode === 'tree' ? <DiffFileTree displayedPath={displayedPath} entries={fileSearchMatches} expandAll={Boolean(fileSearch.trim())} fileMark={fileKindMark} isReviewed={isReviewed} lineCounts={fileLineCounts} onSelect={select} threadCount={threadCount} /> : <FileList displayedPath={displayedPath} entries={fileSearchMatches} isReviewed={isReviewed} lineCounts={fileLineCounts} onSelect={select} threadCount={threadCount} />}
            {fileSearchMatches.length === 0 ? <Box sx={{ p: 2 }}><Typography color="textSecondary" variant="caption">{diffs.length === 0 ? t('review.fileTree.empty') : t('review.fileTree.noMatch')}</Typography></Box> : null}
          </List>
  </>

  const composerOpen = Boolean(lineComposer)
  useLayoutEffect(() => {
    if (!selectedPosition || view !== 'diff' || selectedLineIndex < 0) return
    const wantedLineId = positionLineId(selectedPosition)
    const target = Array.from(diffScrollRef.current?.querySelectorAll<HTMLElement>('[data-line-id]') ?? [])
      .find((line) => line.dataset.lineId === wantedLineId)
    if (!target) return
    // A line comment editor under the line takes the focus itself.
    if (!composerOpen) target.focus({ preventScroll: true })
    target.scrollIntoView?.({ behavior: 'auto', block: 'center' })
  }, [composerOpen, layout, positionKey, selectedLineIndex, selectedPosition, view])

  useLayoutEffect(() => {
    if (currentSearchMatch < 0 || view !== 'diff') return
    const target = diffScrollRef.current?.querySelector<HTMLElement>('[data-search-active="true"]')
    target?.scrollIntoView?.({ behavior: 'auto', block: 'center' })
  }, [currentSearchMatch, layout, view])

  // A newly chosen file starts at its top, with the panel in view where the page around it scrolls
  // (and then moves to where it was left, as set when the file was chosen).
  const fileTopRef = useRef<HTMLDivElement>(null)
  const shownPath = useRef(displayedPath)
  useLayoutEffect(() => {
    if (shownPath.current === displayedPath) return
    shownPath.current = displayedPath
    if (bodyRef.current) bodyRef.current.scrollTop = 0
    const top = fileTopRef.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView?.({ behavior: 'auto', block: 'start' })
  }, [displayedPath])

  // The line at the top of the file is noted as the page scrolls, as the file's rows are gone by the time another file is chosen.
  // The listener is swapped as the new file's rows go in, so a scroll they cause is not noted for the file before.
  useLayoutEffect(() => {
    const root = fileTopRef.current
    if (!placeKey || !root) return
    const note = () => {
      const top = viewTop()
      const place = view === 'file' ? firstVisibleFileLine(root, top) : firstVisibleDiffLine(root, top)
      if (place) shownPlaces.set(placeKey, place)
    }
    let last = 0
    let pending: ReturnType<typeof setTimeout> | undefined
    // The file's own scroll area, or a box around it that scrolls the page, reports here.
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !(event.target.contains(root) || root.contains(event.target))) return
      // A tab left for another stays under it while that one fades in (see KeepAlive): the scroll is the other tab's,
      // and measuring here would lay out every diff row in the middle of the switch.
      if (root.closest('[data-screen-active]')?.getAttribute('data-screen-active') === 'false') return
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
  const summaryPinned = Boolean(summaryLead || summaryEnd)

  const fileHeaderRef = useRef<HTMLDivElement>(null)

  /** The row under the file heading when the view changes size, and how far below the heading it starts. */
  const maximizeAnchor = useRef<{ node: HTMLElement; offset: number } | null>(null)
  const toggleMaximized = useStableCallback(() => {
    const panel = fileTopRef.current?.getBoundingClientRect()
    const headerBottom = bodyRef.current?.getBoundingClientRect().top
    const shown = panel && headerBottom !== undefined ? document.elementsFromPoint?.(panel.left + panel.width / 2, headerBottom + 1) ?? [] : []
    // A thread or the row of omitted lines can be there instead of a line.
    const node = shown.map((element) => element.closest<HTMLElement>('.diff-row, .split-row, [data-file-anchor], [data-file-line]')).find(Boolean)
      ?? shown.find((element): element is HTMLElement => element instanceof HTMLElement && element !== fileTopRef.current && Boolean(fileTopRef.current?.contains(element)) && !fileHeaderRef.current?.contains(element))
    maximizeAnchor.current = node && headerBottom !== undefined ? { node, offset: node.getBoundingClientRect().top - headerBottom } : null
    setMaximized((value) => !value)
  })
  useLayoutEffect(() => {
    const anchor = maximizeAnchor.current
    const body = bodyRef.current
    const panel = fileTopRef.current
    maximizeAnchor.current = null
    if (!anchor || !body || !panel) return
    const keepPlace = () => {
      if (!anchor.node.isConnected) { stop(); return }
      scrollNearestBy(anchor.node, anchor.node.getBoundingClientRect().top - body.getBoundingClientRect().top - anchor.offset)
    }
    // The new width rewraps the lines, and the pieces off screen take their new heights later, so the place is held until the reader moves.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(keepPlace)
    const stop = () => {
      observer?.disconnect()
      for (const type of READER_MOVES) window.removeEventListener(type, stop, true)
    }
    keepPlace()
    observer?.observe(panel)
    for (const type of READER_MOVES) window.addEventListener(type, stop, { capture: true, passive: true })
    return stop
  }, [maximized])
  // Capture runs before the app's Esc, which would return to the list. What has the focus closes first, as there.
  const choosingLines = choice?.focus != null
  useEffect(() => {
    if (!maximized) return
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || isInsideControlGroup(event.target) || document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) return
      // A line choice being extended from its button ends first.
      if (choosingLines && event.target instanceof Element && event.target.closest('[data-line-action]')) return
      event.preventDefault()
      event.stopPropagation()
      toggleMaximized()
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [choosingLines, maximized, toggleMaximized])

  const selectRelative = (delta: number) => {
    const next = diffs[displayedIndex + delta]
    if (next) onSelectFile(next.newPath || next.oldPath)
  }

  // ] and [ step through the files, as the header buttons do, unless typing, in an open menu or in a dialog.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== ']' && event.key !== '[') return
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || isEditableTarget(event.target) || isInsideMenu(event.target) || document.querySelector('[role="dialog"]')) return
      const next = diffs[displayedIndex + (event.key === ']' ? 1 : -1)]
      if (!next) return
      event.preventDefault()
      onSelectFile(next.newPath || next.oldPath)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [diffs, displayedIndex, onSelectFile])

  // Marking a file reviewed opens the next file still to review, after it in the list and then from the top.
  const toggleReviewed = () => {
    if (!selectedDiff || !displayedPath) return
    const marking = !reviewState.isReviewed(displayedPath)
    reviewState.toggleReviewed(selectedDiff)
    if (!marking) return
    for (let step = 1; step < diffs.length; step += 1) {
      const candidate = diffs[(displayedIndex + step) % diffs.length]
      const path = candidate.newPath || candidate.oldPath
      if (!reviewState.isReviewed(path)) { onSelectFile(path); return }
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
    // A line kept from the whole file waits for its rows to be rendered (`keepRows`), as does a place put back (`placeRow`).
    if (view !== 'diff' || !wanted || wanted.path !== displayedPath || (wanted === restoreDiffAnchor.current && wholeFileLine?.diffKey !== diffKey)) return
    const candidates = Array.from(fileTopRef.current?.querySelectorAll<HTMLElement>('[data-file-anchor]') ?? [])
    const target = candidates.reduce<HTMLElement | null>((best, node) => {
      const distance = Math.abs(Number(node.dataset.fileAnchor) - wanted.line)
      const bestDistance = best ? Math.abs(Number(best.dataset.fileAnchor) - wanted.line) : Number.POSITIVE_INFINITY
      return distance < bestDistance ? node : best
    }, null)
    if (target && wanted.top !== undefined) scrollNearestBy(target, target.getBoundingClientRect().top - wanted.top)
    else target?.scrollIntoView?.({ behavior: 'auto', block: 'center' })
    restoreDiffAnchor.current = null
    restoredPlace.current = placeToRestore
  }, [diffKey, displayedPath, layout, placeToRestore, renderedMarkdownDiff, view, wholeFileLine])

  useLayoutEffect(() => {
    if (historyStart || !historyScroll.current) return
    const { element, top } = historyScroll.current
    historyScroll.current = null
    element.scrollTop = top
  }, [historyStart])

  // The lines chosen for a comment, offered to Blame as a range to follow.
  const blameSelection = chosenRange ? chosenLineRange(displayLines.slice(chosenRange[0], chosenRange[1] + 1)) : undefined
  // Folds run within a hunk, as the lines GitLab left out between hunks could close any block.
  const lineFoldRanges = useMemo(() => {
    const gaps = diffGaps(displayLines, 0)
    return foldRanges(displayLines.map((line) => line.text), markdownDiff, (index) => displayLines[index].hunk !== displayLines[index - 1].hunk || gaps[index].count > 0)
  }, [displayLines, markdownDiff])
  const lineHoldsThreads = useCallback((index: number) => lineHasThreads(displayLines[index], threadPlaces), [displayLines, threadPlaces])
  // The overview ruler beside the code rows; the rendered Markdown preview and the whole file have none.
  const rulerShown = view === 'diff' && !historyStart && !renderedMarkdownDiff && parsed.status === 'valid' && displayLines.length > 0
  const rulerLines = useMemo(() => rulerShown ? new Set(displayLines.flatMap((line, index) => lineHasThreads(line, threadPlaces) ? [index] : [])) : null, [displayLines, rulerShown, threadPlaces])
  const folds = useLineFolds(lineFoldRanges, diffKey, [selectedLineIndex, currentSearchMatch, chosenRange?.[0] ?? -1, chosenRange?.[1] ?? -1, shownOutlineTarget?.lineIndex ?? -1], lineHoldsThreads)
  // Rows that must be in the page, whether or not they are near the view: the line shown, the search hit, the chosen lines,
  // an outline entry or a ruler line gone to, a place put back and a line kept from the whole file.
  const wholeFileRow = wholeFileLine?.diffKey === diffKey ? lineIndexAtOrAfter(displayLines, wholeFileLine.line) : -1
  const chosenFirst = chosenRange?.[0] ?? -1
  const chosenLast = chosenRange?.[1] ?? -1
  const outlineRow = shownOutlineTarget?.lineIndex ?? -1
  const keepRows = useMemo(() => [selectedLineIndex, currentSearchMatch, chosenFirst, chosenLast, outlineRow, placeRow, wholeFileRow].filter((index) => index >= 0),
    [chosenFirst, chosenLast, currentSearchMatch, outlineRow, placeRow, selectedLineIndex, wholeFileRow])
  const diffContent = renderedMarkdownDiff
    ? <MarkdownLinkProvider repository={markdownRepository} sessionId={sourceSessionId}>{markdownNeedsFile && gapQuery && sourceSessionId && !selectedDiff?.deletedFile
      ? <FetchedMarkdownDiffPreview blameEnabled={blameOpen && canBlame} layout={layout} lines={displayLines} query={gapQuery} sessionId={sourceSessionId} source={markdownSource} />
      : <MarkdownDiffPreview blameEnabled={blameOpen && canBlame} layout={layout} lines={displayLines} source={markdownSource} />}</MarkdownLinkProvider>
    : layout === 'split'
    ? <SplitDiff key={displayedPath ?? ''} activeSearchMatch={currentSearchMatch} allowComments={commentsEnabled} blameEnabled={blameOpen && canBlame} chosenRange={chosenRange} keepRows={keepRows} folds={folds} lines={displayLines} selection={rowSelection} scrollRef={diffScrollRef} searchMatchIndices={pageSearchMatches} searchTerm={searchQuery.trim()} selectedPosition={selectedPosition} startIndex={0} threadView={threadView} tokens={rowTokens} gapExpansion={gapExpansion} wrap={wrapLines} />
    : <UnifiedDiff key={displayedPath ?? ''} activeSearchMatch={currentSearchMatch} allowComments={commentsEnabled} blameEnabled={blameOpen && canBlame} chosenRange={chosenRange} keepRows={keepRows} folds={folds} lines={displayLines} selection={rowSelection} scrollRef={diffScrollRef} searchMatchIndices={pageSearchMatches} searchTerm={searchQuery.trim()} selectedPosition={selectedPosition} startIndex={0} threadView={threadView} tokens={rowTokens} gapExpansion={gapExpansion} wrap={wrapLines} />

  const summaryCounts = <>
    <Typography color="textSecondary" variant="caption">{t('review.diff.summary.files', { count: diffs.length })}</Typography>
    <LineCounts added={lineTotals.added} label={t('review.diff.lineCounts', { added: lineTotals.added, removed: lineTotals.removed })} removed={lineTotals.removed} />
    {lineTotals.uncounted ? <Typography color="textSecondary" variant="caption">{t('review.diff.summary.uncounted', { count: lineTotals.uncounted })}</Typography> : null}
  </>
  // The toolbar's handlers, each with one identity, so the memoized toolbar renders only when what it shows changes.
  const toolbarHandlers = {
    changeFileView: useStableCallback(changeFileView),
    changeLayout: useStableCallback(changeLayout),
    selectRelative: useStableCallback(selectRelative),
    toggleBlame: useStableCallback(() => setViewPrefs({ blame: !blameOpen })),
    toggleMarkdown: useStableCallback(() => { setMarkdownMode({ key: markdownModeKey, mode: renderedMarkdownDiff ? 'source' : 'preview' }); setViewPrefs({ markdownSource: renderedMarkdownDiff }) }),
    toggleOutline: useStableCallback(toggleOutline),
    toggleReviewed: useStableCallback(toggleReviewed),
    toggleTree: useStableCallback(toggleTree),
    toggleWhitespace: useStableCallback(toggleWhitespace),
    toggleWrapLines: useStableCallback(toggleWrapLines),
  }
  return (
    <Box data-diff-maximized={maximized && !sharedMaximize ? 'true' : undefined} data-diff-viewer ref={rootRef} sx={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0, ...(maximized && !sharedMaximize ? MAXIMIZED_SX : {}) }}>
      {diffs.length ? summaryPinned
        ? <Row spacing={1} sx={{ flexShrink: 0, minWidth: 0, pb: 0.5 }}>
          {summaryLead}
          <Row spacing={1} sx={{ flexShrink: 0 }}>{summaryCounts}</Row>
          <Box sx={{ flex: 1 }} />
          {summaryEnd}
        </Row>
        : <Row spacing={1} sx={{ flexShrink: 0, flexWrap: 'wrap', mb: 1, px: 0.5 }} useFlexGap>{summaryCounts}</Row> : null}
      <Row align="stretch" spacing={1} useFlexGap sx={{ flex: '1 1 auto', height: PANEL_HEIGHT, minHeight: 320 }}>
        <Box component="nav" aria-label={t('review.fileTree.title')} ref={treeRef} style={{ flexBasis: shownTreeWidth }} sx={{ ...panelFrame({ position: false }), borderRadius: 1, display: treeShown ? 'flex' : 'none', flexDirection: 'column', flexGrow: 0, flexShrink: 0, minWidth: 0 }}>
          {fileTreeContents(selectFile, treeShown)}
          {treeShown ? <ColumnResizeHandle column={treeRef} defaultWidth={DEFAULT_TREE_WIDTH} hint={t('review.fileTree.resizeHint')} label={t('review.fileTree.resize')} max={treeWidthLimit} min={MIN_TREE_WIDTH} onCommit={commitTreeWidth} width={shownTreeWidth} /> : null}
        </Box>
        <Box ref={fileTopRef} sx={{ ...panelFrame(), borderRadius: 1, display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'clip', scrollMarginTop: BELOW_DETAIL_HEADER }}>
          {/* The controls wrap below the path rather than squeezing it. */}
          <FileToolbar
            allowFileView={allowFileView}
            blameOpen={blameOpen}
            canBlame={canBlame}
            count={diffs.length}
            headerRef={fileHeaderRef}
            index={displayedIndex}
            layout={layout}
            lineCounts={selectedDiff && (comparedDiff || !isDiffOmitted(selectedDiff)) ? lineCounts : null}
            markdownToggle={view === 'diff' && markdownDiff && parsed.status === 'valid' && !diffSearch.trim()}
            maximized={maximized}
            onChangeFileView={toolbarHandlers.changeFileView}
            onChangeLayout={toolbarHandlers.changeLayout}
            onSelectRelative={toolbarHandlers.selectRelative}
            onToggleBlame={toolbarHandlers.toggleBlame}
            onToggleMarkdown={toolbarHandlers.toggleMarkdown}
            onToggleMaximized={toggleMaximized}
            onToggleOutline={toolbarHandlers.toggleOutline}
            onToggleReviewed={toolbarHandlers.toggleReviewed}
            onToggleTree={toolbarHandlers.toggleTree}
            onToggleWhitespace={toolbarHandlers.toggleWhitespace}
            onToggleWrapLines={toolbarHandlers.toggleWrapLines}
            outlineAvailable={outlineAvailable}
            outlineFits={outlineFits}
            outlinePopoverOpen={outlinePopoverOpen}
            outlineShown={outlineShown}
            path={displayedPath}
            renderedMarkdownDiff={renderedMarkdownDiff}
            reviewed={reviewState.enabled && selectedDiff && !selectedDiff.collapsed && !selectedDiff.tooLarge && parsed.status === 'valid' ? reviewState.isReviewed(displayedPath ?? '') : null}
            treeFits={treeFits}
            treePopoverOpen={treePopoverOpen}
            treeShown={treeShown}
            view={view}
            whitespaceIgnored={whitespaceIgnored}
            wrapHidden={Boolean(view === 'diff' ? renderedMarkdownDiff : renderedFile)}
            wrapLines={wrapLines}
          />
           {/* One dense row: the search fields take the height of a toolbar, not of a form. */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ ...hairline('bottom'), flexShrink: 0, px: 1, py: 0.5 }}>
            <Tooltip describeChild placement="bottom-start" title={t('review.diff.search.hint')}><TextField
              fullWidth
              onChange={(event) => { setDiffSearch(event.target.value); setActiveSearch(null) }}
              placeholder={t('review.diff.search.placeholder')}
              size="dense"
              value={diffSearch}
              slotProps={{ htmlInput: { 'aria-label': t('review.diff.search.placeholder') }, input: { endAdornment: <InputAdornment position="end"><Typography aria-live="polite" color="textSecondary" sx={{ minWidth: 48, textAlign: 'center' }} variant="caption">{searchQuery.trim() ? `${activeSearchResultIndex >= 0 ? activeSearchResultIndex + 1 : 0}/${searchMatches.length}` : ''}</Typography><Tooltip title={t('review.diff.search.previousTooltip')}><span><IconButton label={t('review.diff.search.previous')} disabled={searchMatches.length === 0} onClick={() => navigateSearch(-1)}><KeyboardArrowUpRoundedIcon /></IconButton></span></Tooltip><Tooltip title={t('review.diff.search.nextTooltip')}><span><IconButton label={t('review.diff.search.next')} disabled={searchMatches.length === 0} onClick={() => navigateSearch(1)}><KeyboardArrowDownRoundedIcon /></IconButton></span></Tooltip></InputAdornment> } }}
            /></Tooltip>
            {treeShown ? null : fileSearchField(false)}
          </Stack>
          {/* Only the code scrolls, so the file's header and search stay above it; with the ruler beside it as its scrollbar,
              the marks of the changes run beside the part of the file on screen. Inside, nothing sticks below a header. */}
          <Row align="stretch" sx={{ flex: 1, minHeight: 0 }}>
          <Box data-diff-body ref={bodyRef} sx={{ '--composer-sticky-top': '0px', '--detail-header-height': '0px', flex: 1, minWidth: 0, overflowX: 'hidden', overflowY: 'auto', position: 'relative', ...(rulerLines ? { scrollbarWidth: 'none' } : {}) }}>
          {fileSearch.trim() && fileSearchMatches.length === 0 ? <Typography color="textSecondary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.fileTree.noMatch')}</Typography> : null}
          {omittedKey && selectedDiff && fileSource ? <OmittedDiffReader key={omittedKey} diff={selectedDiff} onRead={reportOmitted} source={fileSource} /> : null}
          {omitted?.status === 'loading' ? <Typography color="textSecondary" role="status" sx={{ display: 'block', px: 1.5, pt: 1 }} variant="caption">{t('review.diff.omitted.loading')}</Typography> : null}
          {omitted?.status === 'ready' ? <Typography color="textSecondary" role="note" sx={{ display: 'block', px: 1.5, pt: 1 }} variant="caption">{t(omitted.diff ? 'review.diff.omitted.notice' : 'review.diff.omitted.noChange')}</Typography> : null}
          {selectedDiff?.tooLarge && omitted?.status !== 'ready' && omitted?.status !== 'loading' ? <Box sx={{ p: 2 }}><Row spacing={1}><ErrorOutlineRoundedIcon color="warning" fontSize="small" /><Typography variant="body2">{t('review.diff.tooLarge')}</Typography></Row></Box> : null}
          {selectedDiff?.collapsed && omitted?.status !== 'ready' && omitted?.status !== 'loading' ? <Box sx={{ p: 2 }}><Typography color="textSecondary" variant="body2">{t('review.diff.collapsed')}</Typography></Box> : null}
          {omitted?.status === 'notComparable' ? <Typography color="warning" role="status" sx={{ display: 'block', px: 2, pb: 1 }} variant="caption">{t('review.diff.omitted.notComparable')}</Typography> : null}
          {omitted?.status === 'failed' ? <Typography color="warning" role="status" sx={{ display: 'block', px: 2, pb: 1 }} variant="caption">{t('review.diff.omitted.failed', { message: omitted.message })}</Typography> : null}
          {historyStart && fileSource ? <LineHistoryView key={JSON.stringify(historyStart)} iid={fileSource.iid} onClose={closeHistory} onRestart={(start) => setHistory({ path: displayedPath ?? '', start })} projectId={fileSource.projectId} projectUrl={fileSource.projectUrl} sessionId={fileSource.sessionId} start={historyStart} /> : null}
          {/* The file stays mounted under the history, so closing it keeps its place, opened lines and editors. */}
          <Box sx={historyStart ? { display: 'none' } : { display: 'contents' }}>
          {selectionMissing ? <Box sx={{ p: 2 }}><Typography color="textSecondary" role="status" variant="body2">{t('review.diff.notInChanges', { path: selectedFile })}</Typography></Box> : view === 'file' ? <MarkdownLinkProvider repository={markdownRepository} sessionId={sourceSessionId}>{canBlame && fileSource && selectedDiff
            ? <BlameProvider enabled={blameOpen} onHistory={openHistory} key={`${fileSource.sha}:${displayedPath}:full`} newPath={selectedDiff.newPath} oldPath={selectedDiff.oldPath} projectId={fileSource.projectId} projectUrl={fileSource.projectUrl} sessionId={fileSource.sessionId} sha={fileSource.sha}>
                <FullFileView blameEnabled={blameOpen} content={fileContent} diffLines={parsed.status === 'valid' ? parsed.lines : undefined} language={language} loading={fileLoading} path={displayedPath} targetLine={fileAnchor?.path === displayedPath ? fileAnchor.line : undefined} targetTop={fileAnchor?.path === displayedPath ? fileAnchor.top : undefined} onShowSourceChange={(fileSource) => setViewPrefs({ fileSource })} showSource={viewPrefs.fileSource} wrap={wrapLines} />
              </BlameProvider>
            : <FullFileView key={displayedPath ?? ''} content={fileContent} diffLines={parsed.status === 'valid' ? parsed.lines : undefined} language={language} loading={fileLoading} path={displayedPath} targetLine={fileAnchor?.path === displayedPath ? fileAnchor.line : undefined} targetTop={fileAnchor?.path === displayedPath ? fileAnchor.top : undefined} onShowSourceChange={(fileSource) => setViewPrefs({ fileSource })} showSource={viewPrefs.fileSource} wrap={wrapLines} />}</MarkdownLinkProvider> : <>
            {parsed.status !== 'valid' ? <Typography color="warning" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.invalid')}</Typography> : null}
            {whitespaceOnlyFile ? <Typography role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.whitespaceOnly')}</Typography> : null}
            {whitespaceIgnored && commentable ? <Typography color="textSecondary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.whitespace.ignoredNotice')}</Typography> : null}
            {pendingRangeLabel ? <Typography color="primary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.rangeSelected', { lines: positionLines(pendingRangeLabel) })}</Typography> : null}
            {threadView && lineThreads.outdated > 0 ? <Typography color="textSecondary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.outdatedHidden', { count: lineThreads.outdated })}</Typography> : null}
            {threadView && discussionsIncomplete ? <Typography color="textSecondary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.discussionsIncomplete')}</Typography> : null}
            {searchQuery.trim() && searchMatches.length === 0 ? <Typography color="textSecondary" role="status" sx={{ px: 1.5, pt: 1 }} variant="caption">{t('review.diff.search.noMatch')}</Typography> : null}
            {/* Always wrapped while Blame can be shown, so toggling it does not remount the diff and an open comment editor in it. */}
            {canBlame && fileSource && selectedDiff
              ? <BlameProvider beforeSha={fileSource.beforeSha} enabled={blameOpen} onHistory={openHistory} key={`${fileSource.sha}:${fileSource.beforeSha ?? ''}:${displayedPath}`} newPath={selectedDiff.newPath} oldPath={selectedDiff.oldPath} projectId={fileSource.projectId} projectUrl={fileSource.projectUrl} selectedLines={blameSelection} sessionId={fileSource.sessionId} sha={fileSource.sha}>{diffContent}</BlameProvider>
              : diffContent}
          </>}
          </Box>
          </Box>
          {rulerLines ? <DiffOverviewRuler activeSearchMatch={currentSearchMatch} lines={displayLines} onJump={jumpToLine} scroller={bodyRef} searchMatches={pageSearchMatches} threadLines={rulerLines} /> : null}
          </Row>
        </Box>
        {outlineShown ? <Box component="nav" aria-label={t('review.diff.outline.title')} sx={{ ...panelFrame({ position: false }), borderRadius: 1, display: 'flex', flex: '0 0 220px', flexDirection: 'column', minWidth: 0 }}>
          <Typography color="textSecondary" component="div" sx={{ ...hairline('bottom'), flexShrink: 0, px: 1.5, py: 0.5 }} variant="overline">{t('review.diff.outline.title')}</Typography>
          <DiffOutlineList locate={locateOutlineEntry} onSelect={selectOutlineEntry} outline={outline} />
        </Box> : null}
      </Row>
      <Popover anchorEl={treeButton} anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }} onClose={() => setTreeButton(null)} open={treePopoverOpen} slotProps={{ paper: { 'aria-label': t('review.fileTree.title'), component: 'nav', sx: { display: 'flex', flexDirection: 'column', maxHeight: '70vh', width: 360 } } as object }}>
        {treePopoverOpen ? fileTreeContents(selectFileInPopover, true) : null}
      </Popover>
      <Popover anchorEl={outlineButton} anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }} onClose={() => setOutlineButton(null)} open={outlinePopoverOpen} slotProps={{ paper: { 'aria-label': t('review.diff.outline.title'), component: 'nav', sx: { display: 'flex', flexDirection: 'column', maxHeight: '60vh', width: 320 } } as object }} transformOrigin={{ horizontal: 'right', vertical: 'top' }}>
        <DiffOutlineList locate={locateOutlineEntry} onSelect={selectOutlineEntry} outline={outline} />
      </Popover>
    </Box>
  )
})

const NO_SHOWN_GAPS: ReadonlyMap<string, number> = new Map()
const NO_HUNKS: DiffHunk[] = []
const NO_OUTLINE: DiffOutline = { entries: [], omitted: 0 }

/** The length and a 32-bit FNV-1a hash of a text: short, and different for a changed text except in a rare collision. */
function textFingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  return `${text.length}:${hash >>> 0}`
}

/**
 * A path on one line. Its folders give way first and its file name last, so a long path keeps the name in view.
 * Two parts rather than a right-to-left line: such a line's text stays where it was when the width changes.
 */
function HeadingPath({ path }: { path: string }) {
  const { directory, name } = splitPath(path)
  return <Box component="bdi" dir="ltr" sx={{ alignItems: 'center', display: 'flex', minWidth: 0 }}>
    {directory ? <Typography color="textSecondary" component="span" noWrap sx={{ flexShrink: 100000, fontFamily: 'code.fontFamily', minWidth: 0 }} variant="body2">{directory}/</Typography> : null}
    <Typography component="span" noWrap sx={{ flexShrink: 1, fontFamily: 'code.fontFamily', fontWeight: 600, minWidth: 0 }} variant="body2">{name}</Typography>
  </Box>
}

/** The rendered change block nearest a line; with no new-side line left, the last, as what it removed ends the file. */
function markdownBlockFor(blocks: HTMLElement[], line: number | null): HTMLElement | null {
  if (line === null) return blocks.at(-1) ?? null
  return blocks.reduce<HTMLElement | null>((best, node) => !best || Math.abs(Number(node.dataset.fileAnchor) - line) < Math.abs(Number(best.dataset.fileAnchor) - line) ? node : best, null)
}

/** The changed files as a flat list, each with its folder; renders again only when what it shows changes. */
const FileList = memo(function FileList({ displayedPath, entries, isReviewed, lineCounts, onSelect, threadCount }: { displayedPath: string | null; entries: Array<{ diff: Diff; path: string }>; isReviewed: (path: string) => boolean; lineCounts: ReadonlyMap<string, DiffLineCounts | null>; onSelect: (path: string) => void; threadCount: (path: string) => FileThreadCount | undefined }) {
  // Each row renders again only when what it shows changes, as in the tree.
  return <>{entries.map(({ diff, path }) => <FileListRow diff={diff} key={`${diff.oldPath}\0${path}`} lines={lineCounts.get(path)} onSelect={onSelect} path={path} reviewed={isReviewed(path)} selected={path === displayedPath} threads={threadCount(path)} />)}</>
})

interface FileListRowProps {
  diff: Diff
  lines?: DiffLineCounts | null
  onSelect: (path: string) => void
  path: string
  reviewed: boolean
  selected: boolean
  threads?: FileThreadCount
}

const FileListRow = memo(function FileListRow({ diff, lines, onSelect, path, reviewed, selected, threads }: FileListRowProps) {
  const t = useT()
  const { directory, name } = splitPath(path)
  const kind = diff.tooLarge ? t('review.fileTree.kind.tooLarge') : diff.untracked ? t('review.fileTree.kind.untracked') : diff.newFile ? t('review.fileTree.kind.new') : diff.deletedFile ? t('review.fileTree.kind.deleted') : diff.renamedFile ? t('review.fileTree.kind.renamed', { path: diff.oldPath }) : null
  return <PathTooltip notes={fileRowNotes(threads, reviewed)} oldPath={diff.renamedFile ? diff.oldPath : undefined} path={path}><ListItemButton aria-label={fileRowLabel(path, threads, reviewed, lines)} onClick={() => onSelect(path)} selected={selected} sx={{ px: 1, py: 0.5 }}><ListItemText primary={<Row spacing={1} sx={{ minWidth: 0 }}><FileKindMark diff={diff} /><Typography noWrap sx={{ flex: 1, fontWeight: selected ? 600 : 400 }} variant="body2">{name}</Typography>{lines ? <LineCounts {...lines} /> : null}<FileThreadMark count={threads} />{reviewed ? <DoneRoundedIcon aria-label={t('review.fileTree.reviewed')} color="success" fontSize="small" /> : null}</Row>} secondary={<Typography color="textSecondary" component="span" noWrap sx={{ display: 'block', pl: 2 }} variant="caption">{[kind, directory].filter(Boolean).join(' · ') || '/'}</Typography>} sx={{ m: 0 }} /></ListItemButton></PathTooltip>
}, (previous, next) => previous.diff === next.diff && previous.onSelect === next.onSelect && previous.path === next.path && previous.reviewed === next.reviewed && previous.selected === next.selected && sameLineCounts(previous.lines, next.lines) && sameThreadCount(previous.threads, next.threads))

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

const fileKindMark = (diff: Diff) => <FileKindMark diff={diff} />

function FileKindMark({ diff }: { diff: Diff }) {
  const [label, color] = diff.untracked ? ['U', 'success.main'] : diff.newFile ? ['A', 'success.main'] : diff.deletedFile ? ['D', 'error.main'] : diff.renamedFile ? ['R', 'info.main'] : ['M', 'warning.main']
  // Drawn from `data-kind`, so the letter is not read as part of the file row's name, which already says the path.
  return <Box aria-hidden component="span" data-kind={label} sx={{ color, flexShrink: 0, fontFamily: 'code.fontFamily', fontSize: 'overline.fontSize', fontWeight: 700, width: 10, '&::before': { content: 'attr(data-kind)' } }} />
}

type DiffLayout = 'unified' | 'split'
const TREE_HIDDEN_KEY = 'gitlab-desktop:diff-file-tree-hidden'

function readTreeHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(TREE_HIDDEN_KEY) === 'true'
  } catch {
    return false
  }
}

const TREE_WIDTH_KEY = 'gitlab-desktop:diff-file-tree-width'
const DEFAULT_TREE_WIDTH = 240
const MIN_TREE_WIDTH = 160
const MAX_TREE_WIDTH = 600

function readTreeWidth(): number {
  try {
    const saved = Number(globalThis.localStorage?.getItem(TREE_WIDTH_KEY))
    return saved >= MIN_TREE_WIDTH && saved <= MAX_TREE_WIDTH ? saved : DEFAULT_TREE_WIDTH
  } catch {
    return DEFAULT_TREE_WIDTH
  }
}

const OUTLINE_HIDDEN_KEY = 'gitlab-desktop:diff-outline-hidden'

function readOutlineHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(OUTLINE_HIDDEN_KEY) === 'true'
  } catch {
    return false
  }
}

const DIFF_LAYOUT_KEY = 'gitlab-desktop:diff-layout'

function readDiffLayout(): DiffLayout {
  try {
    return globalThis.localStorage?.getItem(DIFF_LAYOUT_KEY) === 'split' ? 'split' : 'unified'
  } catch {
    return 'unified'
  }
}

function saveDiffLayout(layout: DiffLayout): void {
  try {
    globalThis.localStorage?.setItem(DIFF_LAYOUT_KEY, layout)
  } catch {
    // The choice still applies until the viewer is reopened.
  }
}

const IGNORE_WHITESPACE_KEY = 'gitlab-desktop:diff-ignore-whitespace'

function readIgnoreWhitespace(): boolean {
  try {
    return globalThis.localStorage?.getItem(IGNORE_WHITESPACE_KEY) === 'true'
  } catch {
    return false
  }
}

function saveIgnoreWhitespace(ignore: boolean): void {
  try {
    globalThis.localStorage?.setItem(IGNORE_WHITESPACE_KEY, String(ignore))
  } catch {
    // The choice still applies until the viewer is reopened.
  }
}

const WRAP_LINES_KEY = 'gitlab-desktop:diff-wrap-lines'

function readWrapLines(): boolean {
  try {
    return globalThis.localStorage?.getItem(WRAP_LINES_KEY) !== 'false'
  } catch {
    return true
  }
}

function saveWrapLines(wrap: boolean): void {
  try {
    globalThis.localStorage?.setItem(WRAP_LINES_KEY, String(wrap))
  } catch {
    // The choice still applies until the viewer is reopened.
  }
}

function linesCounted(lines: ParsedLine[]): DiffLineCounts {
  const counts = { added: 0, removed: 0 }
  for (const line of lines) {
    if (line.kind === 'add') counts.added += 1
    else if (line.kind === 'remove') counts.removed += 1
  }
  return counts
}

/** Scrolls the nearest scrolling ancestor of `node`, or the page, by `delta` pixels. */
/** The new-side lines among `lines`, or the removed ones when none are new. */
function chosenLineRange(lines: ParsedLine[]): { side: 'old' | 'new'; range: { start: number; end: number } } | undefined {
  for (const side of ['new', 'old'] as const) {
    const numbers = lines.flatMap((line) => (side === 'new' ? line.newLine : line.kind === 'remove' ? line.oldLine : undefined) ?? [])
    if (numbers.length) return { range: { end: Math.max(...numbers), start: Math.min(...numbers) }, side }
  }
  return undefined
}

/** The index of the first line at or after new-file line `line`, or the last line. */
function lineIndexAtOrAfter(lines: ParsedLine[], line: number): number {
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

/** The element that scrolls `node`: its nearest scrolling ancestor, or the page. */
function scrollParentOf(node: HTMLElement | null): HTMLElement {
  for (let parent = node?.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && parent.scrollHeight > parent.clientHeight) return parent
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement
}

interface FileToolbarProps {
  allowFileView: boolean
  blameOpen: boolean
  canBlame: boolean
  count: number
  headerRef: React.RefObject<HTMLDivElement | null>
  index: number
  layout: DiffLayout
  /** Null while there is nothing to count. */
  lineCounts: DiffLineCounts | null
  markdownToggle: boolean
  maximized: boolean
  onChangeFileView: (next: 'diff' | 'file') => void
  onChangeLayout: (next: DiffLayout) => void
  onSelectRelative: (delta: number) => void
  onToggleBlame: () => void
  onToggleMarkdown: () => void
  onToggleMaximized: () => void
  onToggleOutline: (event: React.MouseEvent<HTMLElement>) => void
  onToggleReviewed: () => void
  onToggleTree: (event: React.MouseEvent<HTMLElement>) => void
  onToggleWhitespace: () => void
  onToggleWrapLines: () => void
  outlineAvailable: boolean
  outlineFits: boolean
  outlinePopoverOpen: boolean
  outlineShown: boolean
  path: string | null
  renderedMarkdownDiff: boolean
  /** Whether the file is marked reviewed; null when it cannot be marked. */
  reviewed: boolean | null
  treeFits: boolean
  treePopoverOpen: boolean
  treeShown: boolean
  view: 'diff' | 'file'
  whitespaceIgnored: boolean
  wrapHidden: boolean
  wrapLines: boolean
}

// The shown file's toolbar, memoized: DiffViewer renders as the diff loads, is drawn and scrolls, and the toolbar, with
// its tooltips and toggles, rendered with it (796 renders when Changes opened, in the render audit of 2026-12-11).
const FileToolbar = memo(function FileToolbar({ allowFileView, blameOpen, canBlame, count, headerRef, index, layout, lineCounts, markdownToggle, maximized, onChangeFileView, onChangeLayout, onSelectRelative, onToggleBlame, onToggleMarkdown, onToggleMaximized, onToggleOutline, onToggleReviewed, onToggleTree, onToggleWhitespace, onToggleWrapLines, outlineAvailable, outlineFits, outlinePopoverOpen, outlineShown, path, renderedMarkdownDiff, reviewed, treeFits, treePopoverOpen, treeShown, view, whitespaceIgnored, wrapHidden, wrapLines }: FileToolbarProps) {
  const t = useT()
  // Diff-only controls keep their place in the whole-file view, so the header does not rewrap and move the content and the view switch under the pointer.
  const diffOnlySx = view === 'diff' ? undefined : { visibility: 'hidden' } as const
  return (
    <Row ref={headerRef} spacing={1} useFlexGap sx={{ bgcolor: 'surface.list', ...hairline('bottom', { position: false }), flexShrink: 0, flexWrap: 'wrap', minHeight: 40, px: 1, py: 0.5, rowGap: 0.5 }}>
      <IconButton aria-expanded={treeFits ? undefined : treePopoverOpen} aria-haspopup={treeFits ? undefined : 'dialog'} label={treeShown ? t('review.fileTree.hide') : t('review.fileTree.show')} pressed={treeFits ? treeShown : undefined} onClick={onToggleTree} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <Tooltip title={t('review.diff.previousFileTooltip')}><span><IconButton aria-keyshortcuts="[" label={t('review.diff.previousFile')} disabled={index <= 0} onClick={() => onSelectRelative(-1)}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
      <Tooltip title={t('review.diff.nextFileTooltip')}><span><IconButton aria-keyshortcuts="]" label={t('review.diff.nextFile')} disabled={index < 0 || index >= count - 1} onClick={() => onSelectRelative(1)}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip>
      <PathTooltip path={path} placement="bottom-start"><Row spacing={1} sx={{ flex: '1 1 220px', minWidth: 0 }}>
        <HeadingPath path={path ?? t('review.diff.selectFile')} />
        {count > 1 ? <Typography color="textSecondary" sx={{ flexShrink: 0 }} variant="caption">{index + 1}/{count}</Typography> : null}
        {/* Nothing to count until a diff GitLab left out has been compared here. */}
        {lineCounts ? <LineCounts {...lineCounts} label={t('review.diff.lineCounts', { added: lineCounts.added, removed: lineCounts.removed })} sx={diffOnlySx} /> : null}
      </Row></PathTooltip>
      {reviewed !== null ? <Tooltip describeChild title={t('review.diff.markReviewedHint')}><Button kind="secondary" onClick={onToggleReviewed} pressed={reviewed}>{reviewed ? t('review.fileTree.reviewed') : t('review.diff.markReviewed')}</Button></Tooltip> : null}
      <Tooltip describeChild title={whitespaceIgnored ? t('review.diff.whitespace.ignoredHint') : t('review.diff.whitespace.hint')}><ToggleButton onChange={onToggleWhitespace} selected={whitespaceIgnored} size="small" sx={{ flexShrink: 0, py: 0.25, ...diffOnlySx }} value="ignore-whitespace">{t('review.diff.whitespace.toggle')}</ToggleButton></Tooltip>
      {/* The rendered Markdown preview has no code rows to wrap. */}
      <Tooltip describeChild title={wrapLines ? t('review.diff.wrap.onHint') : t('review.diff.wrap.offHint')}><ToggleButton aria-label={t('review.diff.wrap.toggle')} onChange={onToggleWrapLines} selected={wrapLines} size="small" sx={{ flexShrink: 0, ...(wrapHidden ? { visibility: 'hidden' } : {}) }} value="wrap-lines"><WrapTextRoundedIcon fontSize="small" /></ToggleButton></Tooltip>
      {/* The whole file has one column, so the layout stays in view but cannot be changed there. */}
      <Tooltip title={view === 'diff' ? '' : t('review.diff.layoutFileHint')}><ToggleButtonGroup aria-label={t('review.diff.layout')} disabled={view !== 'diff'} exclusive onChange={(_, next: DiffLayout | null) => { if (next) onChangeLayout(next) }} size="small" sx={{ flexShrink: 0 }} value={layout}>
        <Tooltip title={view === 'diff' ? t('review.diff.unifiedTooltip') : ''}><ToggleButton aria-label={t('review.diff.unified')} value="unified"><ViewStreamOutlinedIcon fontSize="small" /></ToggleButton></Tooltip>
        <Tooltip title={view === 'diff' ? t('review.diff.splitTooltip') : ''}><ToggleButton aria-label={t('review.diff.split')} value="split"><VerticalSplitOutlinedIcon fontSize="small" /></ToggleButton></Tooltip>
      </ToggleButtonGroup></Tooltip>
      {canBlame ? <Button kind="secondary" pressed={blameOpen} onClick={onToggleBlame}>{t('review.diff.blame')}</Button> : null}
      {markdownToggle ? <Button aria-label={renderedMarkdownDiff ? t('review.diff.markdown.showSource') : t('review.diff.markdown.showPreview')} onClick={onToggleMarkdown} kind="secondary">{renderedMarkdownDiff ? t('review.diff.markdown.source') : t('review.diff.markdown.preview')}</Button> : null}
       {allowFileView ? <ToggleButtonGroup aria-label={t('review.diff.viewToggle')} exclusive onChange={(_, next: 'diff' | 'file' | null) => { if (next) onChangeFileView(next) }} size="small" sx={{ flexShrink: 0 }} value={view}>
        <ToggleButton value="diff">{t('review.diff.view.diff')}</ToggleButton>
        <ToggleButton value="file">{t('review.diff.view.file')}</ToggleButton>
      </ToggleButtonGroup> : null}
      <IconButton aria-keyshortcuts={maximized ? 'Escape' : undefined} label={maximized ? t('review.diff.restore') : t('review.diff.maximize')} pressed={maximized} onClick={onToggleMaximized} tooltip>{maximized ? <CloseFullscreenRoundedIcon /> : <OpenInFullRoundedIcon />}</IconButton>
      <Tooltip title={outlineShown ? t('review.diff.outline.hide') : t('review.diff.outline.show')}><span style={{ marginLeft: 'auto', visibility: outlineAvailable ? undefined : 'hidden' }}><IconButton aria-expanded={outlineFits ? undefined : outlinePopoverOpen} aria-haspopup={outlineFits ? undefined : 'dialog'} label={outlineShown ? t('review.diff.outline.hide') : t('review.diff.outline.show')} pressed={outlineFits ? outlineShown : undefined} onClick={onToggleOutline}><TocRoundedIcon /></IconButton></span></Tooltip>
    </Row>
  )
})
