import { startTransition, useEffect, useMemo, useState } from 'react'

import { canHighlightOffThread, highlightOffThread } from '../../lib/highlightOffThread'
import { highlightLines, highlightRuns, type SyntaxToken } from '../../lib/syntaxHighlight'
import { keepFinished, keptFinished } from './diffTokenCache'
import type { ParsedLine } from './diffParser'

export { clearDiffTokenCache } from './diffTokenCache'

/** Lines read as one text (`texts`, from `start` to `end`), whose tokens go to the lines of `segment` that `writes` allows. */
type Run = { end: number; segment: number[]; start: number; texts: string[]; writes: (line: ParsedLine) => boolean }

/** Runs highlighted together, between frames on the page or as one request to the worker. */
type Step = Run[]

/**
 * `later` are the steps after the first render. With `firstLater`, the first of them is the file's first step,
 * too long to highlight with the render, and its tokens are shown as soon as they arrive.
 */
type FirstTokens = { firstLater: boolean; key: string | null; language: string; later: Step[]; tokens: SyntaxToken[][] }

const NOTHING: FirstTokens = { firstLater: false, key: null, language: '', later: [], tokens: [] }

/**
 * How far the later steps of each first render have come. A hidden screen's effects stop (see KeepAlive),
 * so a tab left before its diff is coloured goes on from here when it shows again, not from the start.
 * `job` is the work in the worker, and `show` what tells the screen showing the file.
 */
const progress = new WeakMap<FirstTokens, { ahead: { index: number; tokens: Promise<SyntaxToken[][][]> } | null; job: Promise<void> | null; next: number; show: ((done: boolean) => void) | null; tokens: SyntaxToken[][] }>()

// The worker loads and compiles highlight.js while the review screen opens, not when the first diff needs it.
if (typeof requestIdleCallback === 'function') requestIdleCallback(() => canHighlightOffThread())

/** A first step of more characters than this goes to the worker; one of fewer is coloured with the first render. */
const FIRST_STEP_CHARACTERS = 10_000

/** Context lines read before each run of removed lines, so a construct opened there still colours them. */
const OLD_SIDE_CONTEXT = 20
/** Characters highlighted in one step, the size of a run of `highlightRuns`. */
const STEP_CHARACTERS = 50_000

/**
 * Steps that write the tokens of `segments`, each a list of line indices read as one text.
 * Runs of different segments share a step while they fit in one run's characters.
 * `writes` limits which lines a step may write.
 */
function sideSteps(lines: ParsedLine[], segments: number[][], writes: (line: ParsedLine) => boolean = () => true): Step[] {
  const steps: Step[] = []
  let characters = Infinity
  for (const segment of segments) {
    const texts = segment.map((index) => lines[index].text)
    for (const [start, end] of highlightRuns(texts)) {
      const size = texts.slice(start, end).reduce((total, text) => total + text.length + 1, 0)
      if (characters + size > STEP_CHARACTERS) {
        steps.push([])
        characters = 0
      }
      steps[steps.length - 1].push({ end, segment, start, texts, writes })
      characters += size
    }
  }
  return steps
}

function stepCharacters(step: Step | undefined): number {
  return (step ?? []).reduce((total, { end, start, texts }) => texts.slice(start, end).reduce((sum, text) => sum + text.length + 1, total), 0)
}

/** Writes the tokens of each run of `step`, `highlighted` in the same order, to the lines they belong to. */
function writeStep(step: Step, highlighted: SyntaxToken[][][], lines: ParsedLine[], tokens: SyntaxToken[][]): void {
  step.forEach(({ segment, start, writes }, run) => {
    highlighted[run].forEach((lineTokens, offset) => {
      const index = segment[start + offset]
      if (writes(lines[index])) tokens[index] = lineTokens
    })
  })
}

function highlightStep(step: Step, language: string): SyntaxToken[][][] {
  return step.map(({ end, start, texts }) => highlightLines(texts.slice(start, end), language))
}

/** Each run of removed lines on the old side with up to `OLD_SIDE_CONTEXT` context lines before it. */
function removedSegments(lines: ParsedLine[], oldSide: number[]): number[][] {
  const segments: number[][] = []
  let segmentEnd = 0
  oldSide.forEach((index, position) => {
    if (lines[index].kind !== 'remove' || position < segmentEnd) return
    let start = position
    while (start > segmentEnd && position - start < OLD_SIDE_CONTEXT && lines[oldSide[start - 1]].kind !== 'remove') start -= 1
    let end = position
    while (end < oldSide.length && lines[oldSide[end]].kind === 'remove') end += 1
    // A segment that ends right where this one starts reads on, so the removed lines keep its state.
    const previous = segments.at(-1)
    if (previous && start === segmentEnd) previous.push(...oldSide.slice(start, end))
    else segments.push(oldSide.slice(start, end))
    segmentEnd = end
  })
  return segments
}

/**
* The tokens of a file's diff lines. Context lines use the new side, so the old side is read
 * only around its removed lines. The first step of each side is highlighted with the render,
 * so a short file is coloured at once. A long file shows the rest as plain text until the
 * other steps have finished: in a worker where one runs, otherwise each between frames.
 * A first step too long to hold up the render goes to the worker as well: the render colours
 * only the lines at the top, and the step's colours show as soon as they come back. With `cacheKey`, which must change whenever the lines do,
 * the finished tokens are kept and used again for the same key.
 */
