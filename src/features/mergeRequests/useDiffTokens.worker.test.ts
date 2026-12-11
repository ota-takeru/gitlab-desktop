import { render, renderHook, waitFor } from '@testing-library/react'
import { Activity, createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { ParsedLine } from './diffParser'
import type { HighlightRequest } from '../../lib/highlightOffThread'
import { highlightLines, type SyntaxToken } from '../../lib/syntaxHighlight'

/** Answers like the real worker, a task later; `fail` makes it report an error instead. */
const worker = vi.hoisted(() => ({ fail: false, requests: 0 }))
class FakeWorker {
  private listeners: Record<string, Array<(event: unknown) => void>> = {}
  addEventListener(type: string, listener: (event: unknown) => void) { (this.listeners[type] ??= []).push(listener) }
  postMessage({ id, language, runs }: HighlightRequest) {
    worker.requests += 1
    setTimeout(() => {
      if (worker.fail) for (const listener of this.listeners.error ?? []) listener(new Event('error'))
      else for (const listener of this.listeners.message ?? []) listener({ data: { id, tokens: runs.map((texts) => highlightLines(texts, language)) } })
    })
  }
  terminate() {}
}
vi.stubGlobal('Worker', FakeWorker)
const { useDiffTokens } = await import('./useDiffTokens')

function contextLines(count: number): ParsedLine[] {
  return Array.from({ length: count }, (_, index) => ({ commentable: true, kind: 'context', newLine: index + 1, oldLine: index + 1, prefix: ' ', text: `const value${index} = 'padding padding padding padding padding'` }) as ParsedLine)
}

const keyword = { className: 'hljs-keyword', text: 'const' }

// A loaded machine running the whole suite needs longer than the default second.

describe('useDiffTokens with a worker', () => {
  it('colours a short file with the first render, without the worker', () => {
    worker.requests = 0
    const { result } = renderHook(() => useDiffTokens(contextLines(10), 'typescript', true))
    expect(result.current.at(-1)?.[0]).toEqual(keyword)
    expect(worker.requests).toBe(0)
  })

  it('colours a long file in the worker, the top as soon as it comes back', async () => {
    const lines = contextLines(5000)
    const shown: SyntaxToken[][][] = []
    const { result } = renderHook(() => { const tokens = useDiffTokens(lines, 'typescript', true); shown.push(tokens); return tokens })

    // Only the lines at the top are highlighted with the render.
    expect(result.current[0][0]).toEqual(keyword)
    expect(result.current[500]).toEqual([{ text: lines[500].text }])
    await waitFor(() => expect(result.current.at(-1)?.[0]).toEqual(keyword), { timeout: 10_000 })
    // The first step was shown before the end was coloured.
    expect(shown.some((tokens) => tokens[500][0].className === 'hljs-keyword' && tokens.at(-1)?.[0].className === undefined)).toBe(true)
    expect(result.current.map((line) => line.map((token) => token.text).join(''))).toEqual(lines.map((line) => line.text))
  })

  it('stops while the screen is hidden and goes on from there when it shows again', async () => {
    const lines = contextLines(20000)
    let shown: SyntaxToken[][] = []
    const Viewer = () => { shown = useDiffTokens(lines, 'typescript', true); return null }
    const view = (mode: 'visible' | 'hidden') => createElement(Activity, { children: createElement(Viewer), mode })

    worker.requests = 0
    const whole = render(view('visible'))
    await waitFor(() => expect(shown.at(-1)?.[0]).toEqual(keyword), { timeout: 10_000 })
    const steps = worker.requests
    whole.unmount()

    worker.requests = 0
    const { rerender } = render(view('visible'))
    await waitFor(() => expect(worker.requests).toBeGreaterThan(1), { timeout: 10_000 })
    rerender(view('hidden'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    const whileHidden = worker.requests
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(worker.requests).toBe(whileHidden)
    expect(whileHidden).toBeLessThan(steps)
    rerender(view('visible'))
    await waitFor(() => expect(shown.at(-1)?.[0]).toEqual(keyword), { timeout: 10_000 })
    expect(worker.requests).toBe(steps)
  })

  it('colours on the page when the worker fails', async () => {
    worker.fail = true
    const lines = contextLines(5000)
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))
    await waitFor(() => expect(result.current.at(-1)?.[0]).toEqual(keyword), { timeout: 10_000 })
    expect(result.current[0][0]).toEqual(keyword)
  })
})
