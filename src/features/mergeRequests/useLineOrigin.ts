import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'

import { returnFocus } from '../../app/commands/returnFocus'
import { normalizeGitLabError } from '../../lib/gitlab'
import type { BlameQuery } from '../../types/gitlab'
import { scrollController, type ScrollAnchor } from '../../ui/scrollController'
import { BLAME_WINDOW } from './blameLines'
import type { ParsedLine } from './diffParser'
import { diffLineId } from './diffShared'
import { addedRun, changedTogether, holdsLine, lineCount, MAX_GROUP_LINES, type LineGroup } from './lineGroup'
import type { LineRange } from './lineHistory'
import type { OriginMark, OriginPick, Side } from './lineOriginTarget'
import { readOnce } from './useLineHistory'

/** The two versions of the file on screen, and where they are read. */
export interface OriginSource {
  sessionId: string
  projectId: string
  /** The project's GitLab page, for opening a commit there. */
  projectUrl?: string
  /** The MR on screen; a repository file or a commit has none. */
  iid?: string
  sha: string
  beforeSha?: string
  newPath: string
  oldPath: string
}

/** The line whose origin is shown. */
export interface OriginChoice {
  side: Side
  line: number
  /** Only the line, not the lines that changed with it. */
  narrowed: boolean
  /** Lines around it that were chosen for a comment or named together, followed as they are. */
  chosen?: LineRange
}

/** Which line's origin is open beside the code of `file`, and the code's place on screen as the column opens and closes. */
export function useLineOrigin({ file, path, scrollRef }: { /** Another value closes it; null while no line can be chosen. */ file: string | null; path: string | null; scrollRef: RefObject<HTMLElement | null> }) {
  // The name tells React Compiler that `scrollRef` is a ref. Otherwise what this returns is new whenever the element comes or goes.
  const [state, setState] = useState<{ file: string; choice: OriginChoice } | null>(null)
  if (state && state.file !== file) setState(null)
  const choice = state && state.file === file ? state.choice : null
  const opener = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const focusPanel = useRef(false)
  const place = useRef<ScrollAnchor | null>(null)
  const shown = choice !== null

  /** Long lines wrap again as the code gets narrower or wider, so the chosen line, or else the first on screen, stays put. */
  const keepPlace = (side: Side, line: number) => {
    const host = scrollRef.current
    if (!host || path === null) return
    const controller = scrollController(host)
    const id = diffLineId(path, side, line)
    const item = controller.element(id)
    place.current = item && controller.isVisible(item) ? controller.anchorAt(id, item)
      : controller.save('top', (candidate) => /^(line|block|change):/u.test(candidate))
  }
  useLayoutEffect(() => {
    const host = scrollRef.current
    const anchor = place.current
    place.current = null
    if (!host || !anchor) return
    const controller = scrollController(host)
    // Below the code, the column can take the place where the line was.
    const room = host.clientHeight - (controller.element(anchor.id)?.offsetHeight ?? 0)
    controller.hold({ ...anchor, offset: Math.min(anchor.offset, Math.max(0, room)) })
    return () => controller.release()
  }, [scrollRef, shown])
  useLayoutEffect(() => {
    if (!focusPanel.current) return
    focusPanel.current = false
    panelRef.current?.focus({ preventScroll: true })
  }, [choice])

  return {
    choice,
    panelRef,
    /** Shows the origin of a line; of the line alone when it is chosen again, and then of its group again. */
    choose: ({ byKeyboard, line, opener: from, range, side }: OriginPick, selected?: OriginMark) => {
      if (file === null) return
      if (!choice) keepPlace(side, line)
      opener.current = from
      // With the keyboard, the column is next: it is far behind the code's own buttons.
      focusPanel.current = byKeyboard
      const again = choice?.side === side && choice.line === line
      const chosen = again ? choice.chosen
        : selected?.side === side && lineCount(selected.range) > 1 && holdsLine(selected.range, line) ? selected.range : range
      setState({ choice: { chosen, line, narrowed: again && !choice.narrowed, side }, file })
    },
    narrow: (narrowed: boolean) => setState((current) => current && { ...current, choice: { ...current.choice, narrowed } }),
    close: () => {
      if (!choice) return
      keepPlace(choice.side, choice.line)
      // What opened it can be gone, as a commit in the Blame column is once the column is off. Its line is still there.
      const from = opener.current?.isConnected || !scrollRef.current || path === null ? opener.current
        : scrollController(scrollRef.current).element(diffLineId(path, choice.side, choice.line))
      returnFocus(from, panelRef.current)
      setState(null)
    },
  }
}

export interface OriginLines extends LineGroup {
  /** The diff on screen adds these lines. */
  added: boolean
}

interface GroupRead { file: string; line: number; group: LineGroup | null; error: string | null }

/** The lines whose origin is shown for `choice`: those that changed together with it. */
export function useOriginLines(source: OriginSource | null, choice: OriginChoice | null, diffLines?: readonly ParsedLine[], markdown = false) {
  const side = choice?.side
  const line = choice?.line ?? 0
  const known = useMemo<OriginLines | null>(() => {
    if (!choice) return null
    const alone = { end: choice.line, start: choice.line }
    if (choice.narrowed) return { added: false, range: alone, wide: false }
    if (choice.chosen) return { added: false, range: choice.chosen, wide: false }
    const run = choice.side === 'new' && diffLines ? addedRun(diffLines, choice.line, markdown) : null
    if (!run) return null
    return lineCount(run) > MAX_GROUP_LINES ? { added: true, range: alone, wide: true } : { added: true, range: run, wide: false }
  }, [choice, diffLines, markdown])

  const path = side === 'old' ? source?.oldPath : source?.newPath
  const sha = side === 'old' ? source?.beforeSha : source?.sha
  const { projectId, sessionId } = source ?? {}
  const file = `${projectId}\0${sha}\0${path}`
  const [read, setRead] = useState<GroupRead | null>(null)
  const [attempt, setAttempt] = useState(0)
  // Another line of the group read last has the same group.
  const found = read && read.file === file && (read.line === line || (read.group && !read.group.wide && holdsLine(read.group.range, line))) ? read : null
  const wanted = choice !== null && known === null && !found?.group
  useEffect(() => {
    if (!wanted || !sessionId || !projectId || !sha || !path) return
    let current = true
    const window = (startLine: number) => readOnce<BlameQuery>(sessionId, { endLine: startLine + BLAME_WINDOW - 1, kind: 'blame', path, projectId, sha, startLine })
    changedTogether(line, window).then(
      (group) => { if (current) setRead({ error: null, file, group, line }) },
      (error: unknown) => { if (current) setRead({ error: normalizeGitLabError(error).message, file, group: null, line }) },
    )
    return () => { current = false }
  }, [attempt, file, line, path, projectId, sessionId, sha, wanted])

  const lines: OriginLines | null = known ?? (choice && found?.group ? { ...found.group, added: false } : null)
  const start = lines?.range.start ?? line
  const end = lines?.range.end ?? line
  const marked = useMemo<OriginMark | null>(() => side ? { range: { end, start }, side } : null, [end, side, start])
  return {
    /** Null while they are read, and after a failure. */
    lines,
    error: lines ? null : found?.error ?? null,
    retry: () => { setRead(null); setAttempt((count) => count + 1) },
    /** What the line numbers and the Blame column mark. */
    marked,
  }
}

export type OriginLinesState = ReturnType<typeof useOriginLines>
