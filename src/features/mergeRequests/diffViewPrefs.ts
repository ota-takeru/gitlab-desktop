import { createContext, type RefObject, useCallback, useContext, useMemo, useState } from 'react'

/** The Changes tab navigates threads in the active code viewport, including local and range views. */
export const DiffViewportContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

/**
 * How the shown file is read, chosen by the reader: kept when another file is chosen, and, held above the diff,
 * when another commit, range or the local changes replace it.
 */
export interface DiffViewPrefs {
  blame: boolean
  /** Markdown diffs show their source rather than the rendered preview. */
  markdownSource: boolean
  /** HTML diffs show their source rather than the two rendered pages. */
  htmlSource: boolean
  /** SVG diffs show their source rather than the two images. */
  svgSource: boolean
  /** The whole Markdown, HTML or SVG file shows its source rather than the rendered page. */
  fileSource: boolean
}

export type DiffViewPrefsState = [DiffViewPrefs, (update: Partial<DiffViewPrefs>) => void]

export const DEFAULT_DIFF_VIEW_PREFS: DiffViewPrefs = { blame: false, fileSource: false, htmlSource: false, markdownSource: false, svgSource: false }

/** Choices held above the diff, so a diff that replaces another keeps them. */
export const DiffViewPrefsContext = createContext<DiffViewPrefsState | null>(null)

/** Holds the choices for the diffs under it. */
export function useDiffViewPrefsState(): DiffViewPrefsState {
  const [prefs, setPrefs] = useState(DEFAULT_DIFF_VIEW_PREFS)
  const update = useCallback((next: Partial<DiffViewPrefs>) => setPrefs((current) => ({ ...current, ...next })), [])
  return useMemo(() => [prefs, update], [prefs, update])
}

/** The choices held above, or the diff's own when nothing holds them. */
export function useDiffViewPrefs(): DiffViewPrefsState {
  const shared = useContext(DiffViewPrefsContext)
  const own = useDiffViewPrefsState()
  return shared ?? own
}

/** The new-side line shown at the top of a file and where on screen it was, to put the file back there when it is chosen again. */
export interface ShownPlace {
  anchor?: import('../../ui/scrollController').ScrollAnchor
  line: number
  top: number
}

/**
 * Where each file was left, by the diff's revision and the path, held above the diff so that it outlives a diff
 * replaced by another commit or range: going back to that revision puts the file back there.
 */
export const DiffShownPlacesContext = createContext<Map<string, ShownPlace> | null>(null)

/** The places held above, or the diff's own when nothing holds them. */
export function useDiffShownPlaces(): Map<string, ShownPlace> {
  const shared = useContext(DiffShownPlacesContext)
  const [own] = useState(() => new Map<string, ShownPlace>())
  return shared ?? own
}
