import { act, render, renderHook } from '@testing-library/react'
import { Activity, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ParsedLine } from './diffParser'
import type { SyntaxToken } from '../../lib/syntaxHighlight'

const highlighted = vi.hoisted(() => ({ calls: 0 }))
vi.mock('../../lib/syntaxHighlight', async (original) => {
  const actual = await original<typeof import('../../lib/syntaxHighlight')>()
  return { ...actual, highlightLines: (...args: Parameters<typeof actual.highlightLines>) => { highlighted.calls += 1; return actual.highlightLines(...args) } }
})
import { clearDiffTokenCache, useDiffTokenStore, useDiffTokens, useLineTokens } from './useDiffTokens'

function contextLines(count: number): ParsedLine[] {
  return Array.from({ length: count }, (_, index) => ({ commentable: true, kind: 'context', newLine: index + 1, oldLine: index + 1, prefix: ' ', text: `const value${index} = 'padding padding padding padding padding'` }) as ParsedLine)
}

function line(kind: ParsedLine['kind'], text: string): ParsedLine {
  return { commentable: true, kind, prefix: kind === 'add' ? '+' : kind === 'remove' ? '-' : ' ', text } as ParsedLine
}

describe('useDiffTokens', () => {
  // Without a worker, the steps after the first render run on timers, one after another. The tests run those
  // timers instead of waiting a second for them, which a busy machine does not finish colouring a long file in.
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('colours a short file with the first render', () => {
    const lines = contextLines(10)
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))
    expect(result.current.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
  })

  it('updates the subscribed line without re-rendering the file or unchanged rows', () => {
    const lines = contextLines(5000)
    const file = vi.fn(function useFile() { return useDiffTokenStore(lines, 'typescript', true) })
    const { result } = renderHook(file)
    const top = vi.fn(function useTop() { return useLineTokens(result.current, 0) })
    const bottom = vi.fn(function useBottom() { return useLineTokens(result.current, 4999) })
    renderHook(top)
    const last = renderHook(bottom)
    expect(last.result.current).toEqual([{ text: lines[4999].text }])
    act(() => { vi.runAllTimers() })
    expect(last.result.current[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    expect(file).toHaveBeenCalledTimes(1)
    expect(top).toHaveBeenCalledTimes(1)
    expect(bottom).toHaveBeenCalledTimes(2)
  })

  it('shows the end of a long file as plain text until it has been coloured', () => {
    const lines = contextLines(5000)
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))

    expect(result.current[0][0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    expect(result.current.at(-1)).toEqual([{ text: lines.at(-1)?.text }])

    act(() => { vi.runAllTimers() })
    expect(result.current.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    expect(result.current.map((line) => line.map((token) => token.text).join(''))).toEqual(lines.map((line) => line.text))
  })

  it('returns no tokens while disabled and plain text without a language', () => {
    const lines = contextLines(2)
    expect(renderHook(() => useDiffTokens(lines, 'typescript', false)).result.current).toEqual([])
    expect(renderHook(() => useDiffTokens(lines, null, true)).result.current[0]).toEqual([{ text: lines[0].text }])
  })

  it('colours removed lines from the old side and context lines from the new side', () => {
    // The added comment opener makes the context line a comment on the new side only.
    const lines = [line('add', '/*'), line('context', 'const a = 1'), line('remove', 'const b = 2')]
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))
    expect(result.current[1][0].className).toBe('hljs-comment')
    expect(result.current[2][0]).toEqual({ className: 'hljs-keyword', text: 'const' })
  })

  it('reads the context before removed lines so a construct opened there colours them', () => {
    const lines = [line('context', '/*'), line('context', 'note'), line('remove', 'const b = 2'), line('add', 'const c = 3'), line('context', 'const d = 4')]
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))
    expect(result.current[2][0].className).toBe('hljs-comment')
    expect(result.current.map((tokens) => tokens.map((token) => token.text).join(''))).toEqual(lines.map((item) => item.text))
  })

  it('colours removed lines far apart in one long file', () => {
    const lines = [...contextLines(3000), line('remove', 'const first = 1'), ...contextLines(3000), line('remove', 'const last = 2')]
    const { result } = renderHook(() => useDiffTokens(lines, 'typescript', true))
    expect(result.current[3000][0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    act(() => { vi.runAllTimers() })
    expect(result.current.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
  })

  it('uses the finished tokens of the same key again, until they are cleared', () => {
    const lines = contextLines(5000)
    const first = renderHook(() => useDiffTokens(lines, 'typescript', true, 'file-a'))
    act(() => { vi.runAllTimers() })
    expect(first.result.current.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    first.unmount()

    // A rebuilt view parses the diff again, so the lines are new objects with the same text.
    const again = renderHook(() => useDiffTokens(contextLines(5000), 'typescript', true, 'file-a'))
    expect(again.result.current.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    again.unmount()

    expect(renderHook(() => useDiffTokens(contextLines(5000), 'typescript', true, 'file-b')).result.current.at(-1)).toEqual([{ text: lines.at(-1)?.text }])
    clearDiffTokenCache()
    expect(renderHook(() => useDiffTokens(contextLines(5000), 'typescript', true, 'file-a')).result.current.at(-1)).toEqual([{ text: lines.at(-1)?.text }])
  })

  it('goes on from where it was when a hidden screen shows again', () => {
    const lines = contextLines(20000)
    let shown: SyntaxToken[][] = []
    const Viewer = () => { shown = useDiffTokens(lines, 'typescript', true); return null }
    const view = (mode: 'visible' | 'hidden') => createElement(Activity, { children: createElement(Viewer), mode })

    // Uninterrupted, for the number of steps the file takes.
    highlighted.calls = 0
    const whole = render(view('visible'))
    act(() => { vi.runAllTimers() })
    expect(shown.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    const steps = highlighted.calls
    whole.unmount()

    highlighted.calls = 0
    const { rerender } = render(view('visible'))
    // Two steps after the first render, then hidden while the rest wait.
    act(() => { vi.advanceTimersToNextTimer().advanceTimersToNextTimer() })
    expect(highlighted.calls).toBeGreaterThan(2)
    expect(highlighted.calls).toBeLessThan(steps)
    rerender(view('hidden'))
    rerender(view('visible'))
    act(() => { vi.runAllTimers() })
    expect(shown.at(-1)?.[0]).toEqual({ className: 'hljs-keyword', text: 'const' })
    expect(highlighted.calls).toBe(steps)
  })
})
