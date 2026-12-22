import { useCallback, useState } from 'react'

/**
 * The controls of the file toolbar that move into its options menu, first to go first, with the toolbar width in px
 * below which each does. The toolbar and the menu both read this list, so a control is in exactly one of them.
 * Marking a file as reviewed is the step that ends each file, so it stays the longest.
 */
const FOLDS = [
  { control: 'whitespace', below: 1100 },
  { control: 'blame', below: 1000 },
  { control: 'preview', below: 900 },
  { control: 'fileView', below: 820 },
  { control: 'layout', below: 680 },
  { control: 'wrap', below: 680 },
  { control: 'navigation', below: 600 },
  { control: 'reviewed', below: 480 },
] as const

export type ToolbarControl = (typeof FOLDS)[number]['control']

const foldedCount = (width: number) => FOLDS.filter(({ below }) => width < below).length

/** A ref for the toolbar, and whether a control has no room in it. It renders again only when a control folds or unfolds. */
export function useFoldedControls() {
  const [count, setCount] = useState(0)
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return
    const measure = () => {
      const width = element.clientWidth
      // A retained screen that is out of view has no width. It keeps its controls where they were.
      if (width > 0) setCount(foldedCount(width))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const isFolded = (control: ToolbarControl) => FOLDS.findIndex((fold) => fold.control === control) < count
  return [ref, isFolded] as const
}