export function useDiffTokens(lines: ParsedLine[], language: string | null, enabled: boolean, cacheKey: string | null = null): SyntaxToken[][] {
  const first = useMemo((): FirstTokens => {
    if (!enabled) return NOTHING
    const key = language && cacheKey !== null ? `${language}\0${cacheKey}` : null
    const kept = key ? keptFinished(key, lines.length) : null
    if (kept) return { ...NOTHING, tokens: kept }
    const tokens: SyntaxToken[][] = lines.map((line) => [{ text: line.text }])
    if (!language) return { ...NOTHING, tokens }
    const oldSide: number[] = []
    const newSide: number[] = []
    lines.forEach((line, index) => {
      if (line.kind !== 'add') oldSide.push(index)
      if (line.kind !== 'remove') newSide.push(index)
    })
    const [[oldFirst, ...oldRest], [newFirst, ...newRest]] = [
      sideSteps(lines, removedSegments(lines, oldSide), (line) => line.kind === 'remove'),
      sideSteps(lines, [newSide]),
    ]
    const firstStep = [...(oldFirst ?? []), ...(newFirst ?? [])]
    const firstLater = stepCharacters(firstStep) > FIRST_STEP_CHARACTERS && canHighlightOffThread()
    if (!firstLater) {
      if (oldFirst) writeStep(oldFirst, highlightStep(oldFirst, language), lines, tokens)
      if (newFirst) writeStep(newFirst, highlightStep(newFirst, language), lines, tokens)
    } else {
      // Until the worker's first step comes back, the lines at the top are coloured from the top alone; a construct
      // opened just above where this stops can colour the next lines differently once the whole step arrives.
      // The old side's first step also counts the context lines read before removed lines, so it can be longer than the whole file.
      let top = 0
      for (let characters = 0; top < lines.length && (characters += lines[top].text.length + 1) <= FIRST_STEP_CHARACTERS;) top += 1
      const [oldTop] = sideSteps(lines, removedSegments(lines, oldSide.filter((index) => index < top)), (line) => line.kind === 'remove')
      const [newTop] = sideSteps(lines, [newSide.filter((index) => index < top)])
      for (const step of [oldTop, newTop]) if (step) writeStep(step, highlightStep(step, language), lines, tokens)
    }
    return { firstLater, key, language, later: [...(firstLater ? [firstStep] : []), ...oldRest, ...newRest], tokens }
  }, [cacheKey, enabled, language, lines])
  const [finished, setFinished] = useState<{ done: boolean; first: typeof first; tokens: SyntaxToken[][] } | null>(null)

  useEffect(() => {
    if (first.later.length === 0) {
      if (first.key) keepFinished(first.key, first.tokens, lines)
      return
    }
    const state = progress.get(first) ?? { ahead: null, job: null, next: 0, show: null, tokens: [...first.tokens] }
    progress.set(first, state)
    const { tokens } = state
    // Every row renders again with its colours, so this must not hold up scrolling or typing.
    const show = (done: boolean) => startTransition(() => setFinished((current) => current?.first === first && current.done ? current : { done, first, tokens: [...tokens] }))
    const finish = () => {
      if (first.key) keepFinished(first.key, tokens, lines)
      state.show?.(true)
    }
    // Finished while the screen was hidden, or while the result was being shown.
    if (state.next >= first.later.length) {
      show(true)
      return
    }
    if (first.firstLater && state.next > 0) show(false)
    state.show = show
    if (canHighlightOffThread()) {
      // The next step is asked for while one is written, so the worker does not wait for the page. None is asked
      // for while nothing shows the file: a hidden screen, or another file in its place.
      const ask = (index: number) => {
        if (state.ahead?.index !== index) state.ahead = { index, tokens: highlightOffThread(first.later[index].map(({ end, start, texts }) => texts.slice(start, end)), first.language) }
        return state.ahead.tokens
      }
      if (!state.job) state.job = (async () => {
        while (state.next < first.later.length) {
          if (!state.show) {
            state.job = null
            return
          }
          const index = state.next
          const asked = ask(index)
          if (index + 1 < first.later.length) void ask(index + 1)
          const highlighted = await asked
          writeStep(first.later[index], highlighted, lines, tokens)
          state.next += 1
          if (state.next === 1 && first.firstLater && state.next < first.later.length) state.show?.(false)
        }
        state.job = null
        finish()
      })()
      return () => { if (state.show === show) state.show = null }
    }
    let timer: ReturnType<typeof setTimeout>
    const step = () => {
      const current = first.later[state.next]
      writeStep(current, highlightStep(current, first.language), lines, tokens)
      state.next += 1
      if (state.next < first.later.length) timer = setTimeout(step)
      else finish()
    }
    timer = setTimeout(step)
    return () => {
      clearTimeout(timer)
      if (state.show === show) state.show = null
    }
  }, [first, lines])

  return finished?.first === first ? finished.tokens : first.tokens
}
