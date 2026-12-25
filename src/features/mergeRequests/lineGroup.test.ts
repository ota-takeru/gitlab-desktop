import { describe, expect, it, vi } from 'vitest'
import type { BlameBlock } from '../../types/gitlab'
import { parseDiff } from './diffParser'
import { addedRun, changedTogether } from './lineGroup'

const block = (commitId: string, count: number): BlameBlock => ({ authorName: 'Alice', commitId, committedAt: '', lines: Array.from({ length: count }, () => ''), title: '' })

describe('changedTogether', () => {
  it('takes the neighbouring lines of the same commit, up to a line of another one', async () => {
    const read = vi.fn(async () => [block('a', 3), block('b', 1), block('a', 2)])
    expect(await changedTogether(2, read)).toEqual({ range: { start: 1, end: 3 }, wide: false })
    expect(await changedTogether(6, read)).toEqual({ range: { start: 5, end: 6 }, wide: false })
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('goes on into the next window only when the group reaches its edge', async () => {
    const windows: Record<number, BlameBlock[]> = { 1: [block('a', 490), block('b', 10)], 501: [block('b', 5), block('c', 75)] }
    const read = vi.fn(async (start: number) => windows[start])
    expect(await changedTogether(495, read)).toEqual({ range: { start: 491, end: 505 }, wide: false })
    expect(read.mock.calls).toEqual([[1], [501]])
  })

  it('ends at the end of the file when the next window cannot be read', async () => {
    const read = async (start: number) => { if (start > 1) throw new Error('out of range'); return [block('a', 495), block('b', 5)] }
    expect(await changedTogether(500, read)).toEqual({ range: { start: 496, end: 500 }, wide: false })
  })

  it('follows the line alone when its commit wrote more lines around than a group holds', async () => {
    expect(await changedTogether(30, async () => [block('a', 50), block('b', 30)])).toEqual({ range: { start: 1, end: 50 }, wide: false })
    expect(await changedTogether(30, async () => [block('a', 51), block('b', 29)])).toEqual({ range: { start: 30, end: 30 }, wide: true })
  })

  it('reports a line whose own blame cannot be read', async () => {
    await expect(changedTogether(3, async () => { throw new Error('offline') })).rejects.toThrow('offline')
  })
})

it('groups the lines a diff adds, also around removed ones', () => {
  const { lines } = parseDiff('@@ -1,4 +1,5 @@\n one\n-two\n+two!\n-three\n+three!\n+more\n four\n', 'a.ts', 'a.ts')
  expect(addedRun(lines, 3)).toEqual({ start: 2, end: 4 })
  expect(addedRun(lines, 1)).toBeNull()
})

it('goes over unchanged blank lines only in Markdown, and never ends on one', () => {
  const { lines } = parseDiff('@@ -1,4 +1,6 @@\n text\n+# New\n \n+Body\n \n end\n', 'a.md', 'a.md')
  expect(addedRun(lines, 2)).toEqual({ start: 2, end: 2 })
  expect(addedRun(lines, 2, true)).toEqual({ start: 2, end: 4 })
  expect(addedRun(lines, 4, true)).toEqual({ start: 2, end: 4 })
})
